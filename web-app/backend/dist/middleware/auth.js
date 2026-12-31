import { verifyToken } from '../services/authService.js';
export const AUTH_COOKIE_NAME = 'cm_session';
export function createAuthMiddleware(repo) {
    const requireAuth = async (req, res, next) => {
        const token = req.cookies?.[AUTH_COOKIE_NAME] ||
            (req.headers.authorization?.startsWith('Bearer ')
                ? req.headers.authorization.slice(7)
                : '');
        if (!token) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        const payload = verifyToken(token);
        if (!payload) {
            res.status(401).json({ error: 'Invalid or expired session' });
            return;
        }
        const user = await repo.findUserById(payload.userId);
        if (!user || !user.isActive) {
            res.status(401).json({ error: 'Account disabled or removed' });
            return;
        }
        req.user = user;
        next();
    };
    const requireSuperAdmin = (req, res, next) => {
        if (!req.user?.isSuperAdmin) {
            res.status(403).json({ error: 'Super Administrator permission required' });
            return;
        }
        next();
    };
    /**
     * Resolves the active department from X-Department-Id header (or ?departmentId=)
     * and enforces that the logged-in user has access to it.
     */
    const resolveDepartment = async (req, res, next) => {
        if (!req.user) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        const rawHeader = req.headers['x-department-id'] ??
            req.query.departmentId ??
            req.body?.departmentId;
        const requestedId = rawHeader ? Number(rawHeader) : null;
        if (req.user.isSuperAdmin) {
            const depts = await repo.loadDepartments(true);
            const activeDept = (requestedId ? depts.find((d) => d.id === requestedId) : undefined) ||
                depts[0];
            if (!activeDept) {
                res.status(400).json({ error: 'No active department configured' });
                return;
            }
            req.department = activeDept;
            req.deptRole = 'super_admin';
            req.canManageEmployees = true;
            next();
            return;
        }
        // Non-super-admin: must be assigned to the requested (or default first) department
        const memberships = req.user.memberships;
        if (memberships.length === 0) {
            res.status(403).json({ error: 'No department assigned to your account' });
            return;
        }
        const membership = requestedId
            ? memberships.find((m) => m.departmentId === requestedId)
            : memberships[0];
        if (!membership) {
            res.status(403).json({ error: 'You do not have access to this department' });
            return;
        }
        const dept = await repo.getDepartmentById(membership.departmentId);
        if (!dept || !dept.isActive) {
            res.status(403).json({ error: 'Department is inactive' });
            return;
        }
        req.department = dept;
        req.deptRole = membership.deptRole;
        req.canManageEmployees = dept.canManageEmployees;
        next();
    };
    const requireDeptAdmin = (req, res, next) => {
        if (req.deptRole === 'super_admin' || req.deptRole === 'dept_admin') {
            next();
            return;
        }
        res.status(403).json({ error: 'Department Admin permission required' });
    };
    const requireEmployeeManage = (req, res, next) => {
        if (req.user?.isSuperAdmin || req.canManageEmployees) {
            next();
            return;
        }
        res.status(403).json({
            error: 'This department has read-only access to shared employee profiles',
        });
    };
    return {
        requireAuth,
        requireSuperAdmin,
        resolveDepartment,
        requireDeptAdmin,
        requireEmployeeManage,
    };
}
//# sourceMappingURL=auth.js.map