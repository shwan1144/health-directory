import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import type { AddressInfo } from 'node:net';
import { DbAdapter } from '../src/db/adapter.js';
import { initSchema } from '../src/db/schema.js';
import { AppRepository } from '../src/db/repository.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { createVariablesRouter } from '../src/routes/variables.js';
import { generateSalt, hashPassword, signToken } from '../src/services/authService.js';

test('Global variables are shared across all departments, admin-only to add/edit/delete, and read-only for departments', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'global_var_perm_test_'));
  const dbPath = path.join(tmpDir, 'test.db');
  const db = new DbAdapter(dbPath);
  let server: import('node:http').Server | undefined;

  try {
    await initSchema(db);
    const repo = new AppRepository(db);
    const depts = await repo.loadDepartments(false);
    assert.ok(depts.length >= 2, 'Expected at least 2 seeded departments');
    const dept1Id = depts[0].id;
    const dept2Id = depts[1].id;

    // Seed a legacy department-scoped global variable and verify initSchema migrates it to shared (department_id = NULL)
    await db.run(
      `INSERT INTO variable_definitions
        (department_id, module_key, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
       VALUES (?, 'some.mod', 'legacy_dept_global', 'Legacy Global', 'global', 'text', '[]', 'legacy_val', 0, 5, 1, ?)`,
      [dept1Id, new Date().toISOString()]
    );
    await initSchema(db);
    const migratedGlobals = await repo.loadGlobalVariables(true);
    const legacyMigrated = migratedGlobals.find((v) => v.varKey === 'legacy_dept_global');
    assert.ok(legacyMigrated, 'Legacy global variable should be migrated to shared global scope');
    assert.equal(legacyMigrated.departmentId, null);
    assert.equal(legacyMigrated.moduleKey, '');

    const salt = generateSalt();
    const passwordHash = hashPassword('pass1234', salt);

    const superAdminId = await repo.createUser({
      username: 'superadmin',
      fullName: 'Super Admin',
      passwordHash,
      salt,
      role: 'admin',
      isSuperAdmin: true,
      isActive: true,
      memberships: [],
    });

    const deptAdminId = await repo.createUser({
      username: 'depthead',
      fullName: 'Dept Head',
      passwordHash,
      salt,
      role: 'admin',
      isSuperAdmin: false,
      isActive: true,
      memberships: [{ departmentId: dept1Id, deptRole: 'dept_admin' }],
    });

    const staffId = await repo.createUser({
      username: 'deptstaff',
      fullName: 'Dept Staff',
      passwordHash,
      salt,
      role: 'staff',
      isSuperAdmin: false,
      isActive: true,
      memberships: [{ departmentId: dept1Id, deptRole: 'staff' }],
    });

    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    const auth = createAuthMiddleware(repo);
    app.use(
      '/api/variables',
      createVariablesRouter(
        repo,
        auth.requireAuth,
        auth.resolveDepartment,
        auth.requireDeptAdmin,
        auth.requireSuperAdmin
      )
    );

    server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}/api/variables`;

    const callApi = async (
      userId: number,
      method: string,
      urlPath: string,
      body?: unknown,
      deptHeader: number | null = dept1Id
    ) => {
      const token = signToken({ userId, username: `u${userId}`, role: 'admin' });
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };
      if (deptHeader !== null) {
        headers['X-Department-Id'] = String(deptHeader);
      }
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json()) as Record<string, unknown>;
      return { status: res.status, json };
    };

    // 1. Super Admin CAN add global variables from Admin Portal endpoint (/api/variables/global) without department header
    const addGlobal1 = await callApi(
      superAdminId,
      'POST',
      '/global',
      {
        varKey: 'shared_global_1',
        label: 'Shared Global 1',
        fieldType: 'text',
        defaultValue: 'Initial Value',
      },
      null
    );
    assert.equal(addGlobal1.status, 201);
    const globalId1 = Number(addGlobal1.json.id);

    const addGlobal2 = await callApi(
      superAdminId,
      'POST',
      '/global',
      {
        varKey: 'shared_global_2',
        label: 'Shared Global 2',
        fieldType: 'text',
        defaultValue: 'Second Value',
      },
      null
    );
    assert.equal(addGlobal2.status, 201);
    const globalId2 = Number(addGlobal2.json.id);

    // 2. Shared global variables appear in ALL departments and on /api/variables/global
    for (const deptId of [dept1Id, dept2Id]) {
      const deptVarsRes = await callApi(superAdminId, 'GET', '/', undefined, deptId);
      assert.equal(deptVarsRes.status, 200);
      const vars = deptVarsRes.json.variables as Array<{
        id: number;
        scope: string;
        varKey: string;
        departmentId: number | null;
      }>;
      const found = vars.find((v) => v.scope === 'global' && v.varKey === 'shared_global_1');
      assert.ok(found, `Expected shared_global_1 in department ${deptId}`);
      assert.equal(found.departmentId, null);
    }

    for (const uid of [superAdminId, deptAdminId, staffId]) {
      const portalGlobalRes = await callApi(uid, 'GET', '/global', undefined, null);
      assert.equal(portalGlobalRes.status, 200);
      const gVars = portalGlobalRes.json.variables as Array<{ varKey: string }>;
      assert.ok(gVars.some((v) => v.varKey === 'shared_global_1'));
    }

    // 3. Super Admin CAN edit and swap global variables via /global endpoints
    const editGlobal = await callApi(
      superAdminId,
      'PUT',
      `/global/${globalId1}`,
      {
        varKey: 'shared_global_1',
        label: 'Shared Global 1 Updated',
        fieldType: 'text',
        defaultValue: 'Updated By Admin',
      },
      null
    );
    assert.equal(editGlobal.status, 200);

    const swapAdmin = await callApi(
      superAdminId,
      'POST',
      '/global/swap',
      { idA: globalId1, idB: globalId2 },
      null
    );
    assert.equal(swapAdmin.status, 200);

    // 4. Dept Admin CANNOT add, edit, reorder, or delete global variables on either /global or department routes
    for (const endpoint of [
      { method: 'POST', path: '/global', body: { varKey: 'dept_g', label: 'Dept G', fieldType: 'text' } },
      { method: 'POST', path: '/', body: { varKey: 'dept_g2', label: 'Dept G2', scope: 'global', fieldType: 'text' } },
      { method: 'PUT', path: `/global/${globalId1}`, body: { varKey: 'shared_global_1', label: 'Tamper', fieldType: 'text' } },
      { method: 'PUT', path: `/${globalId1}`, body: { varKey: 'shared_global_1', label: 'Tamper', scope: 'global', fieldType: 'text' } },
      { method: 'POST', path: '/global/swap', body: { idA: globalId1, idB: globalId2 } },
      { method: 'POST', path: '/swap', body: { idA: globalId1, idB: globalId2 } },
      { method: 'DELETE', path: `/global/${globalId1}` },
      { method: 'DELETE', path: `/${globalId1}` },
    ]) {
      const r = await callApi(deptAdminId, endpoint.method, endpoint.path, endpoint.body);
      assert.equal(r.status, 403, `Expected 403 for dept_admin on ${endpoint.method} ${endpoint.path}`);
    }

    // 5. Dept Admin CAN still add a contract variable, but CANNOT escalate its scope to global
    const deptAddContract = await callApi(deptAdminId, 'POST', '/', {
      varKey: 'dept_contract_var',
      label: 'Dept Contract Var',
      scope: 'contract',
      fieldType: 'text',
    });
    assert.equal(deptAddContract.status, 201);
    const contractVarId = Number(deptAddContract.json.id);

    const deptEscalate = await callApi(deptAdminId, 'PUT', `/${contractVarId}`, {
      varKey: 'dept_contract_var',
      label: 'Dept Contract Var',
      scope: 'global',
      fieldType: 'text',
    });
    assert.equal(deptEscalate.status, 403);

    // 6. Staff CANNOT add global variable
    const staffAddGlobal = await callApi(staffId, 'POST', '/global', {
      varKey: 'staff_global_attempt',
      label: 'Staff Global Attempt',
      fieldType: 'text',
    });
    assert.equal(staffAddGlobal.status, 403);

    // 7. Super Admin CAN delete global variables
    const adminDelete = await callApi(superAdminId, 'DELETE', `/global/${globalId2}`, undefined, null);
    assert.equal(adminDelete.status, 200);
  } finally {
    server?.close();
    await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
