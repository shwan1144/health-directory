import { Router } from 'express';
import { config } from '../config.js';
import { AUTH_COOKIE_NAME } from '../middleware/auth.js';
import { generateRecoveryCode, generateSalt, hashPassword, normalizeRecoveryCode, signToken, verifyPassword, verifyToken, } from '../services/authService.js';
export function createAuthRouter(repo, requireAuth) {
    const router = Router();
    const setSessionCookie = (res, token) => {
        res.cookie(AUTH_COOKIE_NAME, token, {
            httpOnly: true,
            sameSite: 'lax',
            secure: config.cookieSecure,
            maxAge: 7 * 24 * 60 * 60 * 1000,
        });
    };
    router.get('/status', async (req, res) => {
        const userCount = await repo.countUsers();
        const settings = await repo.loadSettings();
        const customFonts = await repo.loadCustomFonts();
        let user = null;
        const token = req.cookies?.[AUTH_COOKIE_NAME];
        if (token) {
            const payload = verifyToken(token);
            if (payload) {
                const found = await repo.findUserById(payload.userId);
                if (found && found.isActive) {
                    user = found;
                }
            }
        }
        res.json({
            needsFirstSetup: userCount === 0,
            user,
            settings: {
                language: settings.language ?? 'ckb',
                document_font: settings.document_font ?? 'Calibri',
                organization_name_ckb: settings.organization_name_ckb ?? 'بەڕێوەبەرایەتی گشتی تەندروستی گەرمیان',
                organization_name_en: settings.organization_name_en ?? 'Garmian Health Directorate',
            },
            customFonts,
        });
    });
    router.post('/setup-admin', async (req, res) => {
        const userCount = await repo.countUsers();
        if (userCount > 0) {
            res.status(400).json({ error: 'Admin account already configured' });
            return;
        }
        const { username, fullName, password } = req.body ?? {};
        const uname = String(username ?? '').trim();
        const pwd = String(password ?? '');
        if (!uname || pwd.length < 4) {
            res.status(400).json({ error: 'Username and password (min 4 chars) are required' });
            return;
        }
        const salt = generateSalt();
        const hash = hashPassword(pwd, salt);
        const id = await repo.createUser({
            username: uname,
            fullName: String(fullName ?? '').trim() || uname,
            passwordHash: hash,
            salt,
            role: 'admin',
            isSuperAdmin: true,
            isActive: true,
        });
        const recoveryCode = generateRecoveryCode();
        const recSalt = generateSalt();
        const recHash = hashPassword(normalizeRecoveryCode(recoveryCode), recSalt);
        await repo.setSetting('recovery_code_salt', recSalt);
        await repo.setSetting('recovery_code_hash', recHash);
        const user = await repo.findUserById(id);
        const token = signToken({
            userId: id,
            username: uname,
            role: 'admin',
            isSuperAdmin: true,
        });
        setSessionCookie(res, token);
        res.json({ user, recoveryCode });
    });
    router.post('/login', async (req, res) => {
        const { username, password } = req.body ?? {};
        const uname = String(username ?? '').trim();
        const pwd = String(password ?? '');
        const row = await repo.findUserRowByUsername(uname);
        if (!row) {
            res.status(401).json({ error: 'invalid_credentials' });
            return;
        }
        if (Number(row.is_active ?? 1) !== 1) {
            res.status(403).json({ error: 'account_disabled' });
            return;
        }
        const ok = verifyPassword(pwd, String(row.salt ?? ''), String(row.password_hash ?? ''));
        if (!ok) {
            res.status(401).json({ error: 'invalid_credentials' });
            return;
        }
        if (!String(row.password_hash ?? '').startsWith('scrypt$')) {
            const newSalt = generateSalt();
            const newHash = hashPassword(pwd, newSalt);
            await repo.updateUserPassword(Number(row.id), newHash, newSalt);
        }
        const role = String(row.role) === 'admin' ? 'admin' : 'staff';
        const isSuperAdmin = Number(row.is_super_admin ?? 0) === 1;
        const token = signToken({
            userId: Number(row.id),
            username: String(row.username),
            role,
            isSuperAdmin,
        });
        setSessionCookie(res, token);
        const user = await repo.findUserById(Number(row.id));
        res.json({ user });
    });
    router.post('/logout', (_req, res) => {
        res.clearCookie(AUTH_COOKIE_NAME);
        res.json({ ok: true });
    });
    router.post('/change-password', requireAuth, async (req, res) => {
        const { currentPassword, newPassword } = req.body ?? {};
        if (!req.user) {
            res.status(401).json({ error: 'Unauthorized' });
            return;
        }
        const nextPwd = String(newPassword ?? '');
        if (nextPwd.length < 4) {
            res.status(400).json({ error: 'password_too_short' });
            return;
        }
        const row = await repo.findUserRowByUsername(req.user.username);
        if (!row) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        const ok = verifyPassword(String(currentPassword ?? ''), String(row.salt ?? ''), String(row.password_hash ?? ''));
        if (!ok) {
            res.status(400).json({ error: 'invalid_credentials' });
            return;
        }
        const salt = generateSalt();
        const hash = hashPassword(nextPwd, salt);
        await repo.updateUserPassword(req.user.id, hash, salt);
        res.json({ ok: true });
    });
    router.post('/reset-with-recovery', async (req, res) => {
        const { recoveryCode, username, newPassword } = req.body ?? {};
        const nextPwd = String(newPassword ?? '');
        if (nextPwd.length < 4) {
            res.status(400).json({ error: 'password_too_short' });
            return;
        }
        const settings = await repo.loadSettings();
        const recSalt = settings.recovery_code_salt ?? '';
        const recHash = settings.recovery_code_hash ?? '';
        if (!recSalt || !recHash) {
            res.status(400).json({ error: 'invalid_recovery_code' });
            return;
        }
        const normalized = normalizeRecoveryCode(String(recoveryCode ?? ''));
        if (!verifyPassword(normalized, recSalt, recHash)) {
            res.status(400).json({ error: 'invalid_recovery_code' });
            return;
        }
        const target = await repo.findUserRowByUsername(String(username ?? '').trim());
        if (!target || (String(target.role) !== 'admin' && Number(target.is_super_admin ?? 0) !== 1)) {
            res.status(404).json({ error: 'Admin user not found' });
            return;
        }
        const salt = generateSalt();
        const hash = hashPassword(nextPwd, salt);
        await repo.updateUserPassword(Number(target.id), hash, salt);
        res.json({ ok: true });
    });
    return router;
}
//# sourceMappingURL=auth.js.map