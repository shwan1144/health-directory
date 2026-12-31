import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DbAdapter } from '../src/db/adapter.js';
import { initSchema } from '../src/db/schema.js';
import { AppRepository } from '../src/db/repository.js';

test('Unified renewal modules enforce expiry tracking and strict no-duplicate yearly renewal', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mod_renewal_test_'));
  const dbPath = path.join(tmpDir, 'test.db');
  const db = new DbAdapter(dbPath);

  try {
    await initSchema(db);
    const repo = new AppRepository(db);

    // 1. Verify built-in renewal modules exist with proper target types & periods
    const perms = await repo.loadPermissions(false);
    const labPerm = perms.find((p) => p.permKey === 'licenses.private_labs');
    const empPerm = perms.find((p) => p.permKey === 'renewals.employee_yearly');
    assert.ok(labPerm, 'licenses.private_labs should be seeded');
    assert.equal(labPerm.targetType, 'entity');
    assert.equal(labPerm.renewalPeriodMonths, 12);
    assert.ok(empPerm, 'renewals.employee_yearly should be seeded');
    assert.equal(empPerm.targetType, 'employee');
    assert.equal(empPerm.renewalPeriodMonths, 12);

    // 2. Super Admin creates a brand-new custom entity module (no code duplication!)
    await repo.savePermission({
      permKey: 'pharmacy.licenses',
      labelCkb: 'مۆڵەتی ساڵانەی دەرمانخانەکان',
      labelEn: 'Pharmacy Yearly Licenses',
      targetType: 'entity',
      renewalPeriodMonths: 12,
      expiryWarningDays: 45,
      entityLabelCkb: 'دەرمانخانە',
      entityLabelEn: 'Pharmacy',
    });
    const pharmacyPerm = await repo.getPermissionByKey('pharmacy.licenses');
    assert.ok(pharmacyPerm);
    assert.equal(pharmacyPerm.targetType, 'entity');
    assert.equal(pharmacyPerm.expiryWarningDays, 45);

    const depts = await repo.loadDepartments(false);
    const deptId = depts[0].id;

    // 3. Register an entity in pharmacy.licenses and renew it for 2026
    const entityId = await repo.saveModuleEntity({
      departmentId: deptId,
      moduleKey: 'pharmacy.licenses',
      licenseNumber: 'PH-101',
      name: 'دەرمانخانەی شفا',
      ownerName: 'ئەحمەد',
      directorName: 'د. سارا',
      specialty: 'دەرمانسازی',
      address: 'کەلار',
      phone: '07701234567',
      issueDate: '2026/01/01',
      expiryDate: '2026/01/01',
      status: 'active',
      notes: '',
    });

    const r2026Id = await db.transaction(async (tx) => {
      const dups = await repo.findExistingModuleRenewals(
        deptId,
        'pharmacy.licenses',
        'entity',
        [entityId],
        2026,
        tx
      );
      assert.equal(dups.length, 0);
      return repo.saveModuleRenewalTx(tx, {
        departmentId: deptId,
        moduleKey: 'pharmacy.licenses',
        targetType: 'entity',
        targetId: entityId,
        templateId: null,
        createdByUserId: null,
        renewalYear: 2026,
        renewalNumber: '2026-1',
        renewalDate: '2026/01/05',
        validFrom: '2026/01/01',
        validUntil: '2026/12/31',
        feeAmount: '100000',
        notes: '',
        docxPath: '',
        renderedHtmlSnapshot: '<p>2026</p>',
        resolvedValues: {},
      });
    });

    const updatedEnt = await repo.getModuleEntityById(deptId, 'pharmacy.licenses', entityId);
    assert.equal(updatedEnt?.expiryDate, '2026/12/31');

    // 4. Strictly block duplicate 2026 renewal at both repository lookup & DB unique constraint
    const existingDups = await repo.findExistingModuleRenewals(
      deptId,
      'pharmacy.licenses',
      'entity',
      [entityId],
      2026
    );
    assert.equal(existingDups.length, 1);
    assert.equal(existingDups[0].renewalNumber, '2026-1');

    await assert.rejects(
      () =>
        db.transaction((tx) =>
          repo.saveModuleRenewalTx(tx, {
            departmentId: deptId,
            moduleKey: 'pharmacy.licenses',
            targetType: 'entity',
            targetId: entityId,
            templateId: null,
            createdByUserId: null,
            renewalYear: 2026,
            renewalNumber: '2026-2',
            renewalDate: '2026/06/01',
            validFrom: '2026/01/01',
            validUntil: '2026/12/31',
            feeAmount: '',
            notes: '',
            docxPath: '',
            renderedHtmlSnapshot: '',
            resolvedValues: {},
          })
        ),
      /UNIQUE constraint failed/i
    );

    // 5. Next year (2027) succeeds and updates expiryDate; deleting 2027 restores 2026 expiryDate!
    const r2027Id = await db.transaction((tx) =>
      repo.saveModuleRenewalTx(tx, {
        departmentId: deptId,
        moduleKey: 'pharmacy.licenses',
        targetType: 'entity',
        targetId: entityId,
        templateId: null,
        createdByUserId: null,
        renewalYear: 2027,
        renewalNumber: '2027-1',
        renewalDate: '2027/01/02',
        validFrom: '2027/01/01',
        validUntil: '2027/12/31',
        feeAmount: '',
        notes: '',
        docxPath: '',
        renderedHtmlSnapshot: '<p>2027</p>',
        resolvedValues: {},
      })
    );
    const ent2027 = await repo.getModuleEntityById(deptId, 'pharmacy.licenses', entityId);
    assert.equal(ent2027?.expiryDate, '2027/12/31');

    await repo.deleteModuleRenewal(deptId, 'pharmacy.licenses', r2027Id);
    const entRestored = await repo.getModuleEntityById(deptId, 'pharmacy.licenses', entityId);
    assert.equal(entRestored?.expiryDate, '2026/12/31');

    // 6. Employee-target module also strictly blocks duplicate yearly renewal
    const empId = await repo.saveEmployee({
      employeeCode: 'EMP-1',
      isActive: true,
      notes: '',
      values: {},
    });
    await db.transaction((tx) =>
      repo.saveModuleRenewalTx(tx, {
        departmentId: deptId,
        moduleKey: 'renewals.employee_yearly',
        targetType: 'employee',
        targetId: empId,
        templateId: null,
        createdByUserId: null,
        renewalYear: 2026,
        renewalNumber: '2026-1',
        renewalDate: '2026/01/01',
        validFrom: '2026/01/01',
        validUntil: '2026/12/31',
        feeAmount: '',
        notes: '',
        docxPath: '',
        renderedHtmlSnapshot: '<p>emp</p>',
        resolvedValues: {},
      })
    );
    await assert.rejects(
      () =>
        db.transaction((tx) =>
          repo.saveModuleRenewalTx(tx, {
            departmentId: deptId,
            moduleKey: 'renewals.employee_yearly',
            targetType: 'employee',
            targetId: empId,
            templateId: null,
            createdByUserId: null,
            renewalYear: 2026,
            renewalNumber: '2026-2',
            renewalDate: '2026/02/01',
            validFrom: '2026/01/01',
            validUntil: '2026/12/31',
            feeAmount: '',
            notes: '',
            docxPath: '',
            renderedHtmlSnapshot: '',
            resolvedValues: {},
          })
        ),
      /UNIQUE constraint failed/i
    );
    assert.ok(r2026Id > 0);

    // 7. Dynamic per-module variables (entity, contract, global) + module_entity_values + multi-issuance module
    await repo.savePermission({
      permKey: 'equipment.assets',
      labelCkb: 'تۆماری ئامێرە پزیشکییەکان',
      labelEn: 'Medical Equipment Registry',
      targetType: 'entity',
      hasRenewal: false,
      allowDuplicateRenewal: true,
      linkToEmployee: false,
      entityLabelCkb: 'ئامێر',
      entityLabelEn: 'Device',
    });
    const equipPerm = await repo.getPermissionByKey('equipment.assets');
    assert.ok(equipPerm);
    assert.equal(equipPerm.hasRenewal, false);
    assert.equal(equipPerm.allowDuplicateRenewal, true);

    // Same varKey can exist in two different modules within the same department
    const pharmSerialId = await repo.saveVariable({
      departmentId: deptId,
      moduleKey: 'pharmacy.licenses',
      varKey: 'ژمارەی_سەندیکا',
      label: 'ژمارەی سەندیکا',
      scope: 'entity',
      fieldType: 'text',
      options: [],
      defaultValue: '',
      isRequired: true,
      sortOrder: 10,
      isActive: true,
    });
    const equipSerialId = await repo.saveVariable({
      departmentId: deptId,
      moduleKey: 'equipment.assets',
      varKey: 'ژمارەی_سەندیکا',
      label: 'ژمارەی سیریال',
      scope: 'entity',
      fieldType: 'text',
      options: [],
      defaultValue: '',
      isRequired: false,
      sortOrder: 10,
      isActive: true,
    });
    assert.notEqual(pharmSerialId, equipSerialId);

    const equipId = await repo.saveModuleEntity({
      departmentId: deptId,
      moduleKey: 'equipment.assets',
      licenseNumber: 'EQ-01',
      name: 'X-Ray Unit',
      status: 'active',
      values: { [equipSerialId]: 'SN-998877' },
    });
    const loadedEquip = await repo.getModuleEntityById(deptId, 'equipment.assets', equipId);
    assert.equal(loadedEquip?.values[equipSerialId], 'SN-998877');

    // Registry-only / multi-issuance module allows multiple entries in the same year
    await db.transaction(async (tx) => {
      await repo.saveModuleRenewalTx(tx, {
        departmentId: deptId,
        moduleKey: 'equipment.assets',
        targetType: 'entity',
        targetId: equipId,
        templateId: null,
        createdByUserId: null,
        renewalYear: 2026,
        renewalNumber: '2026-1',
        renewalDate: '2026/02/01',
        validFrom: '',
        validUntil: '',
        feeAmount: '',
        notes: 'Check 1',
        docxPath: '',
        renderedHtmlSnapshot: '<p>1</p>',
        resolvedValues: {},
        enforceUniqueYear: false,
      });
      await repo.saveModuleRenewalTx(tx, {
        departmentId: deptId,
        moduleKey: 'equipment.assets',
        targetType: 'entity',
        targetId: equipId,
        templateId: null,
        createdByUserId: null,
        renewalYear: 2026,
        renewalNumber: '2026-2',
        renewalDate: '2026/06/01',
        validFrom: '',
        validUntil: '',
        feeAmount: '',
        notes: 'Check 2',
        docxPath: '',
        renderedHtmlSnapshot: '<p>2</p>',
        resolvedValues: {},
        enforceUniqueYear: false,
      });
    });
    const equipIssuances = await repo.loadModuleRenewals(deptId, 'equipment.assets', 2026);
    assert.equal(equipIssuances.length, 2);

    // 8. Verify LAB department's Private Labs entity variables were seeded dynamically
    const labDept = depts.find((d) => d.code === 'LAB');
    assert.ok(labDept);
    const labVars = await repo.loadVariables(labDept.id, true, 'licenses.private_labs');
    assert.ok(labVars.some((v) => v.scope === 'entity' && v.varKey === 'ناوی_خاوەن_تاقیگە'));
  } finally {
    await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
