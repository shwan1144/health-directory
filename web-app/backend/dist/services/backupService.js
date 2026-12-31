import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import AdmZip from 'adm-zip';
import { config, sanitizeFileName } from '../config.js';
import { scanDocxTemplate } from './docxEngine.js';
import { importDocxToHtml } from './docxImporter.js';
import { buildPrintableContractHtml, scanHtmlTemplate } from './htmlEngine.js';
/**
 * Exports a portable web-app backup ZIP containing a JSON database dump
 * plus templates/, assets/, fonts/, and optionally archive/.
 */
export async function createWebBackupZip(db, includeArchive = false) {
    const zip = new AdmZip();
    const tables = [
        'permission_definitions',
        'departments',
        'app_settings',
        'custom_fonts',
        'variable_definitions',
        'employees',
        'employee_values',
        'templates',
        'template_assets',
        'users',
        'user_departments',
        'contracts',
        'contract_values',
        'module_entities',
        'module_renewals',
        'private_labs',
        'lab_license_renewals',
        'audit_logs',
        'correspondences',
        'correspondence_routes',
        'correspondence_actions',
        'correspondence_attachments',
        'user_signatures',
    ];
    const dump = {};
    for (const table of tables) {
        dump[table] = await db.all(`SELECT * FROM ${table}`);
    }
    zip.addFile('backup_data.json', Buffer.from(JSON.stringify({
        format: 'contract-manager-web-v1',
        exportedAt: new Date().toISOString(),
        tables: dump,
    }, null, 2), 'utf8'));
    const addDir = (absDir, zipPrefix) => {
        if (!fs.existsSync(absDir))
            return;
        const walk = (dir) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    walk(full);
                }
                else {
                    const rel = path.relative(absDir, full).replace(/\\/g, '/');
                    zip.addFile(`${zipPrefix}/${rel}`, fs.readFileSync(full));
                }
            }
        };
        walk(absDir);
    };
    addDir(config.templatesDir, 'templates');
    addDir(config.assetsDir, 'assets');
    addDir(config.fontsDir, 'fonts');
    addDir(config.correspondenceDir, 'correspondence');
    if (includeArchive) {
        addDir(config.archiveDir, 'archive');
    }
    return zip.toBuffer();
}
/**
 * Migrates data directly from the existing Windows Flutter desktop app!
 * Accepts EITHER:
 *  - A raw `contracts.db` SQLite file
 *  - OR a backup ZIP exported from the Flutter desktop app (`contracts.db` + `templates/` + optional `archive/`)
 *
 * Works identically whether the web backend is using SQLite (local testing) or PostgreSQL (Dokploy)!
 */
