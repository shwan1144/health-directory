import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import AdmZip from 'adm-zip';
import { config, sanitizeFileName } from '../config.js';
import { generateDocxBuffer, generateDocxFile } from '../services/docxEngine.js';
import { buildPrintableContractHtml } from '../services/htmlEngine.js';
function formatToday() {
    const now = new Date();
    return `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
}
function resolveDefault(v) {
    if (v.fieldType === 'date' && v.defaultValue.trim().toUpperCase() === '@TODAY') {
        return formatToday();
    }
    return v.defaultValue;
}
function buildEntityTemplateValues(entity, entityVars, year, docNumber, docDate) {
    const out = {};
    for (const ev of entityVars) {
        out[ev.varKey] = entity.values?.[ev.id] ?? resolveDefault(ev);
    }
    const fallbacks = {
        'ناوی_تاقیگە': entity.name,
        'ناوی_تۆمار': entity.name,
        'ژمارەی_تۆمار': entity.licenseNumber || `#${entity.id}`,
        'ژمارەی_مۆڵەت': entity.licenseNumber || `#${entity.id}`,
        'ناوی_خاوەن_تاقیگە': entity.ownerName,
        'ناوی_خاوەن': entity.ownerName,
        'بەڕێوەبەری_تاقیگە': entity.directorName || entity.ownerName,
        'بەڕێوەبەری_هونەری': entity.directorName || entity.ownerName,
        'بواری_تاقیگە': entity.specialty,
        'بوار': entity.specialty,
        'ناونیشان': entity.address,
        'ژمارەی_مۆبایل': entity.phone,
        'بەرواری_دەرچوون': entity.issueDate,
        'بەرواری_دەستپێکردن': entity.issueDate || `${year}/01/01`,
        'بەرواری_بەسەرچوون': entity.expiryDate || `${year}/12/31`,
        'ساڵی_نوێکردنەوە': String(year),
        'ژمارەی_نوێکردنەوە': docNumber,
        'بەرواری_نوێکردنەوە': docDate || formatToday(),
        'تێبینی': entity.notes,
    };
    for (const [k, v] of Object.entries(fallbacks)) {
        if (!out[k])
            out[k] = v;
    }
    return out;
}
function buildOrderCommonValues(opts) {
    const vals = {
        'ژمارەی_فەرمان': opts.docNumber,
        'ژمارەی_نووسراو': opts.docNumber,
        'بەرواری_فەرمان': opts.docDate || formatToday(),
        'بەرواری_نووسراو': opts.docDate || formatToday(),
        'ساڵ': String(opts.year),
        'ناوی_بەش': opts.departmentName,
    };
    if (opts.orderRecipient !== undefined) {
        vals['بۆ'] = opts.orderRecipient;
        vals['ئاڕاستە_بۆ'] = opts.orderRecipient;
        vals['ئاڕاستە'] = opts.orderRecipient;
    }
    if (opts.orderSubject !== undefined) {
        vals['بابەت'] = opts.orderSubject;
        vals['بابەتی_فەرمان'] = opts.orderSubject;
        vals['بابەتی_نووسراو'] = opts.orderSubject;
    }
    if (opts.orderCc !== undefined) {
        vals['وێنەیەک_بۆ'] = opts.orderCc;
        vals['کۆپی_بۆ'] = opts.orderCc;
    }
    return vals;
}
export function createContractsRouter(repo, requireAuth, resolveDepartment) {
    const router = Router();
    router.get('/', requireAuth, resolveDepartment, async (req, res) => {
        const deptId = req.department.id;
        const year = req.query.year ? Number(req.query.year) : undefined;
        const employeeId = req.query.employeeId ? Number(req.query.employeeId) : undefined;
        const batchId = req.query.batchId ? String(req.query.batchId) : undefined;
        const contracts = await repo.loadContracts({
            departmentId: deptId,
            year,
            employeeId,
            batchId,
        });
        res.json({ contracts });
    });
    router.get('/next-sequences', requireAuth, resolveDepartment, async (req, res) => {
        const deptId = req.department.id;
        const year = Number(req.query.year) || new Date().getFullYear();
        const vars = await repo.loadVariables(deptId, false);
        const seqVars = vars.filter((v) => v.scope === 'contract' && v.fieldType === 'autoSequence');
        const sequences = {};
        for (const v of seqVars) {
            const startAt = Number(v.defaultValue) || 1;
            sequences[v.id] = await repo.nextSequenceNumber(deptId, year, v.id, startAt);
        }
        res.json({ year, sequences });
    });
    router.post('/generate', requireAuth, resolveDepartment, async (req, res) => {
        const dept = req.department;
        const deptId = dept.id;
        if (!dept.permissions.includes('documents.orders')) {
            res.status(403).json({ error: 'Orders / New Document module is disabled for this department' });
            return;
        }
        const b = req.body ?? {};
        const templateId = Number(b.templateId);
        const year = Number(b.year) || new Date().getFullYear();
        const contractValuesInput = b.contractValues ?? {};
        const globalOverrides = req.user?.isSuperAdmin && b.globalOverrides && typeof b.globalOverrides === 'object'
            ? b.globalOverrides
            : {};
        const targetMode = String(b.targetMode ?? '').trim().toLowerCase();
        const isGeneralOrder = targetMode === 'general';
        const orderRecipient = String(b.orderRecipient ?? '').trim();
        const orderSubject = String(b.orderSubject ?? '').trim();
        const orderCc = String(b.orderCc ?? '').trim();
        const moduleKey = isGeneralOrder ? 'documents.orders' : String(b.moduleKey ?? '').trim();
        const entityId = !isGeneralOrder && b.entityId ? Number(b.entityId) : null;
        const employeeId = !isGeneralOrder && b.employeeId ? Number(b.employeeId) : null;
        const template = await repo.getTemplateById(templateId);
        if (!template || template.departmentId !== deptId) {
            res.status(404).json({ error: 'Template not found in this department' });
            return;
        }
        let entity;
        let employee = employeeId ? await repo.getEmployeeById(employeeId) : undefined;
        if (isGeneralOrder) {
            // General / Departmental official order — no employee or entity required
        }
        else if (moduleKey && entityId) {
            const entities = await repo.loadModuleEntities(deptId, moduleKey);
            entity = entities.find((e) => e.id === entityId);
            if (!entity) {
                res.status(404).json({ error: 'Selected record not found in this department' });
                return;
            }
            if (!employee && entity.employeeId) {
                employee = await repo.getEmployeeById(entity.employeeId);
            }
        }
        else if (!employee) {
            res.status(404).json({ error: 'Employee or record not found' });
            return;
        }
        const allVars = await repo.loadVariables(deptId, false);
        const effectiveModKey = moduleKey || template.moduleKey || '';
        const vars = allVars.filter((v) => v.scope === 'employee' ||
            v.moduleKey === '' ||
            (effectiveModKey && v.moduleKey === effectiveModKey));
        const entityVars = vars.filter((v) => v.scope === 'entity' && effectiveModKey && v.moduleKey === effectiveModKey);
        const settings = await repo.loadSettings();
        const preferredIds = await repo.getPreferredNameVarIds();
        const targetName = isGeneralOrder
            ? orderSubject && orderRecipient
                ? `${orderSubject} — ${orderRecipient}`
                : orderSubject || orderRecipient || template.name
            : entity
                ? entity.name
                : repo.resolveEmployeeDisplayName(employee, preferredIds);
        const useKurdishDigits = settings.kurdish_digits === '1';
        const blankUnmatched = settings.blank_unmatched_tags === '1';
        const documentFont = settings.document_font || 'Calibri';
        const db = repo.getDbAdapter();
        const createdId = await db.transaction(async (tx) => {
            const resolvedValues = {};
            const contractVarValues = {};
            for (const v of [
                ...vars.filter((x) => x.scope === 'global' && x.moduleKey === ''),
                ...vars.filter((x) => x.scope === 'global' && x.moduleKey !== ''),
            ]) {
                const val = globalOverrides[v.varKey] !== undefined
                    ? String(globalOverrides[v.varKey])
                    : resolveDefault(v);
                resolvedValues[v.varKey] = val;
            }
            if (employee) {
                for (const v of vars.filter((x) => x.scope === 'employee')) {
                    const val = employee.values[v.id] ?? resolveDefault(v);
                    resolvedValues[v.varKey] = val;
                }
            }
            let contractNumber = '';
            let contractDate = '';
            for (const v of vars.filter((x) => x.scope === 'contract')) {
                let val;
                if (v.fieldType === 'autoSequence') {
                    const nextNum = await repo.nextSequenceNumber(deptId, year, v.id, Number(v.defaultValue) || 1, tx);
                    val = String(nextNum);
                }
                else {
                    const supplied = String(contractValuesInput[String(v.id)] ?? '').trim();
                    val = supplied || resolveDefault(v);
                }
                resolvedValues[v.varKey] = val;
                contractVarValues[v.id] = val;
                if (!contractNumber &&
                    (v.varKey === 'Variable 1' ||
                        v.fieldType === 'autoSequence' ||
                        v.varKey.toLowerCase().includes('number') ||
                        v.varKey.includes('ژمارە'))) {
                    contractNumber = val;
                }
                if (!contractDate &&
                    (v.varKey === 'Variable 2' ||
                        v.fieldType === 'date' ||
                        v.varKey.includes('بەروار'))) {
                    contractDate = val;
                }
            }
            if (entity) {
                const entityVals = buildEntityTemplateValues(entity, entityVars, year, contractNumber || `${year}-${entity.id}`, contractDate || formatToday());
                // Apply entity fields (allow explicit contract form values to override if filled)
                for (const [k, v] of Object.entries(entityVals)) {
                    if (!resolvedValues[k]) {
                        resolvedValues[k] = v;
                    }
                }
            }
            const orderCommonVals = buildOrderCommonValues({
                departmentName: dept.nameCkb,
                year,
                docNumber: contractNumber,
                docDate: contractDate || formatToday(),
                orderRecipient: isGeneralOrder ? orderRecipient : undefined,
                orderSubject: isGeneralOrder ? orderSubject : undefined,
                orderCc: isGeneralOrder ? orderCc : undefined,
            });
            for (const [k, v] of Object.entries(orderCommonVals)) {
                if (!resolvedValues[k]) {
                    resolvedValues[k] = v;
                }
            }
            const renderedHtmlSnapshot = buildPrintableContractHtml({
                headerHtml: template.headerHtml,
                bodyHtml: template.htmlBody,
                footerHtml: template.footerHtml,
                pageCss: template.pageCss,
                values: resolvedValues,
                blankUnmatchedTags: blankUnmatched,
                convertDigitsToKurdish: useKurdishDigits,
                documentFont,
            });
            let docxPath = '';
            if (template.filePath && fs.existsSync(template.filePath)) {
                const yearDir = path.join(config.archiveDir, `dept_${deptId}`, String(year));
                fs.mkdirSync(yearDir, { recursive: true });
                const safeName = sanitizeFileName(`${year}_${contractNumber || Date.now()}_${targetName}`);
                docxPath = path.join(yearDir, `${safeName}_${Date.now()}.docx`);
                generateDocxFile({
                    templatePath: template.filePath,
                    outputPath: docxPath,
                    values: resolvedValues,
                    blankUnmatchedGuillemets: blankUnmatched,
                    convertDigitsToKurdish: useKurdishDigits,
                });
            }
            return repo.saveContractTx(tx, {
                departmentId: deptId,
                employeeId: entity ? (entity.employeeId ?? null) : employee ? employee.id : null,
                moduleKey: entity ? moduleKey : '',
                entityId: entity ? entity.id : null,
                targetName,
                templateId,
                createdByUserId: req.user?.id ?? null,
                batchId: '',
                contractYear: year,
                contractNumber,
                contractDate,
                docxPath,
                renderedHtmlSnapshot,
                resolvedValues,
                contractVarValues,
                status: 'generated',
            });
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'generate_document',
            entityType: isGeneralOrder ? 'order' : entity ? moduleKey : 'contract',
            entityId: createdId,
            details: { targetName, template: template.name, year, targetMode: isGeneralOrder ? 'general' : entity ? 'entity' : 'employee' },
        });
        const contract = await repo.getContractById(deptId, createdId);
        res.status(201).json({ contract });
    });
    router.post('/generate-batch', requireAuth, resolveDepartment, async (req, res) => {
        const dept = req.department;
        const deptId = dept.id;
        if (!dept.permissions.includes('documents.orders')) {
            res.status(403).json({ error: 'Orders / New Document module is disabled for this department' });
            return;
        }
        const b = req.body ?? {};
        const moduleKey = String(b.moduleKey ?? '').trim();
        const entityIds = Array.isArray(b.entityIds)
            ? b.entityIds.map(Number).filter((n) => !Number.isNaN(n))
            : [];
        const employeeIds = Array.isArray(b.employeeIds)
            ? b.employeeIds.map(Number).filter((n) => !Number.isNaN(n))
            : [];
        const templateId = Number(b.templateId);
        const year = Number(b.year) || new Date().getFullYear();
        const prefix = String(b.prefix ?? '');
        const startSeqInput = Number(b.startSequence);
        const contractValuesInput = b.contractValues ?? {};
        const globalOverrides = req.user?.isSuperAdmin && b.globalOverrides && typeof b.globalOverrides === 'object'
            ? b.globalOverrides
            : {};
        const isEntityBatch = Boolean(moduleKey && entityIds.length > 0);
        if (!isEntityBatch && employeeIds.length === 0) {
            res.status(400).json({ error: 'Select at least one record' });
            return;
        }
        const template = await repo.getTemplateById(templateId);
        if (!template || template.departmentId !== deptId) {
            res.status(404).json({ error: 'Template not found in this department' });
            return;
        }
        const allEmployees = await repo.loadEmployees();
        const empById = new Map(allEmployees.map((e) => [e.id, e]));
        let batchTargets = [];
        const preferredIds = await repo.getPreferredNameVarIds();
        if (isEntityBatch) {
            const allEntities = await repo.loadModuleEntities(deptId, moduleKey);
            const entById = new Map(allEntities.map((e) => [e.id, e]));
            batchTargets = entityIds
                .map((id) => entById.get(id))
                .filter((e) => Boolean(e))
                .map((ent) => ({
                targetName: ent.name,
                entity: ent,
                employee: ent.employeeId ? empById.get(ent.employeeId) : undefined,
            }));
        }
        else {
            batchTargets = employeeIds
                .map((id) => empById.get(id))
                .filter((e) => Boolean(e))
                .map((emp) => ({
                targetName: repo.resolveEmployeeDisplayName(emp, preferredIds),
                entity: undefined,
                employee: emp,
            }));
        }
        if (batchTargets.length === 0) {
            res.status(404).json({ error: 'No matching records found' });
            return;
        }
        const allVars = await repo.loadVariables(deptId, false);
        const effectiveModKey = moduleKey || template.moduleKey || '';
        const vars = allVars.filter((v) => v.scope === 'employee' ||
            v.moduleKey === '' ||
            (effectiveModKey && v.moduleKey === effectiveModKey));
        const entityVars = vars.filter((v) => v.scope === 'entity' && effectiveModKey && v.moduleKey === effectiveModKey);
        const settings = await repo.loadSettings();
        const useKurdishDigits = settings.kurdish_digits === '1';
        const blankUnmatched = settings.blank_unmatched_tags === '1';
        const documentFont = settings.document_font || 'Calibri';
        const batchId = `batch_d${deptId}_${year}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const contractVars = vars.filter((v) => v.scope === 'contract');
        const numberVar = contractVars.find((v) => v.fieldType === 'autoSequence') ||
            contractVars.find((v) => v.varKey === 'Variable 1') ||
            contractVars.find((v) => v.varKey.includes('ژمارە'));
        const db = repo.getDbAdapter();
        const createdIds = await db.transaction(async (tx) => {
            let currentSeq;
            if (numberVar?.fieldType === 'autoSequence') {
                currentSeq = await repo.nextSequenceNumber(deptId, year, numberVar.id, Number(numberVar.defaultValue) || 1, tx);
            }
            else {
                currentSeq =
                    !Number.isNaN(startSeqInput) && startSeqInput > 0
                        ? startSeqInput
                        : numberVar
                            ? await repo.nextSequenceNumber(deptId, year, numberVar.id, 1, tx)
                            : 1;
            }
            const ids = [];
            for (const item of batchTargets) {
                const resolvedValues = {};
                const contractVarValues = {};
                for (const v of [
                    ...vars.filter((x) => x.scope === 'global' && x.moduleKey === ''),
                    ...vars.filter((x) => x.scope === 'global' && x.moduleKey !== ''),
                ]) {
                    resolvedValues[v.varKey] =
                        globalOverrides[v.varKey] !== undefined
                            ? String(globalOverrides[v.varKey])
                            : resolveDefault(v);
                }
                if (item.employee) {
                    for (const v of vars.filter((x) => x.scope === 'employee')) {
                        resolvedValues[v.varKey] = item.employee.values[v.id] ?? resolveDefault(v);
                    }
                }
                let contractNumber = '';
                let contractDate = '';
                for (const v of contractVars) {
                    let val;
                    if (numberVar && v.id === numberVar.id) {
                        val = `${prefix}${currentSeq}`;
                        contractNumber = val;
                    }
                    else {
                        const supplied = String(contractValuesInput[String(v.id)] ?? '').trim();
                        val = supplied || resolveDefault(v);
                    }
                    resolvedValues[v.varKey] = val;
                    contractVarValues[v.id] = val;
                    if (!contractDate &&
                        (v.varKey === 'Variable 2' ||
                            v.fieldType === 'date' ||
                            v.varKey.includes('بەروار'))) {
                        contractDate = val;
                    }
                }
                if (item.entity) {
                    const entityVals = buildEntityTemplateValues(item.entity, entityVars, year, contractNumber || `${prefix}${currentSeq}`, contractDate || formatToday());
                    for (const [k, v] of Object.entries(entityVals)) {
                        if (!resolvedValues[k]) {
                            resolvedValues[k] = v;
                        }
                    }
                }
                const orderCommonVals = buildOrderCommonValues({
                    departmentName: dept.nameCkb,
                    year,
                    docNumber: contractNumber || `${prefix}${currentSeq}`,
                    docDate: contractDate || formatToday(),
                });
                for (const [k, v] of Object.entries(orderCommonVals)) {
                    if (!resolvedValues[k]) {
                        resolvedValues[k] = v;
                    }
                }
                currentSeq++;
                const renderedHtmlSnapshot = buildPrintableContractHtml({
                    headerHtml: template.headerHtml,
                    bodyHtml: template.htmlBody,
                    footerHtml: template.footerHtml,
                    pageCss: template.pageCss,
                    values: resolvedValues,
                    blankUnmatchedTags: blankUnmatched,
                    convertDigitsToKurdish: useKurdishDigits,
                    documentFont,
                });
                let docxPath = '';
                if (template.filePath && fs.existsSync(template.filePath)) {
                    const yearDir = path.join(config.archiveDir, `dept_${deptId}`, String(year));
                    fs.mkdirSync(yearDir, { recursive: true });
                    const safeName = sanitizeFileName(`${year}_${contractNumber || currentSeq}_${item.targetName}`);
                    docxPath = path.join(yearDir, `${safeName}_${Date.now()}_${ids.length}.docx`);
                    generateDocxFile({
                        templatePath: template.filePath,
                        outputPath: docxPath,
                        values: resolvedValues,
                        blankUnmatchedGuillemets: blankUnmatched,
                        convertDigitsToKurdish: useKurdishDigits,
                    });
                }
                const cid = await repo.saveContractTx(tx, {
                    departmentId: deptId,
                    employeeId: item.entity ? (item.entity.employeeId ?? null) : item.employee.id,
                    moduleKey: item.entity ? moduleKey : '',
                    entityId: item.entity ? item.entity.id : null,
                    targetName: item.targetName,
                    templateId,
                    createdByUserId: req.user?.id ?? null,
                    batchId,
                    contractYear: year,
                    contractNumber,
                    contractDate,
                    docxPath,
                    renderedHtmlSnapshot,
                    resolvedValues,
                    contractVarValues,
                    status: 'generated',
                });
                ids.push(cid);
            }
            return ids;
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'generate_batch_documents',
            entityType: isEntityBatch ? moduleKey : 'contract',
            entityId: batchId,
            details: { count: createdIds.length, template: template.name, year },
        });
        const contracts = await repo.loadContracts({ departmentId: deptId, batchId });
        contracts.sort((a, b) => a.id - b.id);
        res.status(201).json({
            batchId,
            count: createdIds.length,
            contracts,
        });
    });
    router.get('/:id/docx', requireAuth, resolveDepartment, async (req, res) => {
        const deptId = req.department.id;
        const contract = await repo.getContractById(deptId, Number(req.params.id));
        if (!contract) {
            res.status(404).json({ error: 'Contract not found' });
            return;
        }
        const downloadName = `${sanitizeFileName(`${contract.contractYear}_${contract.contractNumber || contract.id}_${contract.employeeName}`)}.docx`;
        if (contract.docxPath && fs.existsSync(contract.docxPath)) {
            res.download(contract.docxPath, downloadName);
            return;
        }
        if (contract.templateId) {
            const tpl = await repo.getTemplateById(contract.templateId);
            if (tpl?.filePath && fs.existsSync(tpl.filePath)) {
                const settings = await repo.loadSettings();
                const buf = generateDocxBuffer({
                    templatePath: tpl.filePath,
                    values: contract.resolvedValues,
                    blankUnmatchedGuillemets: settings.blank_unmatched_tags === '1',
                    convertDigitsToKurdish: settings.kurdish_digits === '1',
                });
                res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
                res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
                res.send(buf);
                return;
            }
        }
        res.status(404).json({ error: 'No Word (.docx) source attached for this contract' });
    });
    router.get('/batch/:batchId/zip', requireAuth, resolveDepartment, async (req, res) => {
        const deptId = req.department.id;
        const batchId = String(req.params.batchId);
        const contracts = await repo.loadContracts({ departmentId: deptId, batchId });
        if (contracts.length === 0) {
            res.status(404).json({ error: 'Batch not found' });
            return;
        }
        const zip = new AdmZip();
        let added = 0;
        for (const c of contracts) {
            if (c.docxPath && fs.existsSync(c.docxPath)) {
                const fname = `${sanitizeFileName(`${c.contractYear}_${c.contractNumber || c.id}_${c.employeeName}`)}.docx`;
                zip.addFile(fname, fs.readFileSync(c.docxPath));
                added++;
            }
        }
        if (added === 0) {
            res.status(404).json({ error: 'No .docx files available in this batch' });
            return;
        }
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFileName(batchId)}.zip"`);
        res.send(zip.toBuffer());
    });
    router.delete('/:id', requireAuth, resolveDepartment, async (req, res) => {
        const deptId = req.department.id;
        const deleted = await repo.deleteContract(deptId, Number(req.params.id));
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
            action: 'delete_document',
            entityType: 'contract',
            entityId: Number(req.params.id),
        });
        res.json({ ok: true });
    });
    return router;
}
//# sourceMappingURL=contracts.js.map