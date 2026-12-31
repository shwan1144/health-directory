import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DbAdapter } from '../src/db/adapter.js';
import { initSchema } from '../src/db/schema.js';
import { AppRepository } from '../src/db/repository.js';
import { CorrespondenceRepository, type ActorContext } from '../src/db/correspondenceRepository.js';

test('correspondence workflow: lab → director (approve) → multiple departments → complete', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'corr_test_'));
  const db = new DbAdapter(path.join(dir, 'test.db'));
  try {
    await initSchema(db);
    const repo = new AppRepository(db);
    const corr = new CorrespondenceRepository(db);

    const lab = await repo.saveDepartment({ code: 'LABX', nameCkb: 'تاقیگە', seedStarterVars: false });
    const dg = await repo.saveDepartment({ code: 'DG', nameCkb: 'بەڕێوەبەری گشتی', seedStarterVars: false });
    const hr = await repo.saveDepartment({ code: 'HRX', nameCkb: 'کارگێڕی', seedStarterVars: false });
    const fin = await repo.saveDepartment({ code: 'FIN', nameCkb: 'دارایی', seedStarterVars: false });
    const uid = await repo.createUser({
      username: 'u1', fullName: 'User One', passwordHash: 'x', salt: 'y', role: 'admin',
      memberships: [{ departmentId: dg, deptRole: 'dept_admin' }],
    });

    const actor = (deptId: number, code: string, isHead = true): ActorContext => ({
      userId: uid, userName: 'User One', departmentId: deptId, departmentName: code,
      departmentCode: code, isHead,
    });

    const id = await corr.createDraft(actor(lab, 'LABX'), { subject: 'داواکاری', body: 'تێکست', priority: 'urgent' });
    assert.equal((await corr.list(lab, 'drafts')).length, 1);

    await corr.performAction(id, actor(lab, 'LABX'), { action: 'send', note: '', targetDepartmentIds: [dg], sign: false });
    const year = new Date().getFullYear();
    let d = await corr.getDetail(id, lab);
    assert.equal(d!.refNo, `LABX/${year}/1`);
    assert.equal((await corr.list(dg, 'inbox')).length, 1);
    assert.equal((await corr.counts(dg)).unread, 1);
    assert.equal((await corr.list(lab, 'sent')).length, 1);

    // Approve needs head + signature
    await assert.rejects(
      corr.performAction(id, actor(dg, 'DG', false), { action: 'approve', note: '', targetDepartmentIds: [hr], sign: false }),
      /head_required/
    );
    await assert.rejects(
      corr.performAction(id, actor(dg, 'DG'), { action: 'approve', note: '', targetDepartmentIds: [hr], sign: true }),
      /no_signature/
    );
    await corr.saveSignature(uid, 'data:image/png;base64,AAAA');
    await corr.performAction(id, actor(dg, 'DG'), {
      action: 'approve', note: 'پەسەندە', targetDepartmentIds: [hr, fin], sign: true,
    });
    assert.equal((await corr.list(dg, 'inbox')).length, 0);
    assert.equal((await corr.list(hr, 'inbox')).length, 1);
    assert.equal((await corr.list(fin, 'inbox')).length, 1);

    await corr.performAction(id, actor(hr, 'HRX'), { action: 'complete', note: 'تەواو', targetDepartmentIds: [], sign: false });
    d = await corr.getDetail(id, hr);
    assert.equal(d!.status, 'open');
    assert.equal((await corr.list(hr, 'closed')).length, 1);
    assert.deepEqual(d!.currentLocations.map((l) => l.departmentId), [fin]);

    // FIN returns it to DG (who sent it), then DG completes
    await corr.performAction(id, actor(fin, 'FIN'), { action: 'return', note: 'زانیاری کەمە', targetDepartmentIds: [], sign: false });
    assert.equal((await corr.list(dg, 'inbox')).length, 1);
    await corr.performAction(id, actor(dg, 'DG'), { action: 'complete', note: '', targetDepartmentIds: [], sign: false });
    d = await corr.getDetail(id, lab);
    assert.equal(d!.status, 'completed');
    assert.equal((await corr.list(lab, 'closed')).length, 1);
    assert.equal(d!.actions.filter((a) => a.signatureData).length, 1);
    assert.equal(await corr.isInvolved(id, hr), true);

    // Non-pending department cannot act
    await assert.rejects(
      corr.performAction(id, actor(hr, 'HRX'), { action: 'complete', note: '', targetDepartmentIds: [], sign: false }),
      /letter_closed|not_pending/
    );
  } finally {
    await db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
