import { Router } from 'express';
export function createEmployeesRouter(repo, requireAuth, resolveDepartment, requireEmployeeManage) {
    const router = Router();
    // All authenticated departments can READ the shared Master Employee Directory
    router.get('/', requireAuth, resolveDepartment, async (req, res) => {
        const employees = await repo.loadEmployees();
        res.json({
            employees,
            canManageEmployees: Boolean(req.canManageEmployees || req.user?.isSuperAdmin),
        });
    });
    // Only Super Admin OR departments with can_manage_employees = 1 can CREATE/EDIT/DELETE shared employees
    router.post('/', requireAuth, resolveDepartment, requireEmployeeManage, async (req, res) => {
        const b = req.body ?? {};
        const id = await repo.saveEmployee({
            employeeCode: String(b.employeeCode ?? ''),
            isActive: b.isActive !== false,
            notes: String(b.notes ?? ''),
            values: b.values && typeof b.values === 'object' ? b.values : {},
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: req.department?.id,
            action: 'create_employee',
            entityType: 'employee',
            entityId: id,
            details: { employeeCode: b.employeeCode },
        });
        res.status(201).json({ id, employees: await repo.loadEmployees() });
    });
    router.put('/:id', requireAuth, resolveDepartment, requireEmployeeManage, async (req, res) => {
        const id = Number(req.params.id);
        const b = req.body ?? {};
        await repo.saveEmployee({
            id,
            employeeCode: String(b.employeeCode ?? ''),
            isActive: b.isActive !== false,
            notes: String(b.notes ?? ''),
            values: b.values && typeof b.values === 'object' ? b.values : {},
        });
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: req.department?.id,
            action: 'update_employee',
            entityType: 'employee',
            entityId: id,
        });
        res.json({ id, employees: await repo.loadEmployees() });
    });
    router.delete('/:id', requireAuth, resolveDepartment, requireEmployeeManage, async (req, res) => {
        const id = Number(req.params.id);
        await repo.deleteEmployee(id);
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            departmentId: req.department?.id,
            action: 'delete_employee',
            entityType: 'employee',
            entityId: id,
        });
        res.json({ ok: true, employees: await repo.loadEmployees() });
    });
    return router;
}
//# sourceMappingURL=employees.js.map