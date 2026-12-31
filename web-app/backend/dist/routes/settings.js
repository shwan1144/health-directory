import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { config, sanitizeFileName } from '../config.js';
import { createWebBackupZip, migrateFromDesktopFile } from '../services/backupService.js';
const uploadTmp = multer({ dest: path.join(config.dataDir, 'tmp_uploads') });
export function createSettingsRouter(repo, requireAuth, requireAdmin) {
    const router = Router();
    router.get('/', requireAuth, async (_req, res) => {
        const settings = await repo.loadSettings();
        const customFonts = await repo.loadCustomFonts();
        // Never expose recovery code hashes to client
        const safeSettings = { ...settings };
        delete safeSettings.recovery_code_hash;
        delete safeSettings.recovery_code_salt;
        res.json({
            settings: safeSettings,
            customFonts,
            dbDialect: repo.getDbAdapter().dialect,
        });
    });
    router.put('/language', requireAuth, async (req, res) => {
        const lang = req.body?.language === 'en' ? 'en' : 'ckb';
        await repo.setSetting('language', lang);
        res.json({ language: lang });
    });
    router.put('/', requireAuth, requireAdmin, async (req, res) => {
        const entries = req.body?.settings;
        if (!entries || typeof entries !== 'object') {
            res.status(400).json({ error: 'settings object required' });
            return;
        }
        const forbidden = new Set(['recovery_code_hash', 'recovery_code_salt']);
        for (const [k, v] of Object.entries(entries)) {
            if (forbidden.has(k))
                continue;
            await repo.setSetting(k, String(v ?? ''));
        }
        const updated = await repo.loadSettings();
        delete updated.recovery_code_hash;
        delete updated.recovery_code_salt;
        res.json({ settings: updated });
    });
    router.post('/fonts', requireAuth, requireAdmin, uploadTmp.single('file'), async (req, res) => {
        if (!req.file) {
            res.status(400).json({ error: 'Font file (.ttf, .otf, .woff2) is required' });
            return;
        }
        const ext = path.extname(req.file.originalname).toLowerCase();
        if (!['.ttf', '.otf', '.woff', '.woff2'].includes(ext)) {
            fs.unlinkSync(req.file.path);
            res.status(400).json({ error: 'Only .ttf, .otf, .woff, .woff2 files are allowed' });
            return;
        }
        const rawName = String(req.body?.fontName ?? '').trim() ||
            path.basename(req.file.originalname, ext);
        const safeFile = `${Date.now()}_${sanitizeFileName(rawName)}${ext}`;
        const destPath = path.join(config.fontsDir, safeFile);
        fs.renameSync(req.file.path, destPath);
        const urlPath = `/uploads/fonts/${safeFile}`;
        await repo.saveCustomFont(rawName, safeFile, urlPath);
        const customFonts = await repo.loadCustomFonts();
        res.json({ customFonts });
    });
    router.delete('/fonts/:id', requireAuth, requireAdmin, async (req, res) => {
        const deleted = await repo.deleteCustomFont(Number(req.params.id));
        if (deleted) {
            const p = path.join(config.fontsDir, deleted.fileName);
            if (fs.existsSync(p)) {
                try {
                    fs.unlinkSync(p);
                }
                catch {
                    // ignore
                }
            }
        }
        res.json({ ok: true });
    });
    router.get('/backup', requireAuth, requireAdmin, async (req, res) => {
        const includeArchive = req.query.includeArchive === 'true' || req.query.includeArchive === '1';
        const zipBuffer = await createWebBackupZip(repo.getDbAdapter(), includeArchive);
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="contracts_web_backup_${stamp}.zip"`);
        res.send(zipBuffer);
    });
    router.post('/migrate-desktop', requireAuth, requireAdmin, uploadTmp.single('file'), async (req, res) => {
        if (!req.file) {
            res.status(400).json({ error: 'Upload a desktop contracts.db or backup .zip file' });
            return;
        }
        try {
            const summary = await migrateFromDesktopFile(repo.getDbAdapter(), req.file.path, req.file.originalname);
            res.json({ ok: true, summary });
        }
        catch (err) {
            if (err instanceof Error && err.message === 'DESKTOP_ALREADY_MIGRATED') {
                res.status(409).json({ error: 'desktop_already_migrated' });
                return;
            }
            throw err;
        }
        finally {
            if (fs.existsSync(req.file.path)) {
                try {
                    fs.unlinkSync(req.file.path);
                }
                catch {
                    // ignore
                }
            }
        }
    });
    return router;
}
//# sourceMappingURL=settings.js.map