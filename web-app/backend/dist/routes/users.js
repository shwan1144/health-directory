import { Router } from 'express';
import { generateSalt, hashPassword } from '../services/authService.js';
export function createUsersRouter(repo, requireAuth, requireSuperAdmin) {
    const router = Router();
    const parseMemberships = (raw) => {
        if (!Array.isArray(raw))
            return [];
        const out = [];
        for (const item of raw) {
            if (!item || typeof item !== 'object')
                continue;
            const rec = item;
            const departmentId = Number(rec.departmentId);
            if (Number.isNaN(departmentId) || departmentId <= 0)
                continue;
            out.push({
                departmentId,
                deptRole: rec.deptRole === 'dept_admin' ? 'dept_admin' : 'staff',
            });
        }
        return out;
    };
    router.get('/', requireAuth, requireSuperAdmin, async (_req, res) => {
        res.json({ users: await repo.loadUsers() });
    });
    // Super Admin adds Head of Department (dept_admin), Staff (staff), or another Super Admin with password
    router.post('/', requireAuth, requireSuperAdmin, async (req, res) => {
        const b = req.body ?? {};
        const username = String(b.username ?? '').trim();
        const fullName = String(b.fullName ?? '').trim();
        const password = String(b.password ?? '');
        const isSuperAdmin = Boolean(b.isSuperAdmin);
        const memberships = parseMemberships(b.memberships);
        if (!username || password.length < 4) {
            res.status(400).json({ error: 'Username and password (min 4 chars) are required' });
            return;
        }
        if (!isSuperAdmin && memberships.length === 0) {
            res.status(400).json({ error: 'Assign at least one department to Head/Staff user' });
            return;
        }
        const hasDeptAdmin = memberships.some((m) => m.deptRole === 'dept_admin');
        const role = isSuperAdmin || hasDeptAdmin ? 'admin' : 'staff';
        try {
            const salt = generateSalt();
            const passwordHash = hashPassword(password, salt);
            const id = await repo.createUser({
                username,
                fullName: fullName || username,
                passwordHash,
                salt,
                role,
                isSuperAdmin,
                isActive: b.isActive !== false,
                memberships: isSuperAdmin ? [] : memberships,
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                action: 'create_user',
                entityType: 'user',
                entityId: id,
                details: { username, isSuperAdmin, memberships },
            });
            res.status(201).json({ id, users: await repo.loadUsers() });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.put('/:id', requireAuth, requireSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const b = req.body ?? {};
        const isSuperAdmin = Boolean(b.isSuperAdmin);
        const isActive = b.isActive !== false;
        const memberships = parseMemberships(b.memberships);
        const users = await repo.loadUsers();
        const remainingSupers = users.filter((u) => u.isSuperAdmin && u.isActive && u.id !== id);
        if (remainingSupers.length === 0 && (!isSuperAdmin || !isActive)) {
            res.status(400).json({ error: 'cannot_delete_last_admin' });
            return;
        }
        const hasDeptAdmin = memberships.some((m) => m.deptRole === 'dept_admin');
        const role = isSuperAdmin || hasDeptAdmin ? 'admin' : 'staff';
        await repo.updateUser({
            id,
            username: String(b.username ?? '').trim(),
            fullName: String(b.fullName ?? '').trim(),
            role,
            isSuperAdmin,
            isActive,
            memberships: isSuperAdmin ? [] : memberships,
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            action: 'update_user',
            entityType: 'user',
            entityId: id,
            details: { username: b.username, isSuperAdmin, memberships, isActive },
        });
        res.json({ users: await repo.loadUsers() });
    });
    router.post('/:id/reset-password', requireAuth, requireSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const newPassword = String(req.body?.newPassword ?? '');
        if (newPassword.length < 4) {
            res.status(400).json({ error: 'password_too_short' });
            return;
        }
        const salt = generateSalt();
        const hash = hashPassword(newPassword, salt);
        await repo.updateUserPassword(id, hash, salt);
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            action: 'reset_user_password',
            entityType: 'user',
            entityId: id,
        });
        res.json({ ok: true });
    });
    router.delete('/:id', requireAuth, requireSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        if (req.user?.id === id) {
            res.status(400).json({ error: 'cannot_delete_self' });
            return;
        }
        const users = await repo.loadUsers();
        const remainingSupers = users.filter((u) => u.isSuperAdmin && u.isActive && u.id !== id);
        if (remainingSupers.length === 0) {
            res.status(400).json({ error: 'cannot_delete_last_admin' });
            return;
        }
        await repo.deleteUser(id);
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            action: 'delete_user',
            entityType: 'user',
            entityId: id,
        });
        res.json({ users: await repo.loadUsers() });
    });
    return router;
}
//# sourceMappingURL=users.js.map