import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { CorrespondenceError, CorrespondenceRepository, } from '../db/correspondenceRepository.js';
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const MAX_SIGNATURE_CHARS = 800_000;
export function createCorrespondenceRouter(repo, requireAuth, resolveDepartment) {
    const router = Router();
    const corr = new CorrespondenceRepository(repo.getDbAdapter());
    const upload = multer({
        dest: path.join(config.dataDir, 'tmp_uploads'),
        limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 10 },
    });
    const actorOf = (req) => ({
        userId: req.user.id,
        userName: req.user.fullName || req.user.username,
        departmentId: req.department.id,
        departmentName: req.department.nameCkb,
        departmentCode: req.department.code,
        isHead: req.deptRole === 'super_admin' || req.deptRole === 'dept_admin',
    });
    const fail = (res, err) => {
        if (err instanceof CorrespondenceError) {
            res.status(err.httpStatus).json({ error: err.code });
            return;
        }
        console.error('[correspondence]', err);
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    };
    const canView = async (req, letterId) => Boolean(req.user?.isSuperAdmin) || (await corr.isInvolved(letterId, req.department.id));
    const parsePriority = (v) => (v === 'urgent' ? 'urgent' : 'normal');
    const parseIds = (v) => Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
    const fixName = (name) => {
        // multer decodes multipart filenames as latin1; restore UTF-8 (Kurdish/Arabic names)
        try {
            const decoded = Buffer.from(name, 'latin1').toString('utf8');
            return decoded.includes('\uFFFD') ? name : decoded;
        }
        catch {
            return name;
        }
    };
    const storeUploadedFiles = async (req, letterId, files) => {
        const actor = actorOf(req);
        for (const f of files) {
            const ext = path.extname(fixName(f.originalname)).slice(0, 12).replace(/[^.\w]/g, '');
            const storedName = `${letterId}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
            fs.renameSync(f.path, path.join(config.correspondenceDir, storedName));
            await corr.addAttachment(letterId, actor, {
                fileName: fixName(f.originalname),
                storedName,
                mimeType: f.mimetype || 'application/octet-stream',
                sizeBytes: f.size,
            });
        }
    };
    const cleanupTmp = (files) => {
        for (const f of files ?? []) {
            try {
                if (fs.existsSync(f.path))
                    fs.unlinkSync(f.path);
            }
            catch {
                // ignore
            }
        }
    };
    // ------------------------------------------------------------ lookups
    router.get('/departments', requireAuth, async (_req, res) => {
        res.json({ departments: await corr.listRoutableDepartments() });
    });
    router.get('/counts', requireAuth, resolveDepartment, async (req, res) => {
        res.json(await corr.counts(req.department.id));
    });
    // ------------------------------------------------------------ signature
    router.get('/signature/me', requireAuth, async (req, res) => {
        res.json({ signatureData: await corr.getSignature(req.user.id) });
    });
    router.put('/signature/me', requireAuth, async (req, res) => {
        const data = String(req.body?.signatureData ?? '');
        if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) {
            res.status(400).json({ error: 'invalid_signature_image' });
            return;
        }
        if (data.length > MAX_SIGNATURE_CHARS) {
            res.status(400).json({ error: 'signature_too_large' });
            return;
        }
        await corr.saveSignature(req.user.id, data);
        await repo.logAudit({
            userId: req.user.id,
            username: req.user.username,
            action: 'update_signature',
            entityType: 'user_signature',
            entityId: req.user.id,
        });
        res.json({ ok: true, signatureData: data });
    });
    router.delete('/signature/me', requireAuth, async (req, res) => {
        await corr.deleteSignature(req.user.id);
        res.json({ ok: true });
    });
    // ------------------------------------------------------------ attachments download
    router.get('/attachments/:attId/download', requireAuth, resolveDepartment, async (req, res) => {
        const att = await corr.getAttachment(Number(req.params.attId));
        if (!att || !(await canView(req, att.correspondenceId))) {
            res.status(404).json({ error: 'not_found' });
            return;
        }
        const filePath = path.join(config.correspondenceDir, path.basename(att.storedName));
        if (!fs.existsSync(filePath)) {
            res.status(404).json({ error: 'file_missing' });
            return;
        }
        const inline = req.query.inline === '1';
        res.setHeader('Content-Type', att.mimeType);
        res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(att.fileName)}`);
        fs.createReadStream(filePath).pipe(res);
    });
    router.delete('/attachments/:attId', requireAuth, resolveDepartment, async (req, res) => {
        const att = await corr.getAttachment(Number(req.params.attId));
        if (!att) {
            res.status(404).json({ error: 'not_found' });
            return;
        }
        const letter = await corr.getLetterStatus(att.correspondenceId);
        if (!letter || letter.status !== 'draft' || letter.fromDepartmentId !== req.department.id) {
            res.status(403).json({ error: 'only_drafts_editable' });
            return;
        }
        await corr.deleteAttachment(att.id);
        try {
            fs.unlinkSync(path.join(config.correspondenceDir, path.basename(att.storedName)));
        }
        catch {
            // ignore
        }
        res.json({ ok: true });
    });
    // ------------------------------------------------------------ letters
    router.get('/', requireAuth, resolveDepartment, async (req, res) => {
        const raw = String(req.query.box ?? 'inbox');
        const box = ['inbox', 'sent', 'closed', 'drafts', 'all'].includes(raw)
            ? raw
            : 'inbox';
        res.json({ letters: await corr.list(req.department.id, box) });
    });
    router.get('/:id', requireAuth, resolveDepartment, async (req, res) => {
        const id = Number(req.params.id);
        if (!(await canView(req, id))) {
            res.status(404).json({ error: 'not_found' });
            return;
        }
        await corr.markRead(id, req.department.id);
        const letter = await corr.getDetail(id, req.department.id);
        if (!letter) {
            res.status(404).json({ error: 'not_found' });
            return;
        }
        res.json({ letter });
    });
    /**
     * Create a letter (multipart or JSON).
     * Fields: subject, body, priority, send ('1' to send immediately), targetDepartmentIds (JSON array), sign ('1'), note
     */
    router.post('/', requireAuth, resolveDepartment, upload.array('files', 10), async (req, res) => {
        const files = req.files ?? [];
        try {
            const b = req.body ?? {};
            const subject = String(b.subject ?? '').trim();
            if (!subject)
                throw new CorrespondenceError('subject_required');
            const actor = actorOf(req);
            const contractId = b.contractId ? Number(b.contractId) : null;
            const id = await corr.createDraft(actor, {
                subject,
                body: String(b.body ?? ''),
                priority: parsePriority(b.priority),
                contractId: Number.isFinite(contractId) ? contractId : null,
                renderedHtml: typeof b.renderedHtml === 'string' ? b.renderedHtml : '',
            });
            await storeUploadedFiles(req, id, files);
            const sendNow = b.send === true || b.send === '1' || b.send === 'true';
            if (sendNow) {
                let targets = [];
                try {
                    targets = parseIds(typeof b.targetDepartmentIds === 'string'
                        ? JSON.parse(b.targetDepartmentIds)
                        : b.targetDepartmentIds);
                }
                catch {
                    targets = [];
                }
                try {
                    await corr.performAction(id, actor, {
                        action: 'send',
                        note: String(b.note ?? ''),
                        targetDepartmentIds: targets,
                        sign: b.sign === true || b.sign === '1' || b.sign === 'true',
                    });
                }
                catch (err) {
                    // Keep it as a draft so nothing is lost, but report the error
                    if (err instanceof CorrespondenceError) {
                        res.status(err.httpStatus).json({ error: err.code, draftId: id });
                        return;
                    }
                    throw err;
                }
                await repo.logAudit({
                    userId: actor.userId,
                    username: req.user.username,
                    departmentId: actor.departmentId,
                    action: 'send_letter',
                    entityType: 'correspondence',
                    entityId: id,
                    details: { subject, targets },
                });
            }
            res.status(201).json({ id, letter: await corr.getDetail(id, actor.departmentId) });
        }
        catch (err) {
            fail(res, err);
        }
        finally {
            cleanupTmp(files);
        }
    });
    router.put('/:id', requireAuth, resolveDepartment, async (req, res) => {
        try {
            const id = Number(req.params.id);
            const b = req.body ?? {};
            const subject = String(b.subject ?? '').trim();
            if (!subject)
                throw new CorrespondenceError('subject_required');
            await corr.updateDraft(id, actorOf(req), {
                subject,
                body: String(b.body ?? ''),
                priority: parsePriority(b.priority),
            });
            res.json({ letter: await corr.getDetail(id, req.department.id) });
        }
        catch (err) {
            fail(res, err);
        }
    });
    router.delete('/:id', requireAuth, resolveDepartment, async (req, res) => {
        try {
            const stored = await corr.deleteDraft(Number(req.params.id), actorOf(req));
            for (const s of stored) {
                try {
                    fs.unlinkSync(path.join(config.correspondenceDir, path.basename(s)));
                }
                catch {
                    // ignore
                }
            }
            res.json({ ok: true });
        }
        catch (err) {
            fail(res, err);
        }
    });
    router.post('/:id/attachments', requireAuth, resolveDepartment, upload.array('files', 10), async (req, res) => {
        const files = req.files ?? [];
        try {
            const id = Number(req.params.id);
            if (!(await canView(req, id)))
                throw new CorrespondenceError('not_found', 404);
            const letter = await corr.getLetterStatus(id);
            if (!letter || letter.status === 'completed' || letter.status === 'rejected') {
                throw new CorrespondenceError('letter_closed');
            }
            await storeUploadedFiles(req, id, files);
            res.json({ letter: await corr.getDetail(id, req.department.id) });
        }
        catch (err) {
            fail(res, err);
        }
        finally {
            cleanupTmp(files);
        }
    });
    /**
     * Workflow step.
     * Body: { action: 'send'|'forward'|'approve'|'return'|'complete'|'reject'|'comment',
     *         note?: string, targetDepartmentIds?: number[], sign?: boolean }
     */
    router.post('/:id/actions', requireAuth, resolveDepartment, async (req, res) => {
        try {
            const id = Number(req.params.id);
            const b = req.body ?? {};
            const action = String(b.action ?? '');
            const allowed = [
                'send',
                'forward',
                'approve',
                'return',
                'complete',
                'reject',
                'comment',
            ];
            if (!allowed.includes(action))
                throw new CorrespondenceError('unknown_action');
            if (action !== 'send' && !(await canView(req, id))) {
                throw new CorrespondenceError('not_found', 404);
            }
            const actor = actorOf(req);
            const delivered = await corr.performAction(id, actor, {
                action,
                note: String(b.note ?? ''),
                targetDepartmentIds: parseIds(b.targetDepartmentIds),
                sign: Boolean(b.sign),
            });
            if (action !== 'comment') {
                await repo.logAudit({
                    userId: actor.userId,
                    username: req.user.username,
                    departmentId: actor.departmentId,
                    action: `letter_${action}`,
                    entityType: 'correspondence',
                    entityId: id,
                    details: { delivered },
                });
            }
            res.json({ delivered, letter: await corr.getDetail(id, actor.departmentId) });
        }
        catch (err) {
            fail(res, err);
        }
    });
    return router;
}
//# sourceMappingURL=correspondence.js.map