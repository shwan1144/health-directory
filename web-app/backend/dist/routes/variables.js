import { Router } from 'express';
const VALID_SCOPES = new Set(['employee', 'entity', 'contract', 'global']);
const VALID_TYPES = new Set([
    'text',
    'date',
    'number',
    'multiline',
    'dropdown',
    'autoSequence',
]);
export function createVariablesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin, requireSuperAdmin) {
    const router = Router();
    const ensureSuperAdmin = requireSuperAdmin ??
        ((req, res, next) => {
            if (!req.user?.isSuperAdmin) {
                res.status(403).json({ error: 'Super Administrator permission required' });
                return;
            }
            next();
        });
    // Shared system-wide Global Variables (for ALL departments — read by all, add/edit/reorder/delete by Admin only)
    router.get('/global', requireAuth, async (_req, res) => {
        const variables = await repo.loadGlobalVariables(true);
        res.json({ variables });
    });
    router.post('/global', requireAuth, ensureSuperAdmin, async (req, res) => {
        const b = req.body ?? {};
        const varKey = String(b.varKey ?? '').trim();
        const label = String(b.label ?? '').trim();
        const fieldType = String(b.fieldType ?? 'text');
        if (!varKey || !label || !VALID_TYPES.has(fieldType)) {
            res.status(400).json({ error: 'Invalid variable definition' });
            return;
        }
        try {
            const id = await repo.saveVariable({
                departmentId: null,
                moduleKey: '',
                varKey,
                label,
                scope: 'global',
                fieldType,
                options: Array.isArray(b.options) ? b.options.map(String) : [],
                defaultValue: String(b.defaultValue ?? ''),
                isRequired: Boolean(b.isRequired),
                sortOrder: Number(b.sortOrder ?? 100),
                isActive: b.isActive !== false,
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                action: 'create_global_variable',
                entityType: 'variable',
                entityId: id,
                details: { varKey, label },
            });
            res.status(201).json({ id, variables: await repo.loadGlobalVariables(true) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.post('/global/swap', requireAuth, ensureSuperAdmin, async (req, res) => {
        const idA = Number(req.body?.idA);
        const idB = Number(req.body?.idB);
        if (!idA || !idB) {
            res.status(400).json({ error: 'idA and idB are required' });
            return;
        }
        const [varA, varB] = await Promise.all([
            repo.getVariableById(idA),
            repo.getVariableById(idB),
        ]);
        if (!varA || !varB) {
            res.status(404).json({ error: 'Variable not found' });
            return;
        }
        if (varA.scope !== 'global' || varB.scope !== 'global') {
            res.status(400).json({ error: 'Both variables must be global scope' });
            return;
        }
        await repo.swapVariableOrder(idA, idB);
        res.json({ variables: await repo.loadGlobalVariables(true) });
    });
    router.put('/global/:id', requireAuth, ensureSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const existing = await repo.getVariableById(id);
        if (!existing || existing.scope !== 'global') {
            res.status(404).json({ error: 'Global variable not found' });
            return;
        }
        const b = req.body ?? {};
        const varKey = String(b.varKey ?? '').trim();
        const label = String(b.label ?? '').trim();
        const fieldType = String(b.fieldType ?? existing.fieldType);
        if (!id || !varKey || !label || !VALID_TYPES.has(fieldType)) {
            res.status(400).json({ error: 'Invalid variable definition' });
            return;
        }
        try {
            await repo.saveVariable({
                id,
                departmentId: null,
                moduleKey: '',
                varKey,
                label,
                scope: 'global',
                fieldType,
                options: Array.isArray(b.options) ? b.options.map(String) : [],
                defaultValue: String(b.defaultValue ?? ''),
                isRequired: Boolean(b.isRequired),
                sortOrder: Number(b.sortOrder ?? existing.sortOrder ?? 0),
                isActive: b.isActive !== false,
            });
            await repo.logAudit({
                userId: req.user?.id,
                username: req.user?.username,
                action: 'update_global_variable',
                entityType: 'variable',
                entityId: id,
                details: { varKey, label },
            });
            res.json({ id, variables: await repo.loadGlobalVariables(true) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.delete('/global/:id', requireAuth, ensureSuperAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const existing = await repo.getVariableById(id);
        if (!existing || existing.scope !== 'global') {
            res.status(404).json({ error: 'Global variable not found' });
            return;
        }
        await repo.deleteVariable(id);
        await repo.logAudit({
            userId: req.user?.id,
            username: req.user?.username,
            action: 'delete_global_variable',
            entityType: 'variable',
            entityId: id,
            details: { varKey: existing.varKey },
        });
        res.json({ ok: true, variables: await repo.loadGlobalVariables(true) });
    });
    router.get('/', requireAuth, resolveDepartment, async (req, res) => {
        const variables = await repo.loadVariables(req.department.id, true);
        res.json({ variables });
    });
    router.post('/', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const b = req.body ?? {};
        const varKey = String(b.varKey ?? '').trim();
        const label = String(b.label ?? '').trim();
        const scope = String(b.scope ?? 'contract');
        const fieldType = String(b.fieldType ?? 'text');
        const moduleKey = scope === 'employee' || scope === 'global' ? '' : String(b.moduleKey ?? '').trim();
        if (!varKey || !label || !VALID_SCOPES.has(scope) || !VALID_TYPES.has(fieldType)) {
            res.status(400).json({ error: 'Invalid variable definition' });
            return;
        }
        if (scope === 'entity' && !moduleKey) {
            res.status(400).json({ error: 'Entity-scoped variables must belong to a module' });
            return;
        }
        // Shared Employee variable schema can be managed by Super Admin OR Head of an employee-managing department (e.g., Contracts/HR Head)
        if (scope === 'employee' && !req.user?.isSuperAdmin && !req.canManageEmployees) {
            res.status(403).json({
                error: 'Only Super Admin or an authorized department head can create shared Employee variables',
            });
            return;
        }
        // Global variables can only be created by Super Admin
        if (scope === 'global' && !req.user?.isSuperAdmin) {
            res.status(403).json({
                error: 'Only Super Admin can create global variables',
            });
            return;
        }
        try {
            const deptId = req.department.id;
            const id = await repo.saveVariable({
                departmentId: scope === 'employee' || scope === 'global' ? null : deptId,
                moduleKey,
                varKey,
                label,
                scope,
                fieldType,
                options: Array.isArray(b.options) ? b.options.map(String) : [],
                defaultValue: String(b.defaultValue ?? ''),
                isRequired: Boolean(b.isRequired),
                sortOrder: Number(b.sortOrder ?? 100),
                isActive: b.isActive !== false,
            });
            res.status(201).json({ id, variables: await repo.loadVariables(deptId, true) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.put('/:id', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const existing = await repo.getVariableById(id);
        if (!existing) {
            res.status(404).json({ error: 'Variable not found' });
            return;
        }
        const b = req.body ?? {};
        const varKey = String(b.varKey ?? '').trim();
        const label = String(b.label ?? '').trim();
        const scope = String(b.scope ?? existing.scope);
        const fieldType = String(b.fieldType ?? existing.fieldType);
        const moduleKey = scope === 'employee' || scope === 'global'
            ? ''
            : b.moduleKey !== undefined
                ? String(b.moduleKey ?? '').trim()
                : existing.moduleKey;
        if (!id || !varKey || !label || !VALID_SCOPES.has(scope) || !VALID_TYPES.has(fieldType)) {
            res.status(400).json({ error: 'Invalid variable definition' });
            return;
        }
        if (scope === 'entity' && !moduleKey) {
            res.status(400).json({ error: 'Entity-scoped variables must belong to a module' });
            return;
        }
        if ((existing.scope === 'employee' || scope === 'employee') &&
            !req.user?.isSuperAdmin &&
            !req.canManageEmployees) {
            res.status(403).json({
                error: 'Only Super Admin or an authorized department head can edit shared Employee variables',
            });
            return;
        }
        if ((existing.scope === 'global' || scope === 'global') && !req.user?.isSuperAdmin) {
            res.status(403).json({
                error: 'Only Super Admin can edit global variables',
            });
            return;
        }
        const deptId = req.department.id;
        if (existing.departmentId != null && existing.departmentId !== deptId && !req.user?.isSuperAdmin) {
            res.status(403).json({ error: 'Variable belongs to another department' });
            return;
        }
        try {
            await repo.saveVariable({
                id,
                departmentId: scope === 'employee' || scope === 'global' ? null : deptId,
                moduleKey,
                varKey,
                label,
                scope,
                fieldType,
                options: Array.isArray(b.options) ? b.options.map(String) : [],
                defaultValue: String(b.defaultValue ?? ''),
                isRequired: Boolean(b.isRequired),
                sortOrder: Number(b.sortOrder ?? 0),
                isActive: b.isActive !== false,
            });
            res.json({ id, variables: await repo.loadVariables(deptId, true) });
        }
        catch (err) {
            res.status(400).json({ error: String(err) });
        }
    });
    router.post('/swap', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const idA = Number(req.body?.idA);
        const idB = Number(req.body?.idB);
        if (!idA || !idB) {
            res.status(400).json({ error: 'idA and idB are required' });
            return;
        }
        const [varA, varB] = await Promise.all([
            repo.getVariableById(idA),
            repo.getVariableById(idB),
        ]);
        if (!varA || !varB) {
            res.status(404).json({ error: 'Variable not found' });
            return;
        }
        if ((varA.scope === 'global' || varB.scope === 'global') && !req.user?.isSuperAdmin) {
            res.status(403).json({ error: 'Only Super Admin can reorder global variables' });
            return;
        }
        if ((varA.scope === 'employee' || varB.scope === 'employee') &&
            !req.user?.isSuperAdmin &&
            !req.canManageEmployees) {
            res.status(403).json({
                error: 'Only Super Admin or an authorized department head can reorder shared Employee variables',
            });
            return;
        }
        if (!req.user?.isSuperAdmin &&
            ((varA.departmentId != null && varA.departmentId !== req.department.id) ||
                (varB.departmentId != null && varB.departmentId !== req.department.id))) {
            res.status(403).json({ error: 'Variable belongs to another department' });
            return;
        }
        await repo.swapVariableOrder(idA, idB);
        res.json({ variables: await repo.loadVariables(req.department.id, true) });
    });
    router.delete('/:id', requireAuth, resolveDepartment, requireDeptAdmin, async (req, res) => {
        const id = Number(req.params.id);
        const existing = await repo.getVariableById(id);
        if (!existing) {
            res.status(404).json({ error: 'Variable not found' });
            return;
        }
        if (existing.scope === 'employee' &&
            !req.user?.isSuperAdmin &&
            !req.canManageEmployees) {
            res.status(403).json({
                error: 'Only Super Admin or an authorized department head can delete shared Employee variables',
            });
            return;
        }
        if (existing.scope === 'global' && !req.user?.isSuperAdmin) {
            res.status(403).json({
                error: 'Only Super Admin can delete global variables',
            });
            return;
        }
        if (existing.departmentId != null &&
            existing.departmentId !== req.department.id &&
            !req.user?.isSuperAdmin) {
            res.status(403).json({ error: 'Variable belongs to another department' });
            return;
        }
        await repo.deleteVariable(id);
        res.json({ ok: true, variables: await repo.loadVariables(req.department.id, true) });
    });
    return router;
}
//# sourceMappingURL=variables.js.map