import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { config, sanitizeFileName } from '../config.js';
import { generateDocxFile } from '../services/docxEngine.js';
import { buildPrintableContractHtml } from '../services/htmlEngine.js';
function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}
function addMonthsToDateStr(startStr, months) {
    const clean = startStr.trim().replace(/-/g, '/');
    const m = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (!m) {
        const year = new Date().getFullYear();
        return `${year}/12/31`;
    }
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const da = Number(m[3]);
    // Standard calendar year shortcut: Jan 1 + 12 months => Dec 31 of same year
    if (mo === 1 && da === 1 && months === 12) {
        return `${y}/12/31`;
    }
    const dt = new Date(y, mo - 1 + months, da - 1);
    return `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')}`;
}
export function createModulesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin) {
    const router = Router();
    const resolveRenewalModule = async (req, res, next) => {
        const moduleKey = String(req.params.moduleKey ?? '').trim();
        if (!moduleKey) {
            res.status(400).json({ error: 'Module key is required' });
            return;
        }
        const perm = await repo.getPermissionByKey(moduleKey);
        if (!perm || !perm.isActive || perm.targetType === 'none') {
            res.status(404).json({ error: `Renewal module "${moduleKey}" not found or not enabled as a renewal module` });
            return;
        }
        const deptPerms = req.department?.permissions ?? [];
        const hasLegacyFlag = moduleKey === 'licenses.private_labs' && Boolean(req.department?.hasPrivateLicenses);
        if (!deptPerms.includes(moduleKey) && !hasLegacyFlag) {
            res.status(403).json({
                error: `Module "${perm.labelEn || perm.labelCkb}" is not enabled for this department`,
            });
            return;
        }
        req.renewalModule = perm;
        next();
    };
    // List entities (if targetType === 'entity'), renewals, and next sequence number for a module
    router.get('/:moduleKey', requireAuth, resolveDepartment, resolveRenewalModule, async (req, res) => {
        const deptId = req.department.id;
        const mod = req.renewalModule;
        const year = req.query.year ? Number(req.query.year) : undefined;
        const [entities, renewals, nextNumber, allVars] = await Promise.all([
            mod.targetType === 'entity'
                ? repo.loadModuleEntities(deptId, mod.permKey)
                : Promise.resolve([]),
            repo.loadModuleRenewals(deptId, mod.permKey, year),
            repo.nextModuleRenewalNumber(deptId, mod.permKey, year || new Date().getFullYear()),
            repo.loadVariables(deptId, false),
        ]);
        const variables = allVars.filter((v) => v.moduleKey === mod.permKey ||
            (v.scope !== 'entity' && v.moduleKey === '') ||
            (mod.targetType === 'employee' && v.scope === 'employee'));
        res.json({
            module: mod,
            entities,
            renewals,
            nextRenewalNumber: nextNumber,
            variables,
        });
    });
    // Register a new entity for an entity-based module (e.g. Private Lab, Pharmacy, Clinic)
    router.post('/:moduleKey/entities', requireAuth, resolveDepartment, resolveRenewalModule, requireDeptAdmin, async (req, res) => {
        const mod = req.renewalModule;
        if (mod.targetType !== 'entity') {
            res.status(400).json({ error: 'This module tracks shared employees, not custom entities' });
            return;
        }
        const b = req.body ?? {};
        const name = String(b.name ?? b.labName ?? '').trim();
        if (!name) {
            res.status(400).json({ error: 'Name is required' });
            return;
        }
        const deptId = req.department.id;
        const issueDate = String(b.issueDate ?? '').trim() || todayStr();
        const defaultExpiry = mod.hasRenewal
            ? addMonthsToDateStr(issueDate, mod.renewalPeriodMonths || 12)
            : '';
        const values = b.values && typeof b.values === 'object' && !Array.isArray(b.values)
            ? b.values
            : undefined;
        const id = await repo.saveModuleEntity({
            departmentId: deptId,
            moduleKey: mod.permKey,
            licenseNumber: String(b.licenseNumber ?? ''),
            name,
            ownerName: String(b.ownerName ?? ''),
            directorName: String(b.directorName ?? ''),
            employeeId: b.employeeId ? Number(b.employeeId) : null,
            specialty: String(b.specialty ?? ''),
            address: String(b.address ?? ''),
            phone: String(b.phone ?? ''),
            issueDate,
            expiryDate: mod.hasRenewal
                ? String(b.expiryDate ?? '').trim() || defaultExpiry
                : String(b.expiryDate ?? '').trim(),
            status: b.status || 'active',
            notes: String(b.notes ?? ''),
            values,
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'register_module_entity',
            entityType: mod.permKey,
            entityId: id,
            details: { name, licenseNumber: b.licenseNumber },
        });
        res.status(201).json({
            id,
            entities: await repo.loadModuleEntities(deptId, mod.permKey),
        });
    });
    router.put('/:moduleKey/entities/:id', requireAuth, resolveDepartment, resolveRenewalModule, requireDeptAdmin, async (req, res) => {
        const mod = req.renewalModule;
        if (mod.targetType !== 'entity') {
            res.status(400).json({ error: 'This module tracks shared employees, not custom entities' });
            return;
        }
        const id = Number(req.params.id);
        const b = req.body ?? {};
        const deptId = req.department.id;
        const name = String(b.name ?? b.labName ?? '').trim();
        if (!id || !name) {
            res.status(400).json({ error: 'Name is required' });
            return;
        }
        const values = b.values && typeof b.values === 'object' && !Array.isArray(b.values)
            ? b.values
            : undefined;
        await repo.saveModuleEntity({
            id,
            departmentId: deptId,
            moduleKey: mod.permKey,
            licenseNumber: String(b.licenseNumber ?? ''),
            name,
            ownerName: String(b.ownerName ?? ''),
            directorName: String(b.directorName ?? ''),
            employeeId: b.employeeId ? Number(b.employeeId) : null,
            specialty: String(b.specialty ?? ''),
            address: String(b.address ?? ''),
            phone: String(b.phone ?? ''),
            issueDate: String(b.issueDate ?? ''),
            expiryDate: String(b.expiryDate ?? ''),
            status: b.status || 'active',
            notes: String(b.notes ?? ''),
            values,
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'update_module_entity',
            entityType: mod.permKey,
            entityId: id,
            details: { name, status: b.status },
        });
        res.json({
            id,
            entities: await repo.loadModuleEntities(deptId, mod.permKey),
        });
    });
    router.delete('/:moduleKey/entities/:id', requireAuth, resolveDepartment, resolveRenewalModule, requireDeptAdmin, async (req, res) => {
        const mod = req.renewalModule;
        const id = Number(req.params.id);
        const deptId = req.department.id;
        await repo.deleteModuleEntity(deptId, mod.permKey, id);
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'delete_module_entity',
            entityType: mod.permKey,
            entityId: id,
        });
        res.json({
            ok: true,
            entities: await repo.loadModuleEntities(deptId, mod.permKey),
        });
    });
    // Renew one or multiple Entities or Employees for renewalYear — STRICTLY BLOCKS duplicate renewals!
    router.post('/:moduleKey/renew', requireAuth, resolveDepartment, resolveRenewalModule, requireDeptAdmin, async (req, res) => {
        const mod = req.renewalModule;
        const deptId = req.department.id;
        const b = req.body ?? {};
        const rawIds = Array.isArray(b.targetIds)
            ? b.targetIds.map(Number)
            : Array.isArray(b.labIds)
                ? b.labIds.map(Number)
                : b.targetId
                    ? [Number(b.targetId)]
                    : [];
        const uniqueTargetIds = Array.from(new Set(rawIds.filter((n) => Number.isInteger(n) && n > 0)));
        if (uniqueTargetIds.length === 0) {
            res.status(400).json({ error: 'Select at least one record to renew' });
            return;
        }
        const renewalYear = Number(b.renewalYear) || new Date().getFullYear();
        const renewalDate = String(b.renewalDate ?? '').trim() || todayStr();
        const periodMonths = mod.renewalPeriodMonths || 12;
        const validFrom = mod.hasRenewal
            ? String(b.validFrom ?? '').trim() || `${renewalYear}/01/01`
            : String(b.validFrom ?? '').trim();
        const validUntil = mod.hasRenewal
            ? String(b.validUntil ?? '').trim() || addMonthsToDateStr(validFrom, periodMonths)
            : String(b.validUntil ?? '').trim();
        const feeAmount = String(b.feeAmount ?? '').trim();
        const notes = String(b.notes ?? '').trim();
        const templateId = b.templateId ? Number(b.templateId) : null;
        const contractValuesInput = b.contractValues && typeof b.contractValues === 'object' ? b.contractValues : {};
        const globalOverrides = req.user?.isSuperAdmin && b.globalOverrides && typeof b.globalOverrides === 'object'
            ? b.globalOverrides
            : {};
        const templates = await repo.loadTemplates(deptId);
        const moduleTemplates = templates.filter((t) => t.moduleKey === mod.permKey);
        const template = (templateId ? templates.find((t) => t.id === templateId) : undefined) ||
            moduleTemplates.find((t) => t.isDefault) ||
            moduleTemplates[0] ||
            templates.find((t) => t.isDefault) ||
            templates[0] ||
            null;
        const allVars = await repo.loadVariables(deptId, false);
        const vars = allVars.filter((v) => v.scope === 'employee' || v.moduleKey === '' || v.moduleKey === mod.permKey);
        const settings = await repo.loadSettings();
        const useKurdishDigits = settings.kurdish_digits === '1';
        const blankUnmatched = settings.blank_unmatched_tags === '1';
        const documentFont = settings.document_font || 'Calibri';
        const globalValues = {};
        for (const v of vars.filter((x) => x.scope === 'global' && x.moduleKey === '')) {
            globalValues[v.varKey] =
                globalOverrides[v.varKey] !== undefined
                    ? String(globalOverrides[v.varKey])
                    : v.defaultValue;
        }
        for (const v of vars.filter((x) => x.scope === 'global' && x.moduleKey === mod.permKey)) {
            globalValues[v.varKey] =
                globalOverrides[v.varKey] !== undefined
                    ? String(globalOverrides[v.varKey])
                    : v.defaultValue;
        }
        const entityVars = vars.filter((x) => x.scope === 'entity' && x.moduleKey === mod.permKey);
        const contractVars = [
            ...vars.filter((x) => x.scope === 'contract' && x.moduleKey === ''),
            ...vars.filter((x) => x.scope === 'contract' && x.moduleKey === mod.permKey),
        ];
        const targetType = mod.targetType;
        const entityMap = new Map();
        const empMap = new Map();
        let preferredNameVarIds = [];
        if (targetType === 'entity') {
            const [allEntities, allEmps, prefIds] = await Promise.all([
                repo.loadModuleEntities(deptId, mod.permKey),
                mod.linkToEmployee ? repo.loadEmployees() : Promise.resolve([]),
                mod.linkToEmployee ? repo.getPreferredNameVarIds() : Promise.resolve([]),
            ]);
            for (const ent of allEntities)
                entityMap.set(ent.id, ent);
            for (const emp of allEmps)
                empMap.set(emp.id, emp);
            preferredNameVarIds = prefIds;
        }
        else {
            const [allEmps, prefIds] = await Promise.all([
                repo.loadEmployees(),
                repo.getPreferredNameVarIds(),
            ]);
            preferredNameVarIds = prefIds;
            for (const emp of allEmps)
                empMap.set(emp.id, emp);
        }
        const validTargetIds = uniqueTargetIds.filter((id) => targetType === 'entity' ? entityMap.has(id) : empMap.has(id));
        if (validTargetIds.length === 0) {
            res.status(404).json({ error: 'No matching records found to renew' });
            return;
        }
        const resolveName = (id) => {
            if (targetType === 'entity') {
                return entityMap.get(id)?.name ?? `#${id}`;
            }
            const emp = empMap.get(id);
            return emp ? repo.resolveEmployeeDisplayName(emp, preferredNameVarIds) : `#${id}`;
        };
        const db = repo.getDbAdapter();
        const empVars = vars.filter((x) => x.scope === 'employee');
        const enforceUniqueYear = mod.hasRenewal && !mod.allowDuplicateRenewal;
        try {
            const createdIds = await db.transaction(async (tx) => {
                // STRICT DUPLICATE BLOCKING when module enforces unique yearly renewal
                if (enforceUniqueYear) {
                    const duplicates = await repo.findExistingModuleRenewals(deptId, mod.permKey, targetType, validTargetIds, renewalYear, tx);
                    if (duplicates.length > 0) {
                        const err = new Error('DUPLICATE_RENEWAL');
                        err.code = 'DUPLICATE_RENEWAL';
                        err.duplicates = duplicates.map((d) => ({
                            ...d,
                            targetName: resolveName(d.targetId),
                        }));
                        throw err;
                    }
                }
                let seq = await repo.nextModuleRenewalNumber(deptId, mod.permKey, renewalYear, tx);
                const ids = [];
                for (const targetId of validTargetIds) {
                    const renewalNumber = `${renewalYear}-${seq++}`;
                    const targetName = resolveName(targetId);
                    const resolvedValues = {
                        ...globalValues,
                        'ناوی_مۆدیوڵ': mod.labelCkb,
                        'ناوی_بەش': req.department.nameCkb,
                        'ساڵ': String(renewalYear),
                        'بەرواری_دەستپێکردن': validFrom,
                        'بەرواری_بەسەرچوون': validUntil,
                        'بەرواری_کۆتایی': validUntil,
                        'ساڵی_نوێکردنەوە': String(renewalYear),
                        'ژمارەی_نوێکردنەوە': renewalNumber,
                        'بەرواری_نوێکردنەوە': renewalDate,
                        'بڕی_ڕسومات': feeAmount,
                        'تێبینی': notes,
                    };
                    if (targetType === 'entity') {
                        const ent = entityMap.get(targetId);
                        // Populate linked employee values first if any
                        if (ent.employeeId && empMap.has(ent.employeeId)) {
                            const linkedEmp = empMap.get(ent.employeeId);
                            for (const v of empVars) {
                                resolvedValues[v.varKey] = linkedEmp.values[v.id] ?? v.defaultValue;
                            }
                        }
                        // Populate all dynamic entity variables defined by this department for this module
                        for (const ev of entityVars) {
                            resolvedValues[ev.varKey] = ent.values?.[ev.id] ?? ev.defaultValue;
                        }
                        // Universal record tags + backward-compatible fallback tags
                        const fallbackEntityTags = {
                            'ناوی_تۆمار': ent.name,
                            'ژمارەی_تۆمار': ent.licenseNumber || `#${ent.id}`,
                            'ناوی_تاقیگە': ent.name,
                            'ناوی_شوێن': ent.name,
                            'ژمارەی_مۆڵەت': ent.licenseNumber || `#${ent.id}`,
                            'ناوی_خاوەن_تاقیگە': ent.ownerName,
                            'ناوی_خاوەن': ent.ownerName,
                            'بەڕێوەبەری_تاقیگە': ent.directorName || ent.ownerName,
                            'بەڕێوەبەری_هونەری': ent.directorName || ent.ownerName,
                            'بەڕێوەبەر': ent.directorName || ent.ownerName,
                            'بواری_تاقیگە': ent.specialty,
                            'بوار': ent.specialty,
                            'پسپۆری': ent.specialty,
                            'ناونیشان': ent.address,
                            'ژمارەی_مۆبایل': ent.phone,
                            'بەرواری_دەرچوون': ent.issueDate,
                        };
                        for (const [k, val] of Object.entries(fallbackEntityTags)) {
                            if (!resolvedValues[k])
                                resolvedValues[k] = val;
                        }
                        if (!resolvedValues['تێبینی'])
                            resolvedValues['تێبینی'] = ent.notes;
                    }
                    else {
                        const emp = empMap.get(targetId);
                        for (const v of empVars) {
                            resolvedValues[v.varKey] = emp.values[v.id] ?? v.defaultValue;
                        }
                        resolvedValues['کۆدی_کارمەند'] = emp.employeeCode;
                        resolvedValues['Variable 1'] = renewalNumber;
                        resolvedValues['Variable 2'] = renewalDate;
                    }
                    // Apply module-specific & department-wide contract variables
                    for (const cv of contractVars) {
                        if (cv.fieldType === 'autoSequence') {
                            if (!resolvedValues[cv.varKey]) {
                                resolvedValues[cv.varKey] = renewalNumber;
                            }
                        }
                        else {
                            const supplied = String(contractValuesInput[String(cv.id)] ?? '').trim();
                            const fallback = cv.fieldType === 'date' && cv.defaultValue.trim().toUpperCase() === '@TODAY'
                                ? renewalDate
                                : cv.defaultValue;
                            const val = supplied || fallback;
                            if (val || !resolvedValues[cv.varKey]) {
                                resolvedValues[cv.varKey] = val;
                            }
                        }
                    }
                    const renderedHtmlSnapshot = template
                        ? buildPrintableContractHtml({
                            headerHtml: template.headerHtml,
                            bodyHtml: template.htmlBody,
                            footerHtml: template.footerHtml,
                            pageCss: template.pageCss,
                            values: resolvedValues,
                            blankUnmatchedTags: blankUnmatched,
                            convertDigitsToKurdish: useKurdishDigits,
                            documentFont,
                        })
                        : '';
                    let docxPath = '';
                    if (template?.filePath && fs.existsSync(template.filePath)) {
                        const safeModDir = sanitizeFileName(mod.permKey);
                        const yearDir = path.join(config.archiveDir, `dept_${deptId}_mod_${safeModDir}`, String(renewalYear));
                        fs.mkdirSync(yearDir, { recursive: true });
                        const fname = sanitizeFileName(`${renewalYear}_${renewalNumber}_${targetName}`);
                        docxPath = path.join(yearDir, `${fname}_${Date.now()}.docx`);
                        generateDocxFile({
                            templatePath: template.filePath,
                            outputPath: docxPath,
                            values: resolvedValues,
                            blankUnmatchedGuillemets: blankUnmatched,
                            convertDigitsToKurdish: useKurdishDigits,
                        });
                    }
                    const rid = await repo.saveModuleRenewalTx(tx, {
                        departmentId: deptId,
                        moduleKey: mod.permKey,
                        targetType,
                        targetId,
                        templateId: template?.id ?? null,
                        createdByUserId: req.user?.id ?? null,
                        renewalYear,
                        renewalNumber,
                        renewalDate,
                        validFrom,
                        validUntil,
                        feeAmount,
                        notes,
                        docxPath,
                        renderedHtmlSnapshot,
                        resolvedValues,
                        enforceUniqueYear,
                    });
                    ids.push(rid);
                }
                return ids;
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                departmentId: deptId,
                action: 'renew_module_records',
                entityType: mod.permKey,
                entityId: createdIds.join(','),
                details: { count: createdIds.length, renewalYear, targetType },
            });
            const allRenewals = await repo.loadModuleRenewals(deptId, mod.permKey);
            const createdSet = new Set(createdIds);
            const createdRenewals = allRenewals
                .filter((r) => createdSet.has(r.id))
                .sort((a, b) => a.id - b.id);
            res.status(201).json({
                count: createdIds.length,
                renewals: createdRenewals,
                entities: targetType === 'entity'
                    ? await repo.loadModuleEntities(deptId, mod.permKey)
                    : [],
            });
        }
        catch (err) {
            const e = err;
            const msg = String(err ?? '');
            if (e?.code === 'DUPLICATE_RENEWAL' ||
                msg.includes('UNIQUE constraint failed') ||
                msg.includes('idx_module_renewals_unique_year') ||
                msg.includes('duplicate key value violates unique constraint')) {
                const names = (e.duplicates ?? [])
                    .map((d) => `${d.targetName} (${d.renewalNumber}, ${d.validUntil})`)
                    .join('، ');
                res.status(409).json({
                    error: names
                        ? `Already renewed for ${renewalYear}: ${names}`
                        : `Duplicate renewal blocked: already renewed for ${renewalYear}`,
                    code: 'DUPLICATE_RENEWAL',
                    duplicates: e.duplicates ?? [],
                });
                return;
            }
            throw err;
        }
    });
    router.get('/:moduleKey/renewals/:id/docx', requireAuth, resolveDepartment, resolveRenewalModule, async (req, res) => {
        const deptId = req.department.id;
        const mod = req.renewalModule;
        const renewals = await repo.loadModuleRenewals(deptId, mod.permKey);
        const rec = renewals.find((r) => r.id === Number(req.params.id));
        if (!rec || !rec.docxPath || !fs.existsSync(rec.docxPath)) {
            res.status(404).json({ error: 'No .docx file available for this renewal' });
            return;
        }
        res.download(rec.docxPath, `${sanitizeFileName(`${rec.renewalYear}_${rec.renewalNumber}_${rec.targetName}`)}.docx`);
    });
    router.delete('/:moduleKey/renewals/:id', requireAuth, resolveDepartment, resolveRenewalModule, requireDeptAdmin, async (req, res) => {
        const deptId = req.department.id;
        const mod = req.renewalModule;
        const deleted = await repo.deleteModuleRenewal(deptId, mod.permKey, Number(req.params.id));
        if (deleted?.docxPath && fs.existsSync(deleted.docxPath)) {
            try {
                fs.unlinkSync(deleted.docxPath);
            }
            catch {
                // ignore
            }
        }
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'delete_module_renewal',
            entityType: mod.permKey,
            entityId: Number(req.params.id),
        });
        res.json({ ok: true });
    });
    return router;
}
//# sourceMappingURL=modules.js.map