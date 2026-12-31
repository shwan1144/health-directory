import { Router } from 'express';
export function createDepartmentsRouter(repo, requireAuth, requireSuperAdmin, resolveDepartment, requireDeptAdmin) {
    const router = Router();
    // Super Admin Directorate Overview (cross-department stats without entering each dept)
    router.get('/overview', requireAuth, requireSuperAdmin, async (_req, res) => {
        const db = repo.getDbAdapter();
        const departments = await repo.loadDepartments(false);
        const [empRow, userRow, docRow, labRow] = await Promise.all([
            db.get('SELECT COUNT(*) AS cnt FROM employees'),
            db.get('SELECT COUNT(*) AS cnt FROM users'),
            db.get('SELECT COUNT(*) AS cnt FROM contracts'),
            db.get('SELECT COUNT(*) AS cnt FROM module_entities'),
        ]);
        const deptStats = await Promise.all(departments.map(async (d) => {
            const [docs, tpls, members, labs] = await Promise.all([
                db.get('SELECT COUNT(*) AS cnt FROM contracts WHERE department_id = ?', [d.id]),
                db.get('SELECT COUNT(*) AS cnt FROM templates WHERE department_id = ?', [d.id]),
                db.get('SELECT COUNT(*) AS cnt FROM user_departments WHERE department_id = ?', [d.id]),
                db.get('SELECT COUNT(*) AS cnt FROM module_entities WHERE department_id = ?', [d.id]),
            ]);
            return {
                departmentId: d.id,
                documentsCount: Number(docs?.cnt ?? 0),
                templatesCount: Number(tpls?.cnt ?? 0),
                membersCount: Number(members?.cnt ?? 0),
                privateLabsCount: Number(labs?.cnt ?? 0),
            };
        }));
        res.json({
            totals: {
                departments: departments.length,
                employees: Number(empRow?.cnt ?? 0),
                users: Number(userRow?.cnt ?? 0),
                documents: Number(docRow?.cnt ?? 0),
                privateLabs: Number(labRow?.cnt ?? 0),
            },
            deptStats,
        });
    });
    // Lists departments the current user is allowed to access (all for Super Admin)
    router.get('/', requireAuth, async (req, res) => {
        if (req.user?.isSuperAdmin) {
            const departments = await repo.loadDepartments(false);
            res.json({ departments });
            return;
        }
        const allActive = await repo.loadDepartments(true);
        const allowedIds = new Set((req.user?.memberships ?? []).map((m) => m.departmentId));
        const departments = allActive.filter((d) => allowedIds.has(d.id));
        res.json({ departments });
    });
    // Dynamic Department Permissions CRUD (Super Admin can create unlimited custom permissions!)
    router.get('/permissions', requireAuth, async (_req, res) => {
        const permissions = await repo.loadPermissions(false);
        res.json({ permissions });
    });
    router.post('/permissions', requireAuth, requireSuperAdmin, async (req, res) => {
        const b = req.body ?? {};
        const permKey = String(b.permKey ?? '').trim();
        const labelCkb = String(b.labelCkb ?? '').trim();
        if (!permKey || !labelCkb) {
            res.status(400).json({ error: 'Permission key and Kurdish label are required' });
            return;
        }
        try {
            const id = await repo.savePermission({
                permKey,
                labelCkb,
                labelEn: String(b.labelEn ?? ''),
                description: String(b.description ?? ''),
                category: String(b.category ?? 'custom'),
                targetType: b.targetType,
                hasRenewal: b.hasRenewal !== undefined ? Boolean(b.hasRenewal) : undefined,
                allowDuplicateRenewal: b.allowDuplicateRenewal !== undefined ? Boolean(b.allowDuplicateRenewal) : undefined,
                linkToEmployee: b.linkToEmployee !== undefined ? Boolean(b.linkToEmployee) : undefined,
                renewalPeriodMonths: b.renewalPeriodMonths !== undefined ? Number(b.renewalPeriodMonths) : undefined,
                expiryWarningDays: b.expiryWarningDays !== undefined ? Number(b.expiryWarningDays) : undefined,
                entityLabelCkb: String(b.entityLabelCkb ?? ''),
                entityLabelEn: String(b.entityLabelEn ?? ''),
                isActive: b.isActive !== false,
                sortOrder: Number(b.sortOrder ?? 100),
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                action: 'create_permission',
                entityType: 'permission',
                entityId: id,
                details: { permKey, labelCkb },
            });
            res.status(201).json({ id, permissions: await repo.loadPermissions(false) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.put('/permissions/:id', requireAuth, requireSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const b = req.body ?? {};
        const permKey = String(b.permKey ?? '').trim();
        const labelCkb = String(b.labelCkb ?? '').trim();
        if (!id || !permKey || !labelCkb) {
            res.status(400).json({ error: 'Permission key and Kurdish label are required' });
            return;
        }
        try {
            await repo.savePermission({
                id,
                permKey,
                labelCkb,
                labelEn: String(b.labelEn ?? ''),
                description: String(b.description ?? ''),
                category: String(b.category ?? 'custom'),
                targetType: b.targetType,
                hasRenewal: b.hasRenewal !== undefined ? Boolean(b.hasRenewal) : undefined,
                allowDuplicateRenewal: b.allowDuplicateRenewal !== undefined ? Boolean(b.allowDuplicateRenewal) : undefined,
                linkToEmployee: b.linkToEmployee !== undefined ? Boolean(b.linkToEmployee) : undefined,
                renewalPeriodMonths: b.renewalPeriodMonths !== undefined ? Number(b.renewalPeriodMonths) : undefined,
                expiryWarningDays: b.expiryWarningDays !== undefined ? Number(b.expiryWarningDays) : undefined,
                entityLabelCkb: String(b.entityLabelCkb ?? ''),
                entityLabelEn: String(b.entityLabelEn ?? ''),
                isActive: b.isActive !== false,
                sortOrder: Number(b.sortOrder ?? 100),
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                action: 'update_permission',
                entityType: 'permission',
                entityId: id,
                details: { permKey, labelCkb },
            });
            res.json({ id, permissions: await repo.loadPermissions(false) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.delete('/permissions/:id', requireAuth, requireSuperAdmin, async (req, res) => {
        try {
            await repo.deletePermission(Number(req.params.id));
            res.json({ ok: true, permissions: await repo.loadPermissions(false) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    // Super Admin creates a new dynamic department (e.g. Lab Dept, HR Dept)
    router.post('/', requireAuth, requireSuperAdmin, async (req, res) => {
        const b = req.body ?? {};
        const code = String(b.code ?? '').trim();
        const nameCkb = String(b.nameCkb ?? '').trim();
        if (!code || !nameCkb) {
            res.status(400).json({ error: 'Department code and Kurdish name are required' });
            return;
        }
        try {
            const id = await repo.saveDepartment({
                code,
                nameCkb,
                nameEn: String(b.nameEn ?? ''),
                description: String(b.description ?? ''),
                permissions: Array.isArray(b.permissions) ? b.permissions.map(String) : undefined,
                canManageEmployees: Boolean(b.canManageEmployees),
                hasPrivateLicenses: Boolean(b.hasPrivateLicenses),
                isActive: b.isActive !== false,
                seedStarterVars: b.seedStarterVars !== false,
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                departmentId: id,
                action: 'create_department',
                entityType: 'department',
                entityId: id,
                details: { code, nameCkb, permissions: b.permissions },
            });
            res.status(201).json({ id, departments: await repo.loadDepartments(false) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.put('/:id', requireAuth, requireSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const b = req.body ?? {};
        const code = String(b.code ?? '').trim();
        const nameCkb = String(b.nameCkb ?? '').trim();
        if (!id || !code || !nameCkb) {
            res.status(400).json({ error: 'Department code and Kurdish name are required' });
            return;
        }
        try {
            await repo.saveDepartment({
                id,
                code,
                nameCkb,
                nameEn: String(b.nameEn ?? ''),
                description: String(b.description ?? ''),
                permissions: Array.isArray(b.permissions) ? b.permissions.map(String) : undefined,
                canManageEmployees: Boolean(b.canManageEmployees),
                hasPrivateLicenses: Boolean(b.hasPrivateLicenses),
                isActive: b.isActive !== false,
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                departmentId: id,
                action: 'update_department',
                entityType: 'department',
                entityId: id,
                details: { code, nameCkb, permissions: b.permissions },
            });
            res.json({ id, departments: await repo.loadDepartments(false) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.delete('/:id', requireAuth, requireSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const all = await repo.loadDepartments(false);
        if (all.length <= 1) {
            res.status(400).json({ error: 'Cannot delete the last remaining department' });
            return;
        }
        await repo.deleteDepartment(id);
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            action: 'delete_department',
            entityType: 'department',
            entityId: id,
        });
        res.json({ ok: true, departments: await repo.loadDepartments(false) });
    });
    // Audit logs (Super Admin sees all or filtered by department; Dept Admin sees own department)
    router.get('/audit-logs', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const scopeAll = req.user?.isSuperAdmin && req.query.all === '1';
        const logs = await repo.loadAuditLogs({
            departmentId: scopeAll ? undefined : req.department.id,
            limit: Number(req.query.limit) || 100,
        });
        res.json({ logs });
    });
    return router;
}
//# sourceMappingURL=departments.js.map