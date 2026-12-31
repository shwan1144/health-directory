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
export function createLicensesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin) {
    const router = Router();
    const ensureLabLicenseModule = (req, res, next) => {
        if (!req.department?.hasPrivateLicenses) {
            res.status(403).json({
                error: 'Private Lab Licenses module is not enabled for this department',
            });
            return;
        }
        next();
    };
    router.get('/', requireAuth, resolveDepartment, ensureLabLicenseModule, async (req, res) => {
        const deptId = req.department.id;
        const year = req.query.year ? Number(req.query.year) : undefined;
        const [labs, renewals, nextNumber] = await Promise.all([
            repo.loadPrivateLabs(deptId),
            repo.loadLabRenewals(deptId, year),
            repo.nextLabRenewalNumber(deptId, year || new Date().getFullYear()),
        ]);
        res.json({ labs, renewals, nextRenewalNumber: nextNumber });
    });
    // Head of Lab Dept (dept_admin) or Super Admin registers a Private Lab License
    router.post('/labs', requireAuth, resolveDepartment, ensureLabLicenseModule, requireDeptAdmin, async (req, res) => {
        const b = req.body ?? {};
        const labName = String(b.labName ?? '').trim();
        if (!labName) {
            res.status(400).json({ error: 'Lab name is required' });
            return;
        }
        const deptId = req.department.id;
        const year = new Date().getFullYear();
        const id = await repo.savePrivateLab({
            departmentId: deptId,
            licenseNumber: String(b.licenseNumber ?? ''),
            labName,
            ownerName: String(b.ownerName ?? ''),
            directorName: String(b.directorName ?? ''),
            employeeId: b.employeeId ? Number(b.employeeId) : null,
            specialty: String(b.specialty ?? ''),
            address: String(b.address ?? ''),
            phone: String(b.phone ?? ''),
            issueDate: String(b.issueDate ?? todayStr()),
            expiryDate: String(b.expiryDate ?? `${year}/12/31`),
            status: b.status || 'active',
            notes: String(b.notes ?? ''),
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'register_private_lab',
            entityType: 'private_lab',
            entityId: id,
            details: { labName, licenseNumber: b.licenseNumber },
        });
        res.status(201).json({ id, labs: await repo.loadPrivateLabs(deptId) });
    });
    router.put('/labs/:id', requireAuth, resolveDepartment, ensureLabLicenseModule, requireDeptAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const b = req.body ?? {};
        const deptId = req.department.id;
        const labName = String(b.labName ?? '').trim();
        if (!id || !labName) {
            res.status(400).json({ error: 'Lab name is required' });
            return;
        }
        await repo.savePrivateLab({
            id,
            departmentId: deptId,
            licenseNumber: String(b.licenseNumber ?? ''),
            labName,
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
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'update_private_lab',
            entityType: 'private_lab',
            entityId: id,
            details: { labName, status: b.status },
        });
        res.json({ id, labs: await repo.loadPrivateLabs(deptId) });
    });
    router.delete('/labs/:id', requireAuth, resolveDepartment, ensureLabLicenseModule, requireDeptAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const deptId = req.department.id;
        await repo.deletePrivateLab(deptId, id);
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'delete_private_lab',
            entityType: 'private_lab',
            entityId: id,
        });
        res.json({ ok: true, labs: await repo.loadPrivateLabs(deptId) });
    });
    // Renew one or multiple Private Lab Licenses yearly (with atomic yearly sequence + printable certificate!)
    router.post('/renew', requireAuth, resolveDepartment, ensureLabLicenseModule, requireDeptAdmin, async (req, res) => {
        const deptId = req.department.id;
        const b = req.body ?? {};
        const labIds = Array.isArray(b.labIds)
            ? b.labIds.map(Number).filter((n) => !Number.isNaN(n))
            : b.labId
                ? [Number(b.labId)]
                : [];
        if (labIds.length === 0) {
            res.status(400).json({ error: 'Select at least one private lab to renew' });
            return;
        }
        const renewalYear = Number(b.renewalYear) || new Date().getFullYear();
        const renewalDate = String(b.renewalDate ?? '').trim() || todayStr();
        const validFrom = String(b.validFrom ?? '').trim() || `${renewalYear}/01/01`;
        const validUntil = String(b.validUntil ?? '').trim() || `${renewalYear}/12/31`;
        const feeAmount = String(b.feeAmount ?? '').trim();
        const notes = String(b.notes ?? '').trim();
        const templateId = b.templateId ? Number(b.templateId) : null;
        const templates = await repo.loadTemplates(deptId);
        const template = (templateId ? templates.find((t) => t.id === templateId) : undefined) ||
            templates.find((t) => t.isDefault) ||
            templates[0] ||
            null;
        const vars = await repo.loadVariables(deptId, false);
        const settings = await repo.loadSettings();
        const useKurdishDigits = settings.kurdish_digits === '1';
        const blankUnmatched = settings.blank_unmatched_tags === '1';
        const documentFont = settings.document_font || 'Calibri';
        const globalValues = {};
        for (const v of vars.filter((x) => x.scope === 'global')) {
            globalValues[v.varKey] = v.defaultValue;
        }
        const allLabs = await repo.loadPrivateLabs(deptId);
        const labById = new Map(allLabs.map((l) => [l.id, l]));
        const targets = labIds
            .map((id) => labById.get(id))
            .filter((l) => Boolean(l));
        if (targets.length === 0) {
            res.status(404).json({ error: 'No matching private labs found' });
            return;
        }
        const db = repo.getDbAdapter();
        const createdIds = await db.transaction(async (tx) => {
            let seq = await repo.nextLabRenewalNumber(deptId, renewalYear, tx);
            const ids = [];
            for (const lab of targets) {
                const renewalNumber = `${renewalYear}-${seq++}`;
                const resolvedValues = {
                    ...globalValues,
                    'ناوی_تاقیگە': lab.labName,
                    'ژمارەی_مۆڵەت': lab.licenseNumber || `#${lab.id}`,
                    'ناوی_خاوەن_تاقیگە': lab.ownerName,
                    'بەڕێوەبەری_تاقیگە': lab.directorName || lab.ownerName,
                    'بواری_تاقیگە': lab.specialty,
                    'ناونیشان': lab.address,
                    'ژمارەی_مۆبایل': lab.phone,
                    'بەرواری_دەرچوون': lab.issueDate,
                    'بەرواری_دەستپێکردن': validFrom,
                    'بەرواری_بەسەرچوون': validUntil,
                    'ساڵی_نوێکردنەوە': String(renewalYear),
                    'ژمارەی_نوێکردنەوە': renewalNumber,
                    'بەرواری_نوێکردنەوە': renewalDate,
                    'بڕی_ڕسومات': feeAmount,
                    'تێبینی': notes || lab.notes,
                };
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
                    const yearDir = path.join(config.archiveDir, `dept_${deptId}_licenses`, String(renewalYear));
                    fs.mkdirSync(yearDir, { recursive: true });
                    const fname = sanitizeFileName(`${renewalYear}_${renewalNumber}_${lab.labName}`);
                    docxPath = path.join(yearDir, `${fname}_${Date.now()}.docx`);
                    generateDocxFile({
                        templatePath: template.filePath,
                        outputPath: docxPath,
                        values: resolvedValues,
                        blankUnmatchedGuillemets: blankUnmatched,
                        convertDigitsToKurdish: useKurdishDigits,
                    });
                }
                const rid = await repo.saveLabRenewalTx(tx, {
                    departmentId: deptId,
                    labId: lab.id,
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
                });
                ids.push(rid);
            }
            return ids;
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'renew_private_lab_license',
            entityType: 'lab_license_renewal',
            entityId: createdIds.join(','),
            details: { count: createdIds.length, renewalYear },
        });
        const allRenewals = await repo.loadLabRenewals(deptId);
        const createdSet = new Set(createdIds);
        const createdRenewals = allRenewals
            .filter((r) => createdSet.has(r.id))
            .sort((a, b) => a.id - b.id);
        res.status(201).json({
            count: createdIds.length,
            renewals: createdRenewals,
            labs: await repo.loadPrivateLabs(deptId),
        });
    });
    router.get('/renewals/:id/docx', requireAuth, resolveDepartment, ensureLabLicenseModule, async (req, res) => {
        const deptId = req.department.id;
        const renewals = await repo.loadLabRenewals(deptId);
        const rec = renewals.find((r) => r.id === Number(req.params.id));
        if (!rec || !rec.docxPath || !fs.existsSync(rec.docxPath)) {
            res.status(404).json({ error: 'No .docx file available for this license renewal' });
            return;
        }
        res.download(rec.docxPath, `${sanitizeFileName(`${rec.renewalYear}_${rec.renewalNumber}_${rec.labName}`)}.docx`);
    });
    router.delete('/renewals/:id', requireAuth, resolveDepartment, ensureLabLicenseModule, requireDeptAdmin, async (req, res) => {
        await repo.deleteLabRenewal(req.department.id, Number(req.params.id));
        res.json({ ok: true });
    });
    return router;
}
//# sourceMappingURL=licenses.js.map