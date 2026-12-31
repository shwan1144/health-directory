export class CorrespondenceError extends Error {
    code;
    httpStatus;
    constructor(code, httpStatus = 400) {
        super(code);
        this.code = code;
        this.httpStatus = httpStatus;
    }
}
const nowIso = () => new Date().toISOString();
function parseIdArray(raw) {
    if (typeof raw !== 'string' || !raw.trim())
        return [];
    try {
        const d = JSON.parse(raw);
        return Array.isArray(d) ? d.map(Number).filter((n) => Number.isFinite(n)) : [];
    }
    catch {
        return [];
    }
}
function normalizeRouteStatus(raw) {
    const s = String(raw ?? 'pending');
    return ['pending', 'forwarded', 'completed', 'returned', 'rejected', 'closed'].includes(s)
        ? s
        : 'pending';
}
function normalizeLetterStatus(raw) {
    const s = String(raw ?? 'draft');
    return ['draft', 'open', 'completed', 'rejected'].includes(s)
        ? s
        : 'draft';
}
export class CorrespondenceRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    // ---------------------------------------------------------------- helpers
    async deptNames(runner, ids) {
        const map = new Map();
        if (ids.length === 0)
            return map;
        const rows = await runner.all(`SELECT id, name_ckb FROM departments WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
        for (const r of rows)
            map.set(Number(r.id), String(r.name_ckb ?? ''));
        return map;
    }
    async listRoutableDepartments() {
        const rows = await this.db.all('SELECT id, code, name_ckb, name_en FROM departments WHERE is_active = 1 ORDER BY id ASC');
        return rows.map((r) => ({
            id: Number(r.id),
            code: String(r.code ?? ''),
            nameCkb: String(r.name_ckb ?? ''),
            nameEn: String(r.name_en ?? ''),
        }));
    }
    /** A department is "involved" if it authored the letter or ever received it. */
    async isInvolved(letterId, departmentId) {
        const row = await this.db.get(`SELECT COUNT(*) AS cnt FROM correspondences c
       WHERE c.id = ? AND (
         c.from_department_id = ?
         OR EXISTS (SELECT 1 FROM correspondence_routes r WHERE r.correspondence_id = c.id AND r.department_id = ?)
       )`, [letterId, departmentId, departmentId]);
        return Number(row?.cnt ?? 0) > 0;
    }
    async getLetterRow(runner, id) {
        return runner.get('SELECT * FROM correspondences WHERE id = ?', [id]);
    }
    // ---------------------------------------------------------------- signatures
    async getSignature(userId) {
        const row = await this.db.get('SELECT signature_data FROM user_signatures WHERE user_id = ?', [userId]);
        return String(row?.signature_data ?? '');
    }
    async saveSignature(userId, data) {
        const existing = await this.db.get('SELECT user_id FROM user_signatures WHERE user_id = ?', [userId]);
        if (existing) {
            await this.db.run('UPDATE user_signatures SET signature_data = ?, updated_at = ? WHERE user_id = ?', [data, nowIso(), userId]);
        }
        else {
            await this.db.run('INSERT INTO user_signatures (user_id, signature_data, updated_at) VALUES (?, ?, ?)', [userId, data, nowIso()]);
        }
    }
    async deleteSignature(userId) {
        await this.db.run('DELETE FROM user_signatures WHERE user_id = ?', [userId]);
    }
    // ---------------------------------------------------------------- listing
    async counts(departmentId) {
        const [inbox, unread, sent, drafts] = await Promise.all([
            this.db.get(`SELECT COUNT(DISTINCT correspondence_id) AS cnt FROM correspondence_routes
         WHERE department_id = ? AND status = 'pending'`, [departmentId]),
            this.db.get(`SELECT COUNT(DISTINCT correspondence_id) AS cnt FROM correspondence_routes
         WHERE department_id = ? AND status = 'pending' AND is_read = 0`, [departmentId]),
            this.db.get(`SELECT COUNT(*) AS cnt FROM correspondences c
         WHERE c.status = 'open' AND c.id IN (
           SELECT a.correspondence_id FROM correspondence_actions a
           WHERE a.department_id = ? AND a.action IN ('send', 'forward', 'approve', 'return')
         )`, [departmentId]),
            this.db.get(`SELECT COUNT(*) AS cnt FROM correspondences WHERE status = 'draft' AND from_department_id = ?`, [departmentId]),
        ]);
        return {
            inbox: Number(inbox?.cnt ?? 0),
            unread: Number(unread?.cnt ?? 0),
            sent: Number(sent?.cnt ?? 0),
            drafts: Number(drafts?.cnt ?? 0),
        };
    }
    async list(departmentId, box) {
        let where = '';
        const params = [];
        switch (box) {
            case 'inbox':
                where = `c.id IN (SELECT r.correspondence_id FROM correspondence_routes r
                          WHERE r.department_id = ? AND r.status = 'pending')`;
                params.push(departmentId);
                break;
            case 'sent':
                where = `c.status = 'open' AND c.id IN (
                   SELECT a.correspondence_id FROM correspondence_actions a
                   WHERE a.department_id = ? AND a.action IN ('send', 'forward', 'approve', 'return'))`;
                params.push(departmentId);
                break;
            case 'closed':
                where = `(
          (c.status IN ('completed', 'rejected') AND (
             c.from_department_id = ?
             OR c.id IN (SELECT r.correspondence_id FROM correspondence_routes r WHERE r.department_id = ?)))
          OR c.id IN (SELECT r2.correspondence_id FROM correspondence_routes r2
                      WHERE r2.department_id = ? AND r2.status = 'completed'
                        AND NOT EXISTS (SELECT 1 FROM correspondence_routes r3
                                        WHERE r3.correspondence_id = r2.correspondence_id
                                          AND r3.department_id = r2.department_id
                                          AND r3.status = 'pending'))
        )`;
                params.push(departmentId, departmentId, departmentId);
                break;
            case 'drafts':
                where = `c.status = 'draft' AND c.from_department_id = ?`;
                params.push(departmentId);
                break;
            case 'all':
            default:
                where = `(
          (c.from_department_id = ?)
          OR c.id IN (SELECT r.correspondence_id FROM correspondence_routes r WHERE r.department_id = ?)
        )`;
                params.push(departmentId, departmentId);
                break;
        }
        const rows = await this.db.all(`SELECT c.*, d.name_ckb AS from_dept_name,
              (SELECT COUNT(*) FROM correspondence_attachments ca WHERE ca.correspondence_id = c.id) AS attachment_count
       FROM correspondences c
       LEFT JOIN departments d ON d.id = c.from_department_id
       WHERE ${where}
       ORDER BY c.updated_at DESC, c.id DESC
       LIMIT 500`, params);
        return this.hydrateSummaries(rows, departmentId);
    }
    async hydrateSummaries(rows, departmentId) {
        if (rows.length === 0)
            return [];
        const ids = rows.map((r) => Number(r.id));
        const ph = ids.map(() => '?').join(',');
        const pendingRows = await this.db.all(`SELECT r.correspondence_id, r.department_id, r.received_at, d.name_ckb
       FROM correspondence_routes r
       LEFT JOIN departments d ON d.id = r.department_id
       WHERE r.status = 'pending' AND r.correspondence_id IN (${ph})
       ORDER BY r.received_at ASC`, ids);
        const locMap = new Map();
        for (const r of pendingRows) {
            const cid = Number(r.correspondence_id);
            if (!locMap.has(cid))
                locMap.set(cid, []);
            locMap.get(cid).push({
                departmentId: Number(r.department_id),
                departmentName: String(r.name_ckb ?? ''),
                since: String(r.received_at ?? ''),
            });
        }
        // Most relevant route of *my* department per letter: pending first, then latest.
        const myRows = await this.db.all(`SELECT r.*, fd.name_ckb AS from_dept_name
       FROM correspondence_routes r
       LEFT JOIN departments fd ON fd.id = r.from_department_id
       WHERE r.department_id = ? AND r.correspondence_id IN (${ph})
       ORDER BY r.id ASC`, [departmentId, ...ids]);
        const myMap = new Map();
        for (const r of myRows) {
            const cid = Number(r.correspondence_id);
            const prev = myMap.get(cid);
            if (!prev || String(prev.status) !== 'pending')
                myMap.set(cid, r);
        }
        return rows.map((r) => {
            const id = Number(r.id);
            const mine = myMap.get(id);
            return {
                id,
                refNo: String(r.ref_no ?? ''),
                subject: String(r.subject ?? ''),
                priority: String(r.priority) === 'urgent' ? 'urgent' : 'normal',
                status: normalizeLetterStatus(r.status),
                fromDepartmentId: r.from_department_id != null ? Number(r.from_department_id) : null,
                fromDepartmentName: String(r.from_dept_name ?? ''),
                createdByName: String(r.created_by_name ?? ''),
                sentAt: String(r.sent_at ?? ''),
                closedAt: String(r.closed_at ?? ''),
                createdAt: String(r.created_at ?? ''),
                updatedAt: String(r.updated_at ?? ''),
                attachmentCount: Number(r.attachment_count ?? 0),
                currentLocations: locMap.get(id) ?? [],
                myRoute: mine
                    ? {
                        id: Number(mine.id),
                        status: normalizeRouteStatus(mine.status),
                        kind: String(mine.kind ?? 'action'),
                        isRead: Number(mine.is_read ?? 0) === 1,
                        receivedAt: String(mine.received_at ?? ''),
                        fromDepartmentName: String(mine.from_dept_name ?? ''),
                    }
                    : null,
            };
        });
    }
    async getDetail(id, departmentId) {
        const row = await this.db.get(`SELECT c.*, d.name_ckb AS from_dept_name,
              (SELECT COUNT(*) FROM correspondence_attachments ca WHERE ca.correspondence_id = c.id) AS attachment_count
       FROM correspondences c
       LEFT JOIN departments d ON d.id = c.from_department_id
       WHERE c.id = ?`, [id]);
        if (!row)
            return undefined;
        const [summary] = await this.hydrateSummaries([row], departmentId);
        const [routeRows, actionRows, attRows] = await Promise.all([
            this.db.all(`SELECT r.*, d.name_ckb AS dept_name, fd.name_ckb AS from_dept_name
         FROM correspondence_routes r
         LEFT JOIN departments d ON d.id = r.department_id
         LEFT JOIN departments fd ON fd.id = r.from_department_id
         WHERE r.correspondence_id = ?
         ORDER BY r.id ASC`, [id]),
            this.db.all('SELECT * FROM correspondence_actions WHERE correspondence_id = ? ORDER BY id ASC', [id]),
            this.db.all('SELECT * FROM correspondence_attachments WHERE correspondence_id = ? ORDER BY id ASC', [id]),
        ]);
        return {
            ...summary,
            body: String(row.body ?? ''),
            contractId: row.contract_id != null ? Number(row.contract_id) : null,
            renderedHtml: String(row.rendered_html ?? ''),
            routes: routeRows.map((r) => ({
                id: Number(r.id),
                departmentId: Number(r.department_id),
                departmentName: String(r.dept_name ?? ''),
                fromDepartmentId: r.from_department_id != null ? Number(r.from_department_id) : null,
                fromDepartmentName: String(r.from_dept_name ?? ''),
                kind: String(r.kind ?? 'action'),
                status: normalizeRouteStatus(r.status),
                isRead: Number(r.is_read ?? 0) === 1,
                receivedAt: String(r.received_at ?? ''),
                actedAt: String(r.acted_at ?? ''),
            })),
            actions: actionRows.map((a) => ({
                id: Number(a.id),
                action: String(a.action),
                departmentId: a.department_id != null ? Number(a.department_id) : null,
                departmentName: String(a.department_name ?? ''),
                userId: a.user_id != null ? Number(a.user_id) : null,
                userName: String(a.user_name ?? ''),
                targetDepartmentIds: parseIdArray(a.target_department_ids_json),
                targetDepartmentNames: String(a.target_department_names ?? ''),
                note: String(a.note ?? ''),
                signatureData: String(a.signature_data ?? ''),
                createdAt: String(a.created_at ?? ''),
            })),
            attachments: attRows.map((a) => ({
                id: Number(a.id),
                departmentId: a.department_id != null ? Number(a.department_id) : null,
                fileName: String(a.file_name ?? ''),
                mimeType: String(a.mime_type ?? ''),
                sizeBytes: Number(a.size_bytes ?? 0),
                uploadedByName: String(a.uploaded_by_name ?? ''),
                createdAt: String(a.created_at ?? ''),
            })),
        };
    }
    async markRead(id, departmentId) {
        await this.db.run(`UPDATE correspondence_routes SET is_read = 1
       WHERE correspondence_id = ? AND department_id = ? AND status = 'pending' AND is_read = 0`, [id, departmentId]);
    }
    // ---------------------------------------------------------------- drafts
    async createDraft(actor, input) {
        return this.db.transaction(async (tx) => {
            const ts = nowIso();
            let renderedHtml = input.renderedHtml ?? '';
            const contractId = input.contractId && input.contractId > 0 ? input.contractId : null;
            if (contractId && !renderedHtml) {
                const cRow = await tx.get('SELECT rendered_html_snapshot FROM contracts WHERE id = ?', [contractId]);
                renderedHtml = String(cRow?.rendered_html_snapshot ?? '');
            }
            const row = await tx.get(`INSERT INTO correspondences
           (subject, body, priority, contract_id, rendered_html, from_department_id, created_by_user_id, created_by_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?) RETURNING id`, [
                input.subject,
                input.body,
                input.priority,
                contractId,
                renderedHtml,
                actor.departmentId,
                actor.userId,
                actor.userName,
                ts,
                ts,
            ]);
            const id = Number(row.id);
            await this.insertAction(tx, id, actor, 'create', [], '', '');
            return id;
        });
    }
    async updateDraft(id, actor, input) {
        const letter = await this.getLetterRow(this.db, id);
        if (!letter)
            throw new CorrespondenceError('not_found', 404);
        if (String(letter.status) !== 'draft' || Number(letter.from_department_id) !== actor.departmentId) {
            throw new CorrespondenceError('only_drafts_editable', 403);
        }
        await this.db.run('UPDATE correspondences SET subject = ?, body = ?, priority = ?, updated_at = ? WHERE id = ?', [input.subject, input.body, input.priority, nowIso(), id]);
    }
    async deleteDraft(id, actor) {
        const letter = await this.getLetterRow(this.db, id);
        if (!letter)
            throw new CorrespondenceError('not_found', 404);
        if (String(letter.status) !== 'draft' || Number(letter.from_department_id) !== actor.departmentId) {
            throw new CorrespondenceError('only_drafts_deletable', 403);
        }
        const files = await this.db.all('SELECT stored_name FROM correspondence_attachments WHERE correspondence_id = ?', [id]);
        await this.db.run('DELETE FROM correspondences WHERE id = ?', [id]);
        return files.map((f) => String(f.stored_name));
    }
    // ---------------------------------------------------------------- workflow
    async insertAction(tx, letterId, actor, action, targetIds, note, signature) {
        const names = targetIds.length > 0 ? await this.deptNames(tx, targetIds) : new Map();
        await tx.run(`INSERT INTO correspondence_actions
        (correspondence_id, action, department_id, department_name, user_id, user_name,
         target_department_ids_json, target_department_names, note, signature_data, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            letterId,
            action,
            actor.departmentId,
            actor.departmentName,
            actor.userId,
            actor.userName,
            JSON.stringify(targetIds),
            targetIds.map((t) => names.get(t) ?? `#${t}`).join('، '),
            note,
            signature,
            nowIso(),
        ]);
    }
    async createRoutes(tx, letterId, fromDepartmentId, targetIds, kind, note) {
        const pending = await tx.all(`SELECT department_id FROM correspondence_routes WHERE correspondence_id = ? AND status = 'pending'`, [letterId]);
        const already = new Set(pending.map((p) => Number(p.department_id)));
        const created = [];
        const ts = nowIso();
        for (const deptId of targetIds) {
            if (already.has(deptId))
                continue;
            await tx.run(`INSERT INTO correspondence_routes
          (correspondence_id, department_id, from_department_id, kind, status, note, is_read, received_at)
         VALUES (?, ?, ?, ?, 'pending', ?, 0, ?)`, [letterId, deptId, fromDepartmentId, kind, note, ts]);
            already.add(deptId);
            created.push(deptId);
        }
        return created;
    }
    async validateTargets(tx, rawTargets, actorDeptId) {
        const unique = Array.from(new Set(rawTargets.filter((n) => Number.isFinite(n) && n > 0)));
        const filtered = unique.filter((n) => n !== actorDeptId);
        if (filtered.length === 0)
            return [];
        const rows = await tx.all(`SELECT id FROM departments WHERE is_active = 1 AND id IN (${filtered.map(() => '?').join(',')})`, filtered);
        const valid = new Set(rows.map((r) => Number(r.id)));
        return filtered.filter((id) => valid.has(id));
    }
    async closeMyPendingRoutes(tx, letterId, actor, newStatus) {
        const mine = await tx.all(`SELECT id, from_department_id FROM correspondence_routes
       WHERE correspondence_id = ? AND department_id = ? AND status = 'pending'`, [letterId, actor.departmentId]);
        if (mine.length === 0)
            throw new CorrespondenceError('not_pending_in_your_department', 403);
        await tx.run(`UPDATE correspondence_routes SET status = ?, acted_at = ?, acted_by_user_id = ?, is_read = 1
       WHERE correspondence_id = ? AND department_id = ? AND status = 'pending'`, [newStatus, nowIso(), actor.userId, letterId, actor.departmentId]);
        return mine.map((m) => ({
            id: Number(m.id),
            fromDepartmentId: m.from_department_id != null ? Number(m.from_department_id) : null,
        }));
    }
    async refreshLetterStatus(tx, letterId) {
        const letter = await this.getLetterRow(tx, letterId);
        if (!letter || String(letter.status) !== 'open') {
            await tx.run('UPDATE correspondences SET updated_at = ? WHERE id = ?', [nowIso(), letterId]);
            return;
        }
        const pending = await tx.get(`SELECT COUNT(*) AS cnt FROM correspondence_routes WHERE correspondence_id = ? AND status = 'pending'`, [letterId]);
        if (Number(pending?.cnt ?? 0) === 0) {
            await tx.run(`UPDATE correspondences SET status = 'completed', closed_at = ?, updated_at = ? WHERE id = ?`, [nowIso(), nowIso(), letterId]);
        }
        else {
            await tx.run('UPDATE correspondences SET updated_at = ? WHERE id = ?', [nowIso(), letterId]);
        }
    }
    /**
     * Performs one workflow step. Returns the department ids that newly received the letter.
     */
    async performAction(letterId, actor, input) {
        const signature = input.sign ? await this.getSignature(actor.userId) : '';
        if (input.sign && !signature)
            throw new CorrespondenceError('no_signature');
        return this.db.transaction(async (tx) => {
            const letter = await this.getLetterRow(tx, letterId);
            if (!letter)
                throw new CorrespondenceError('not_found', 404);
            const status = normalizeLetterStatus(letter.status);
            const note = input.note.trim();
            switch (input.action) {
                case 'send': {
                    if (status !== 'draft')
                        throw new CorrespondenceError('already_sent');
                    if (Number(letter.from_department_id) !== actor.departmentId) {
                        throw new CorrespondenceError('forbidden', 403);
                    }
                    const targets = await this.validateTargets(tx, input.targetDepartmentIds, actor.departmentId);
                    if (targets.length === 0)
                        throw new CorrespondenceError('targets_required');
                    const year = new Date().getFullYear();
                    const seqRow = await tx.get(`SELECT MAX(ref_seq) AS mx FROM correspondences WHERE from_department_id = ? AND ref_year = ?`, [actor.departmentId, year]);
                    const seq = Number(seqRow?.mx ?? 0) + 1;
                    const refNo = `${actor.departmentCode || actor.departmentId}/${year}/${seq}`;
                    const ts = nowIso();
                    await tx.run(`UPDATE correspondences
             SET status = 'open', ref_no = ?, ref_year = ?, ref_seq = ?, sent_at = ?, updated_at = ?
             WHERE id = ?`, [refNo, year, seq, ts, ts, letterId]);
                    const created = await this.createRoutes(tx, letterId, actor.departmentId, targets, 'action', note);
                    await this.insertAction(tx, letterId, actor, 'send', targets, note, signature);
                    return created;
                }
                case 'forward':
                case 'approve': {
                    if (status !== 'open')
                        throw new CorrespondenceError('letter_closed');
                    if (input.action === 'approve' && !actor.isHead) {
                        throw new CorrespondenceError('head_required', 403);
                    }
                    let targets = await this.validateTargets(tx, input.targetDepartmentIds, actor.departmentId);
                    const closed = await this.closeMyPendingRoutes(tx, letterId, actor, 'forwarded');
                    if (targets.length === 0 && input.action === 'approve') {
                        // Approve without explicit target → send back (approved) to whoever sent it to us.
                        const back = closed.map((c) => c.fromDepartmentId).filter((v) => v != null);
                        targets = await this.validateTargets(tx, back, actor.departmentId);
                    }
                    if (targets.length === 0)
                        throw new CorrespondenceError('targets_required');
                    const created = await this.createRoutes(tx, letterId, actor.departmentId, targets, 'action', note);
                    await this.insertAction(tx, letterId, actor, input.action, targets, note, signature);
                    await this.refreshLetterStatus(tx, letterId);
                    return created;
                }
                case 'return': {
                    if (status !== 'open')
                        throw new CorrespondenceError('letter_closed');
                    const closed = await this.closeMyPendingRoutes(tx, letterId, actor, 'returned');
                    const back = closed.map((c) => c.fromDepartmentId).filter((v) => v != null);
                    const targets = await this.validateTargets(tx, back, actor.departmentId);
                    if (targets.length === 0)
                        throw new CorrespondenceError('no_return_target');
                    const created = await this.createRoutes(tx, letterId, actor.departmentId, targets, 'return', note);
                    await this.insertAction(tx, letterId, actor, 'return', targets, note, signature);
                    await this.refreshLetterStatus(tx, letterId);
                    return created;
                }
                case 'complete': {
                    if (status !== 'open')
                        throw new CorrespondenceError('letter_closed');
                    await this.closeMyPendingRoutes(tx, letterId, actor, 'completed');
                    await this.insertAction(tx, letterId, actor, 'complete', [], note, signature);
                    await this.refreshLetterStatus(tx, letterId);
                    return [];
                }
                case 'reject': {
                    if (status !== 'open')
                        throw new CorrespondenceError('letter_closed');
                    if (!actor.isHead)
                        throw new CorrespondenceError('head_required', 403);
                    await this.closeMyPendingRoutes(tx, letterId, actor, 'rejected');
                    const ts = nowIso();
                    await tx.run(`UPDATE correspondence_routes SET status = 'closed', acted_at = ?
             WHERE correspondence_id = ? AND status = 'pending'`, [ts, letterId]);
                    await tx.run(`UPDATE correspondences SET status = 'rejected', closed_at = ?, updated_at = ? WHERE id = ?`, [ts, ts, letterId]);
                    await this.insertAction(tx, letterId, actor, 'reject', [], note, signature);
                    return [];
                }
                case 'comment': {
                    if (!note)
                        throw new CorrespondenceError('note_required');
                    await this.insertAction(tx, letterId, actor, 'comment', [], note, signature);
                    await tx.run('UPDATE correspondences SET updated_at = ? WHERE id = ?', [nowIso(), letterId]);
                    return [];
                }
                default:
                    throw new CorrespondenceError('unknown_action');
            }
        });
    }
    // ---------------------------------------------------------------- attachments
    async addAttachment(letterId, actor, file) {
        const row = await this.db.get(`INSERT INTO correspondence_attachments
        (correspondence_id, department_id, file_name, stored_name, mime_type, size_bytes,
         uploaded_by_user_id, uploaded_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, [
            letterId,
            actor.departmentId,
            file.fileName,
            file.storedName,
            file.mimeType,
            file.sizeBytes,
            actor.userId,
            actor.userName,
            nowIso(),
        ]);
        await this.db.run('UPDATE correspondences SET updated_at = ? WHERE id = ?', [nowIso(), letterId]);
        return Number(row.id);
    }
    async getAttachment(attachmentId) {
        const r = await this.db.get('SELECT * FROM correspondence_attachments WHERE id = ?', [attachmentId]);
        if (!r)
            return undefined;
        return {
            id: Number(r.id),
            correspondenceId: Number(r.correspondence_id),
            departmentId: r.department_id != null ? Number(r.department_id) : null,
            fileName: String(r.file_name ?? ''),
            storedName: String(r.stored_name ?? ''),
            mimeType: String(r.mime_type ?? 'application/octet-stream'),
        };
    }
    async deleteAttachment(attachmentId) {
        await this.db.run('DELETE FROM correspondence_attachments WHERE id = ?', [attachmentId]);
    }
    async getLetterStatus(letterId) {
        const r = await this.getLetterRow(this.db, letterId);
        if (!r)
            return undefined;
        return {
            status: normalizeLetterStatus(r.status),
            fromDepartmentId: r.from_department_id != null ? Number(r.from_department_id) : null,
        };
    }
}
//# sourceMappingURL=correspondenceRepository.js.map