export async function migrateFromDesktopFile(db, uploadedFilePath, originalFileName) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop_migrate_'));
    const summary = {
        variablesImported: 0,
        employeesImported: 0,
        templatesImported: 0,
        contractsImported: 0,
        usersImported: 0,
        settingsImported: 0,
        notes: [],
    };
    try {
        let sqliteFile = uploadedFilePath;
        let extractedRoot = tempDir;
        if (originalFileName.toLowerCase().endsWith('.zip')) {
            const zip = new AdmZip(uploadedFilePath);
            zip.extractAllTo(tempDir, true);
            const candidateDb = path.join(tempDir, 'contracts.db');
            if (!fs.existsSync(candidateDb)) {
                throw new Error('ZIP does not contain contracts.db');
            }
            sqliteFile = candidateDb;
        }
        else {
            extractedRoot = path.dirname(uploadedFilePath);
        }
        const src = new DatabaseSync(sqliteFile, { open: true, readOnly: true });
        const safeReadTable = (tableName) => {
            try {
                return src.prepare(`SELECT * FROM ${tableName}`).all();
            }
            catch {
                return [];
            }
        };
        const srcSettings = safeReadTable('app_settings');
        const srcVars = safeReadTable('variable_definitions');
        const srcEmployees = safeReadTable('employees');
        const srcEmpVals = safeReadTable('employee_values');
        const srcTemplates = safeReadTable('templates');
        const srcContracts = safeReadTable('contracts');
        const srcContractVals = safeReadTable('contract_values');
        const srcUsers = safeReadTable('users');
        src.close();
        const varIdMap = new Map();
        const empIdMap = new Map();
        const tplIdMap = new Map();
        const tplHtmlMap = new Map();
        await db.transaction(async (tx) => {
            // Enforce strictly one-time migration so data can never be duplicated
            const already = await tx.get("SELECT value FROM app_settings WHERE key = 'desktop_migrated_at'");
            if (already?.value) {
                throw new Error('DESKTOP_ALREADY_MIGRATED');
            }
            // 1. Settings (preserve document_font if not in desktop settings)
            for (const s of srcSettings) {
                const key = String(s.key ?? '').trim();
                const val = String(s.value ?? '');
                if (!key || key === 'default_printer')
                    continue;
                const exists = await tx.get('SELECT key FROM app_settings WHERE key = ?', [key]);
                if (exists) {
                    await tx.run('UPDATE app_settings SET value = ? WHERE key = ?', [val, key]);
                }
                else {
                    await tx.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', [key, val]);
                }
                summary.settingsImported++;
            }
            // Resolve target department (Contracts Dept #1) for desktop-migrated templates, contracts & dept vars
            const defaultDeptRow = await tx.get("SELECT id FROM departments WHERE code = 'CONTRACT' ORDER BY id ASC LIMIT 1");
            const targetDeptId = Number(defaultDeptRow?.id ?? 1);
            // 2. Variables: remove unused pre-seeded default variables that don't exist in
            //    the desktop DB so the user never gets duplicate fields after migration!
            const desktopVarKeys = new Set(srcVars.map((v) => String(v.var_key ?? '').trim()).filter(Boolean));
            if (desktopVarKeys.size > 0) {
                const existingVars = await tx.all(`SELECT id, var_key FROM variable_definitions
           WHERE department_id IS NULL OR department_id = ?`, [targetDeptId]);
                for (const ev of existingVars) {
                    if (desktopVarKeys.has(ev.var_key.trim()))
                        continue;
                    const usedEmp = await tx.get('SELECT COUNT(*) AS cnt FROM employee_values WHERE var_id = ?', [ev.id]);
                    const usedCon = await tx.get('SELECT COUNT(*) AS cnt FROM contract_values WHERE var_id = ?', [ev.id]);
                    if (Number(usedEmp?.cnt ?? 0) === 0 && Number(usedCon?.cnt ?? 0) === 0) {
                        await tx.run('DELETE FROM variable_definitions WHERE id = ?', [ev.id]);
                    }
                }
            }
            // Upsert desktop variables by (department_id, var_key)
            for (const v of srcVars) {
                const oldId = Number(v.id);
                const varKey = String(v.var_key ?? '').trim();
                if (!varKey)
                    continue;
                const scope = String(v.scope ?? 'employee');
                const varDeptId = scope === 'employee' || scope === 'global' ? null : targetDeptId;
                const existing = varDeptId === null
                    ? await tx.get('SELECT id FROM variable_definitions WHERE department_id IS NULL AND var_key = ?', [varKey])
                    : await tx.get('SELECT id FROM variable_definitions WHERE department_id = ? AND var_key = ?', [varDeptId, varKey]);
                if (existing) {
                    await tx.run(`UPDATE variable_definitions
             SET label = ?, scope = ?, field_type = ?, options_json = ?,
                 default_value = ?, is_required = ?, sort_order = ?, is_active = ?
             WHERE id = ?`, [
                        String(v.label ?? varKey),
                        scope,
                        String(v.field_type ?? 'text'),
                        String(v.options_json ?? '[]'),
                        String(v.default_value ?? ''),
                        Number(v.is_required ?? 0),
                        Number(v.sort_order ?? 0),
                        Number(v.is_active ?? 1),
                        existing.id,
                    ]);
                    varIdMap.set(oldId, Number(existing.id));
                }
                else {
                    const inserted = await tx.get(`INSERT INTO variable_definitions
              (department_id, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, [
                        varDeptId,
                        varKey,
                        String(v.label ?? varKey),
                        scope,
                        String(v.field_type ?? 'text'),
                        String(v.options_json ?? '[]'),
                        String(v.default_value ?? ''),
                        Number(v.is_required ?? 0),
                        Number(v.sort_order ?? 0),
                        Number(v.is_active ?? 1),
                        String(v.created_at ?? new Date().toISOString()),
                    ]);
                    varIdMap.set(oldId, Number(inserted.id));
                }
                summary.variablesImported++;
            }
            const allVarKeys = srcVars.map((v) => String(v.var_key ?? '')).filter(Boolean);
            // 3. Employees + employee_values
            for (const e of srcEmployees) {
                const oldId = Number(e.id);
                const inserted = await tx.get(`INSERT INTO employees (employee_code, is_active, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?) RETURNING id`, [
                    String(e.employee_code ?? ''),
                    Number(e.is_active ?? 1),
                    String(e.notes ?? ''),
                    String(e.created_at ?? new Date().toISOString()),
                    String(e.updated_at ?? new Date().toISOString()),
                ]);
                empIdMap.set(oldId, Number(inserted.id));
                summary.employeesImported++;
            }
            for (const ev of srcEmpVals) {
                const newEmpId = empIdMap.get(Number(ev.employee_id));
                const newVarId = varIdMap.get(Number(ev.var_id));
                if (!newEmpId || !newVarId)
                    continue;
                await tx.run('INSERT INTO employee_values (employee_id, var_id, value) VALUES (?, ?, ?)', [newEmpId, newVarId, String(ev.value ?? '')]);
            }
            // 4. Templates (copy .docx if present in backup ZIP or accessible on disk + convert to Hybrid HTML!)
            for (const t of srcTemplates) {
                const oldId = Number(t.id);
                const name = String(t.name ?? 'Migrated Template');
                const oldPath = String(t.file_path ?? '');
                const baseName = oldPath ? path.basename(oldPath) : '';
                let locatedDocx = '';
                const candidates = [
                    baseName ? path.join(extractedRoot, 'templates', baseName) : '',
                    oldPath && fs.existsSync(oldPath) ? oldPath : '',
                ].filter(Boolean);
                for (const c of candidates) {
                    if (fs.existsSync(c)) {
                        locatedDocx = c;
                        break;
                    }
                }
                let storedDocxPath = '';
                let headerHtml = '';
                let htmlBody = '';
                let footerHtml = '';
                let pageCss = '';
                let detectedVars = [];
                try {
                    detectedVars = JSON.parse(String(t.detected_vars_json ?? '[]'));
                }
                catch {
                    detectedVars = [];
                }
                if (locatedDocx) {
                    const destName = `migrated_${Date.now()}_${sanitizeFileName(baseName || `${name}.docx`)}`;
                    const destPath = path.join(config.templatesDir, destName);
                    fs.copyFileSync(locatedDocx, destPath);
                    storedDocxPath = destPath;
                    try {
                        const imported = importDocxToHtml(destPath);
                        headerHtml = imported.headerHtml;
                        htmlBody = imported.htmlBody;
                        footerHtml = imported.footerHtml;
                        pageCss = imported.pageCss;
                        const docxScan = scanDocxTemplate(destPath, allVarKeys);
                        const htmlScan = scanHtmlTemplate([headerHtml, htmlBody, footerHtml], allVarKeys);
                        detectedVars = Array.from(new Set([...docxScan.variables, ...htmlScan]));
                    }
                    catch (err) {
                        summary.notes.push(`Template "${name}": .docx copied, HTML conversion note: ${String(err)}`);
                    }
                }
                else if (oldPath) {
                    summary.notes.push(`Template "${name}" metadata imported, but "${baseName}" was not inside the upload — upload a Backup ZIP (not only contracts.db) or attach the .docx in Settings -> Templates.`);
                }
                const isDefault = Number(t.is_default ?? 0) === 1;
                if (isDefault) {
                    await tx.run('UPDATE templates SET is_default = 0 WHERE department_id = ?', [targetDeptId]);
                }
                const inserted = await tx.get(`INSERT INTO templates
            (department_id, name, file_path, html_body, header_html, footer_html, page_css, detected_vars_json, is_default, version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?) RETURNING id`, [
                    targetDeptId,
                    name,
                    storedDocxPath,
                    htmlBody,
                    headerHtml,
                    footerHtml,
                    pageCss,
                    JSON.stringify(detectedVars),
                    isDefault ? 1 : 0,
                    String(t.created_at ?? new Date().toISOString()),
                    String(t.updated_at ?? new Date().toISOString()),
                ]);
                const newTplId = Number(inserted.id);
                tplIdMap.set(oldId, newTplId);
                tplHtmlMap.set(newTplId, { header: headerHtml, body: htmlBody, footer: footerHtml });
                summary.templatesImported++;
            }
            // 5. Contracts + contract_values
            const contractIdMap = new Map();
            for (const c of srcContracts) {
                const oldId = Number(c.id);
                const newEmpId = empIdMap.get(Number(c.employee_id));
                if (!newEmpId)
                    continue;
                const newTplId = c.template_id != null ? tplIdMap.get(Number(c.template_id)) ?? null : null;
                let resolved = {};
                try {
                    resolved = JSON.parse(String(c.resolved_values_json ?? '{}'));
                }
                catch {
                    resolved = {};
                }
                // Build printable HTML snapshot if template HTML is available
                let snapshotHtml = '';
                if (newTplId && tplHtmlMap.has(newTplId)) {
                    const tplParts = tplHtmlMap.get(newTplId);
                    if (tplParts.body) {
                        snapshotHtml = buildPrintableContractHtml({
                            headerHtml: tplParts.header,
                            bodyHtml: tplParts.body,
                            footerHtml: tplParts.footer,
                            values: resolved,
                            documentFont: 'Calibri',
                        });
                    }
                }
                // Copy archived .docx if present in backup ZIP
                let archivedDocxPath = '';
                const oldDocx = String(c.docx_path ?? '');
                if (oldDocx) {
                    const yearDirName = String(c.contract_year ?? new Date().getFullYear());
                    const fileBase = path.basename(oldDocx);
                    const zipCandidate = path.join(extractedRoot, 'archive', yearDirName, fileBase);
                    const srcDocx = fs.existsSync(zipCandidate)
                        ? zipCandidate
                        : fs.existsSync(oldDocx)
                            ? oldDocx
                            : '';
                    if (srcDocx) {
                        const destYearDir = path.join(config.archiveDir, yearDirName);
                        fs.mkdirSync(destYearDir, { recursive: true });
                        const destDocx = path.join(destYearDir, fileBase);
                        fs.copyFileSync(srcDocx, destDocx);
                        archivedDocxPath = destDocx;
                    }
                }
                const inserted = await tx.get(`INSERT INTO contracts
            (department_id, employee_id, template_id, created_by_user_id, batch_id, contract_year,
             contract_number, contract_date, docx_path, rendered_html_snapshot,
             resolved_values_json, status, created_at)
           VALUES (?, ?, ?, NULL, '', ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, [
                    targetDeptId,
                    newEmpId,
                    newTplId,
                    Number(c.contract_year ?? new Date().getFullYear()),
                    String(c.contract_number ?? ''),
                    String(c.contract_date ?? ''),
                    archivedDocxPath,
                    snapshotHtml,
                    JSON.stringify(resolved),
                    String(c.status ?? 'generated'),
                    String(c.created_at ?? new Date().toISOString()),
                ]);
                contractIdMap.set(oldId, Number(inserted.id));
                summary.contractsImported++;
            }
            for (const cv of srcContractVals) {
                const newContractId = contractIdMap.get(Number(cv.contract_id));
                const newVarId = varIdMap.get(Number(cv.var_id));
                if (!newContractId || !newVarId)
                    continue;
                await tx.run('INSERT INTO contract_values (contract_id, var_id, value) VALUES (?, ?, ?)', [newContractId, newVarId, String(cv.value ?? '')]);
            }
            // 6. Users (skip usernames that already exist so current logged-in admin is preserved;
            //    legacy Flutter HMAC-SHA256 hashes work directly in authService.ts!)
            for (const u of srcUsers) {
                const username = String(u.username ?? '').trim();
                if (!username)
                    continue;
                const exists = await tx.get('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [username]);
                if (exists)
                    continue;
                const userRow = await tx.get(`INSERT INTO users (username, full_name, password_hash, salt, role, is_super_admin, is_active, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?) RETURNING id`, [
                    username,
                    String(u.full_name ?? ''),
                    String(u.password_hash ?? ''),
                    String(u.salt ?? ''),
                    String(u.role ?? 'staff') === 'admin' ? 'admin' : 'staff',
                    Number(u.is_active ?? 1),
                    String(u.created_at ?? new Date().toISOString()),
                ]);
                if (userRow?.id) {
                    await tx.run('INSERT INTO user_departments (user_id, department_id, dept_role) VALUES (?, ?, ?)', [
                        Number(userRow.id),
                        targetDeptId,
                        String(u.role ?? 'staff') === 'admin' ? 'dept_admin' : 'staff',
                    ]);
                }
                summary.usersImported++;
            }
            // Mark one-time desktop migration as permanently completed
            const migratedAt = new Date().toISOString();
            const summaryJson = JSON.stringify(summary);
            for (const [k, v] of [
                ['desktop_migrated_at', migratedAt],
                ['desktop_migration_summary', summaryJson],
            ]) {
                const exists = await tx.get('SELECT key FROM app_settings WHERE key = ?', [k]);
                if (exists) {
                    await tx.run('UPDATE app_settings SET value = ? WHERE key = ?', [v, k]);
                }
                else {
                    await tx.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', [k, v]);
                }
            }
        });
        return summary;
    }
    finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
        catch {
            // ignore cleanup errors
        }
    }
}
//# sourceMappingURL=backupService.js.map