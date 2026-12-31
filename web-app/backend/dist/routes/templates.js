import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { config, sanitizeFileName } from '../config.js';
import { scanDocxTemplate } from '../services/docxEngine.js';
import { importDocxToHtml } from '../services/docxImporter.js';
import { buildPrintableContractHtml, scanHtmlTemplate } from '../services/htmlEngine.js';
const uploadTmp = multer({ dest: path.join(config.dataDir, 'tmp_uploads') });
const ENTITY_PREVIEW_VALUES = {
    'ناوی_تاقیگە': '[ناوی تاقیگە / شوێن]',
    'ناوی_تۆمار': '[ناوی تۆمار]',
    'ژمارەی_مۆڵەت': '[ژمارەی مۆڵەت]',
    'ناوی_خاوەن_تاقیگە': '[ناوی خاوەن]',
    'ناوی_خاوەن': '[ناوی خاوەن]',
    'بەڕێوەبەری_تاقیگە': '[بەڕێوەبەری هونەری]',
    'بەڕێوەبەری_هونەری': '[بەڕێوەبەری هونەری]',
    'بواری_تاقیگە': '[بوار / پسپۆری]',
    'بوار': '[بوار / پسپۆری]',
    'ناونیشان': '[ناونیشان]',
    'ژمارەی_مۆبایل': '[ژمارەی مۆبایل]',
    'بەرواری_دەرچوون': '[بەرواری دەرچوون]',
    'بەرواری_دەستپێکردن': '[بەرواری دەستپێکردن]',
    'بەرواری_بەسەرچوون': '[بەرواری بەسەرچوون]',
    'ساڵی_نوێکردنەوە': String(new Date().getFullYear()),
    'ژمارەی_نوێکردنەوە': '[ژمارەی نوێکردنەوە]',
    'بەرواری_نوێکردنەوە': '[بەرواری نوێکردنەوە]',
    'تێبینی': '[تێبینی]',
};
const ORDER_PREVIEW_VALUES = {
    'بۆ': '[ئاڕاستە بۆ]',
    'ئاڕاستە_بۆ': '[ئاڕاستە بۆ]',
    'ئاڕاستە': '[ئاڕاستە بۆ]',
    'بابەت': '[بابەتی فەرمان / نووسراو]',
    'بابەتی_فەرمان': '[بابەتی فەرمان]',
    'بابەتی_نووسراو': '[بابەتی نووسراو]',
    'وێنەیەک_بۆ': '[وێنەیەک بۆ / کۆپی]',
    'کۆپی_بۆ': '[وێنەیەک بۆ / کۆپی]',
    'ژمارەی_فەرمان': '[ژمارەی فەرمان]',
    'بەرواری_فەرمان': '[بەرواری فەرمان]',
    'ناوی_بەش': '[ناوی بەش]',
    'ساڵ': String(new Date().getFullYear()),
};
const BUILTIN_PLACEHOLDER_KEYS = [
    ...Object.keys(ENTITY_PREVIEW_VALUES),
    ...Object.keys(ORDER_PREVIEW_VALUES),
];
export function createTemplatesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin) {
    const router = Router();
    const scanCombinedVars = async (departmentId, tpl) => {
        const vars = await repo.loadVariables(departmentId, true);
        const knownKeys = Array.from(new Set([...vars.map((v) => v.varKey), ...BUILTIN_PLACEHOLDER_KEYS]));
        const htmlVars = scanHtmlTemplate([tpl.headerHtml, tpl.htmlBody, tpl.footerHtml], knownKeys);
        let docxVars = [];
        if (tpl.filePath && fs.existsSync(tpl.filePath)) {
            try {
                docxVars = scanDocxTemplate(tpl.filePath, knownKeys).variables;
            }
            catch {
                // ignore broken docx
            }
        }
        return Array.from(new Set([...htmlVars, ...docxVars]));
    };
    router.get('/', requireAuth, resolveDepartment, async (req, res) => {
        const templates = await repo.loadTemplates(req.department.id);
        res.json({ templates });
    });
    router.post('/', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const deptId = req.department.id;
        const b = req.body ?? {};
        const name = String(b.name ?? '').trim();
        const moduleKey = String(b.moduleKey ?? '').trim();
        if (!name) {
            res.status(400).json({ error: 'Template name is required' });
            return;
        }
        const headerHtml = String(b.headerHtml ?? '');
        const htmlBody = String(b.htmlBody ?? '');
        const footerHtml = String(b.footerHtml ?? '');
        const pageCss = String(b.pageCss ?? '');
        const detectedVars = await scanCombinedVars(deptId, {
            headerHtml,
            htmlBody,
            footerHtml,
            filePath: '',
        });
        const id = await repo.saveTemplate({
            departmentId: deptId,
            moduleKey,
            name,
            filePath: '',
            htmlBody,
            headerHtml,
            footerHtml,
            pageCss,
            detectedVars,
            isDefault: Boolean(b.isDefault),
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'create_template',
            entityType: 'template',
            entityId: id,
            details: { name },
        });
        res.status(201).json({ id, templates: await repo.loadTemplates(deptId) });
    });
    router.put('/:id', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const deptId = req.department.id;
        const id = Number(req.params.id);
        const existing = await repo.getTemplateById(id);
        if (!existing || existing.departmentId !== deptId) {
            res.status(404).json({ error: 'Template not found' });
            return;
        }
        const b = req.body ?? {};
        const name = String(b.name ?? existing.name).trim();
        const moduleKey = b.moduleKey !== undefined ? String(b.moduleKey ?? '').trim() : existing.moduleKey;
        const headerHtml = b.headerHtml !== undefined ? String(b.headerHtml) : existing.headerHtml;
        const htmlBody = b.htmlBody !== undefined ? String(b.htmlBody) : existing.htmlBody;
        const footerHtml = b.footerHtml !== undefined ? String(b.footerHtml) : existing.footerHtml;
        const pageCss = b.pageCss !== undefined ? String(b.pageCss) : existing.pageCss;
        const detectedVars = await scanCombinedVars(deptId, {
            headerHtml,
            htmlBody,
            footerHtml,
            filePath: existing.filePath,
        });
        await repo.saveTemplate({
            id,
            departmentId: deptId,
            moduleKey,
            name,
            filePath: existing.filePath,
            htmlBody,
            headerHtml,
            footerHtml,
            pageCss,
            detectedVars,
            isDefault: b.isDefault !== undefined ? Boolean(b.isDefault) : existing.isDefault,
        });
        res.json({ id, templates: await repo.loadTemplates(deptId) });
    });
    router.post('/import-docx', requireAuth, resolveDepartment, requireDeptAdmin, uploadTmp.single('file'), async (req, res) => {
        const deptId = req.department.id;
        if (!req.file) {
            res.status(400).json({ error: 'A .docx file is required' });
            return;
        }
        const ext = path.extname(req.file.originalname).toLowerCase();
        if (ext !== '.docx') {
            fs.unlinkSync(req.file.path);
            res.status(400).json({ error: 'Only .docx files are supported' });
            return;
        }
        const name = String(req.body?.name ?? '').trim() ||
            path.basename(req.file.originalname, '.docx');
        const moduleKey = String(req.body?.moduleKey ?? '').trim();
        const safeName = `dept${deptId}_${Date.now()}_${sanitizeFileName(name)}.docx`;
        const destPath = path.join(config.templatesDir, safeName);
        fs.renameSync(req.file.path, destPath);
        const imported = importDocxToHtml(destPath);
        const detectedVars = await scanCombinedVars(deptId, {
            headerHtml: imported.headerHtml,
            htmlBody: imported.htmlBody,
            footerHtml: imported.footerHtml,
            filePath: destPath,
        });
        const id = await repo.saveTemplate({
            departmentId: deptId,
            moduleKey,
            name,
            filePath: destPath,
            htmlBody: imported.htmlBody,
            headerHtml: imported.headerHtml,
            footerHtml: imported.footerHtml,
            pageCss: imported.pageCss,
            detectedVars,
            isDefault: false,
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'import_docx_template',
            entityType: 'template',
            entityId: id,
            details: { name },
        });
        res.status(201).json({
            id,
            extractedAssets: imported.extractedAssets,
            templates: await repo.loadTemplates(deptId),
        });
    });
    router.post('/:id/attach-docx', requireAuth, resolveDepartment, requireDeptAdmin, uploadTmp.single('file'), async (req, res) => {
        const deptId = req.department.id;
        const id = Number(req.params.id);
        const existing = await repo.getTemplateById(id);
        if (!existing || existing.departmentId !== deptId) {
            if (req.file && fs.existsSync(req.file.path))
                fs.unlinkSync(req.file.path);
            res.status(404).json({ error: 'Template not found' });
            return;
        }
        if (!req.file) {
            res.status(400).json({ error: 'A .docx file is required' });
            return;
        }
        const safeName = `dept${deptId}_${Date.now()}_${sanitizeFileName(existing.name)}.docx`;
        const destPath = path.join(config.templatesDir, safeName);
        fs.renameSync(req.file.path, destPath);
        if (existing.filePath && fs.existsSync(existing.filePath)) {
            try {
                fs.unlinkSync(existing.filePath);
            }
            catch {
                // ignore
            }
        }
        const overwriteHtml = req.body?.overwriteHtml === 'true' || req.body?.overwriteHtml === '1';
        let headerHtml = existing.headerHtml;
        let htmlBody = existing.htmlBody;
        let footerHtml = existing.footerHtml;
        let pageCss = existing.pageCss;
        if (overwriteHtml || !existing.htmlBody.trim()) {
            const imported = importDocxToHtml(destPath);
            headerHtml = imported.headerHtml;
            htmlBody = imported.htmlBody;
            footerHtml = imported.footerHtml;
            pageCss = imported.pageCss;
        }
        const detectedVars = await scanCombinedVars(deptId, {
            headerHtml,
            htmlBody,
            footerHtml,
            filePath: destPath,
        });
        await repo.saveTemplate({
            id,
            departmentId: deptId,
            moduleKey: existing.moduleKey,
            name: existing.name,
            filePath: destPath,
            htmlBody,
            headerHtml,
            footerHtml,
            pageCss,
            detectedVars,
            isDefault: existing.isDefault,
        });
        res.json({ id, templates: await repo.loadTemplates(deptId) });
    });
    router.post('/upload-asset', requireAuth, resolveDepartment, requireDeptAdmin, uploadTmp.single('file'), async (req, res) => {
        if (!req.file) {
            res.status(400).json({ error: 'Image file is required' });
            return;
        }
        const ext = path.extname(req.file.originalname).toLowerCase() || '.png';
        if (!['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) {
            fs.unlinkSync(req.file.path);
            res.status(400).json({ error: 'Unsupported image format' });
            return;
        }
        const fileName = `asset_${Date.now()}_${crypto.randomBytes(3).toString('hex')}${ext}`;
        const destPath = path.join(config.assetsDir, fileName);
        fs.renameSync(req.file.path, destPath);
        res.status(201).json({
            fileName,
            urlPath: `/uploads/assets/${fileName}`,
        });
    });
    router.post('/:id/set-default', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const deptId = req.department.id;
        await repo.setDefaultTemplate(deptId, Number(req.params.id));
        res.json({ templates: await repo.loadTemplates(deptId) });
    });
    router.post('/:id/rescan', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const deptId = req.department.id;
        const id = Number(req.params.id);
        const tpl = await repo.getTemplateById(id);
        if (!tpl || tpl.departmentId !== deptId) {
            res.status(404).json({ error: 'Template not found' });
            return;
        }
        const detectedVars = await scanCombinedVars(deptId, tpl);
        await repo.saveTemplate({
            id,
            departmentId: deptId,
            moduleKey: tpl.moduleKey,
            name: tpl.name,
            filePath: tpl.filePath,
            htmlBody: tpl.htmlBody,
            headerHtml: tpl.headerHtml,
            footerHtml: tpl.footerHtml,
            pageCss: tpl.pageCss,
            detectedVars,
            isDefault: tpl.isDefault,
        });
        res.json({ templates: await repo.loadTemplates(deptId) });
    });
    router.post('/:id/preview', requireAuth, resolveDepartment, async (req, res) => {
        const deptId = req.department.id;
        const id = Number(req.params.id);
        const tpl = await repo.getTemplateById(id);
        if (!tpl || tpl.departmentId !== deptId) {
            res.status(404).json({ error: 'Template not found' });
            return;
        }
        const vars = await repo.loadVariables(deptId, false);
        const settings = await repo.loadSettings();
        const today = new Date();
        const todayStr = `${today.getFullYear()}/${String(today.getMonth() + 1).padStart(2, '0')}/${String(today.getDate()).padStart(2, '0')}`;
        const sampleValues = {
            ...ENTITY_PREVIEW_VALUES,
            ...ORDER_PREVIEW_VALUES,
        };
        for (const v of vars) {
            if (v.fieldType === 'date' && v.defaultValue.trim().toUpperCase() === '@TODAY') {
                sampleValues[v.varKey] = todayStr;
            }
            else if (v.defaultValue.trim()) {
                sampleValues[v.varKey] = v.defaultValue;
            }
            else {
                sampleValues[v.varKey] = `[${v.label}]`;
            }
        }
        if (req.body?.values && typeof req.body.values === 'object') {
            Object.assign(sampleValues, req.body.values);
        }
        const html = buildPrintableContractHtml({
            headerHtml: tpl.headerHtml,
            bodyHtml: tpl.htmlBody,
            footerHtml: tpl.footerHtml,
            pageCss: tpl.pageCss,
            values: sampleValues,
            blankUnmatchedTags: settings.blank_unmatched_tags === '1',
            convertDigitsToKurdish: settings.kurdish_digits === '1',
            documentFont: settings.document_font || 'Calibri',
        });
        res.json({ html, values: sampleValues });
    });
    router.get('/:id/download-docx', requireAuth, resolveDepartment, async (req, res) => {
        const tpl = await repo.getTemplateById(Number(req.params.id));
        if (!tpl || tpl.departmentId !== req.department.id || !tpl.filePath || !fs.existsSync(tpl.filePath)) {
            res.status(404).json({ error: 'No .docx file attached to this template' });
            return;
        }
        res.download(tpl.filePath, `${sanitizeFileName(tpl.name)}.docx`);
    });
    router.delete('/:id', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const deptId = req.department.id;
        const deleted = await repo.deleteTemplate(deptId, Number(req.params.id));
        if (deleted?.filePath && fs.existsSync(deleted.filePath)) {
            try {
                fs.unlinkSync(deleted.filePath);
            }
            catch {
                // ignore
            }
        }
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: deptId,
            action: 'delete_template',
            entityType: 'template',
            entityId: Number(req.params.id),
        });
        res.json({ ok: true, templates: await repo.loadTemplates(deptId) });
    });
    return router;
}
//# sourceMappingURL=templates.js.map