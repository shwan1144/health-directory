async function columnExists(db, table, column) {
    if (db.dialect === 'postgres') {
        const row = await db.get(`SELECT COUNT(*) AS cnt
       FROM information_schema.columns
       WHERE table_name = ? AND column_name = ?`, [table, column]);
        return Number(row?.cnt ?? 0) > 0;
    }
    const cols = await db.all(`PRAGMA table_info(${table})`);
    return cols.some((c) => c.name === column);
}
export async function initSchema(db) {
    const isPg = db.dialect === 'postgres';
    const idCol = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const statements = [
        `CREATE TABLE IF NOT EXISTS departments (
      id ${idCol},
      code TEXT NOT NULL UNIQUE,
      name_ckb TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      can_manage_employees INTEGER NOT NULL DEFAULT 0,
      has_private_licenses INTEGER NOT NULL DEFAULT 0,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS permission_definitions (
      id ${idCol},
      perm_key TEXT NOT NULL UNIQUE,
      label_ckb TEXT NOT NULL,
      label_en TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'custom',
      target_type TEXT NOT NULL DEFAULT 'none' CHECK(target_type IN ('none', 'entity', 'employee')),
      has_renewal INTEGER NOT NULL DEFAULT 0,
      allow_duplicate_renewal INTEGER NOT NULL DEFAULT 0,
      link_to_employee INTEGER NOT NULL DEFAULT 0,
      renewal_period_months INTEGER NOT NULL DEFAULT 0,
      expiry_warning_days INTEGER NOT NULL DEFAULT 30,
      entity_label_ckb TEXT NOT NULL DEFAULT '',
      entity_label_en TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 100,
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS variable_definitions (
      id ${idCol},
      department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL DEFAULT '',
      var_key TEXT NOT NULL,
      label TEXT NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('employee', 'entity', 'contract', 'global')),
      field_type TEXT NOT NULL CHECK(field_type IN ('text', 'date', 'number', 'multiline', 'dropdown', 'autoSequence')),
      options_json TEXT NOT NULL DEFAULT '[]',
      default_value TEXT NOT NULL DEFAULT '',
      is_required INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS employees (
      id ${idCol},
      employee_code TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS employee_values (
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      var_id INTEGER NOT NULL REFERENCES variable_definitions(id) ON DELETE CASCADE,
      value TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (employee_id, var_id)
    )`,
        `CREATE TABLE IF NOT EXISTS templates (
      id ${idCol},
      department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      file_path TEXT NOT NULL DEFAULT '',
      html_body TEXT NOT NULL DEFAULT '',
      header_html TEXT NOT NULL DEFAULT '',
      footer_html TEXT NOT NULL DEFAULT '',
      page_css TEXT NOT NULL DEFAULT '',
      detected_vars_json TEXT NOT NULL DEFAULT '[]',
      is_default INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS template_assets (
      id ${idCol},
      template_id INTEGER REFERENCES templates(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      url_path TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'image/png',
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS custom_fonts (
      id ${idCol},
      font_name TEXT NOT NULL UNIQUE,
      file_name TEXT NOT NULL,
      url_path TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS users (
      id ${idCol},
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'staff')),
      is_super_admin INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS user_departments (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      dept_role TEXT NOT NULL CHECK(dept_role IN ('dept_admin', 'staff')) DEFAULT 'staff',
      PRIMARY KEY (user_id, department_id)
    )`,
        `CREATE TABLE IF NOT EXISTS module_entities (
      id ${idCol},
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      license_number TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      owner_name TEXT NOT NULL DEFAULT '',
      director_name TEXT NOT NULL DEFAULT '',
      employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      specialty TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      issue_date TEXT NOT NULL DEFAULT '',
      expiry_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'suspended', 'closed')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS module_entity_values (
      entity_id INTEGER NOT NULL REFERENCES module_entities(id) ON DELETE CASCADE,
      var_id INTEGER NOT NULL REFERENCES variable_definitions(id) ON DELETE CASCADE,
      value TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (entity_id, var_id)
    )`,
        `CREATE TABLE IF NOT EXISTS module_renewals (
      id ${idCol},
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      target_type TEXT NOT NULL CHECK(target_type IN ('entity', 'employee')),
      target_id INTEGER NOT NULL,
      template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      renewal_year INTEGER NOT NULL,
      renewal_number TEXT NOT NULL DEFAULT '',
      renewal_date TEXT NOT NULL DEFAULT '',
      valid_from TEXT NOT NULL DEFAULT '',
      valid_until TEXT NOT NULL DEFAULT '',
      fee_amount TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      docx_path TEXT NOT NULL DEFAULT '',
      rendered_html_snapshot TEXT NOT NULL DEFAULT '',
      resolved_values_json TEXT NOT NULL DEFAULT '{}',
      enforce_unique_year INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS contracts (
      id ${idCol},
      department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
      employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL DEFAULT '',
      entity_id INTEGER REFERENCES module_entities(id) ON DELETE SET NULL,
      target_name TEXT NOT NULL DEFAULT '',
      template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      batch_id TEXT NOT NULL DEFAULT '',
      contract_year INTEGER NOT NULL,
      contract_number TEXT NOT NULL DEFAULT '',
      contract_date TEXT NOT NULL DEFAULT '',
      docx_path TEXT NOT NULL DEFAULT '',
      rendered_html_snapshot TEXT NOT NULL DEFAULT '',
      resolved_values_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'generated',
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS contract_values (
      contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      var_id INTEGER NOT NULL REFERENCES variable_definitions(id) ON DELETE CASCADE,
      value TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (contract_id, var_id)
    )`,
        `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    )`,
        `CREATE TABLE IF NOT EXISTS audit_logs (
      id ${idCol},
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      username TEXT NOT NULL DEFAULT '',
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS private_labs (
      id ${idCol},
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      license_number TEXT NOT NULL DEFAULT '',
      lab_name TEXT NOT NULL,
      owner_name TEXT NOT NULL DEFAULT '',
      director_name TEXT NOT NULL DEFAULT '',
      employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      specialty TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      issue_date TEXT NOT NULL DEFAULT '',
      expiry_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'suspended', 'closed')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS lab_license_renewals (
      id ${idCol},
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      lab_id INTEGER NOT NULL REFERENCES private_labs(id) ON DELETE CASCADE,
      template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      renewal_year INTEGER NOT NULL,
      renewal_number TEXT NOT NULL DEFAULT '',
      renewal_date TEXT NOT NULL DEFAULT '',
      valid_from TEXT NOT NULL DEFAULT '',
      valid_until TEXT NOT NULL DEFAULT '',
      fee_amount TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      docx_path TEXT NOT NULL DEFAULT '',
      rendered_html_snapshot TEXT NOT NULL DEFAULT '',
      resolved_values_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    )`,
        `CREATE INDEX IF NOT EXISTS idx_module_entities_dept_mod ON module_entities(department_id, module_key)`,
        `CREATE INDEX IF NOT EXISTS idx_module_renewals_dept_mod_year ON module_renewals(department_id, module_key, renewal_year)`,
        `CREATE INDEX IF NOT EXISTS idx_module_renewals_target ON module_renewals(target_type, target_id)`,
        `CREATE INDEX IF NOT EXISTS idx_private_labs_dept ON private_labs(department_id)`,
        `CREATE INDEX IF NOT EXISTS idx_lab_renewals_dept_year ON lab_license_renewals(department_id, renewal_year)`,
        `CREATE INDEX IF NOT EXISTS idx_lab_renewals_lab ON lab_license_renewals(lab_id)`,
        `CREATE INDEX IF NOT EXISTS idx_contracts_year ON contracts(contract_year)`,
        `CREATE INDEX IF NOT EXISTS idx_contracts_employee ON contracts(employee_id)`,
        `CREATE INDEX IF NOT EXISTS idx_contracts_batch ON contracts(batch_id)`,
        `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at)`,
        // ---------------- Electronic Correspondence (هاتوچۆی نووسراو) ----------------
        `CREATE TABLE IF NOT EXISTS correspondences (
      id ${idCol},
      ref_no TEXT NOT NULL DEFAULT '',
      ref_year INTEGER NOT NULL DEFAULT 0,
      ref_seq INTEGER NOT NULL DEFAULT 0,
      subject TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal',
      contract_id INTEGER REFERENCES contracts(id) ON DELETE SET NULL,
      rendered_html TEXT NOT NULL DEFAULT '',
      from_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      sent_at TEXT NOT NULL DEFAULT '',
      closed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS correspondence_routes (
      id ${idCol},
      correspondence_id INTEGER NOT NULL REFERENCES correspondences(id) ON DELETE CASCADE,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      from_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      kind TEXT NOT NULL DEFAULT 'action',
      status TEXT NOT NULL DEFAULT 'pending',
      note TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      received_at TEXT NOT NULL,
      acted_at TEXT NOT NULL DEFAULT '',
      acted_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
    )`,
        `CREATE TABLE IF NOT EXISTS correspondence_actions (
      id ${idCol},
      correspondence_id INTEGER NOT NULL REFERENCES correspondences(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      department_name TEXT NOT NULL DEFAULT '',
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_name TEXT NOT NULL DEFAULT '',
      target_department_ids_json TEXT NOT NULL DEFAULT '[]',
      target_department_names TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      signature_data TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS correspondence_attachments (
      id ${idCol},
      correspondence_id INTEGER NOT NULL REFERENCES correspondences(id) ON DELETE CASCADE,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      uploaded_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`,
        `CREATE TABLE IF NOT EXISTS user_signatures (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      signature_data TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    )`,
        `CREATE INDEX IF NOT EXISTS idx_corr_from_status ON correspondences(from_department_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_corr_routes_dept_status ON correspondence_routes(department_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_corr_routes_corr ON correspondence_routes(correspondence_id)`,
        `CREATE INDEX IF NOT EXISTS idx_corr_actions_corr ON correspondence_actions(correspondence_id)`,
        `CREATE INDEX IF NOT EXISTS idx_corr_actions_dept ON correspondence_actions(department_id)`,
        `CREATE INDEX IF NOT EXISTS idx_corr_attach_corr ON correspondence_attachments(correspondence_id)`,
    ];
    for (const stmt of statements) {
        await db.exec(stmt);
    }
    // Upgrade existing v1 tables seamlessly (adds department_id & is_super_admin without data loss)
    await runAdditiveUpgrades(db);
    // Create composite unique index on variable_definitions(COALESCE(department_id, 0), module_key, var_key)
    await db.exec('DROP INDEX IF EXISTS idx_var_dept_key');
    await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_var_dept_mod_key ON variable_definitions(COALESCE(department_id, 0), module_key, var_key)`);
    await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_module_renewals_unique_year_enforced
     ON module_renewals(department_id, module_key, target_type, target_id, renewal_year)
     WHERE enforce_unique_year = 1`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_contracts_dept_year ON contracts(department_id, contract_year)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_templates_dept ON templates(department_id)`);
    await seedDefaultsIfEmpty(db);
}
async function runAdditiveUpgrades(db) {
    if (!(await columnExists(db, 'permission_definitions', 'target_type'))) {
        await db.exec("ALTER TABLE permission_definitions ADD COLUMN target_type TEXT NOT NULL DEFAULT 'none'");
    }
    if (!(await columnExists(db, 'permission_definitions', 'renewal_period_months'))) {
        await db.exec('ALTER TABLE permission_definitions ADD COLUMN renewal_period_months INTEGER NOT NULL DEFAULT 0');
    }
    if (!(await columnExists(db, 'permission_definitions', 'expiry_warning_days'))) {
        await db.exec('ALTER TABLE permission_definitions ADD COLUMN expiry_warning_days INTEGER NOT NULL DEFAULT 30');
    }
    if (!(await columnExists(db, 'permission_definitions', 'entity_label_ckb'))) {
        await db.exec("ALTER TABLE permission_definitions ADD COLUMN entity_label_ckb TEXT NOT NULL DEFAULT ''");
    }
    if (!(await columnExists(db, 'permission_definitions', 'entity_label_en'))) {
        await db.exec("ALTER TABLE permission_definitions ADD COLUMN entity_label_en TEXT NOT NULL DEFAULT ''");
    }
    if (!(await columnExists(db, 'permission_definitions', 'has_renewal'))) {
        await db.exec('ALTER TABLE permission_definitions ADD COLUMN has_renewal INTEGER NOT NULL DEFAULT 0');
        await db.exec("UPDATE permission_definitions SET has_renewal = 1 WHERE target_type IN ('entity', 'employee')");
    }
    if (!(await columnExists(db, 'permission_definitions', 'allow_duplicate_renewal'))) {
        await db.exec('ALTER TABLE permission_definitions ADD COLUMN allow_duplicate_renewal INTEGER NOT NULL DEFAULT 0');
    }
    if (!(await columnExists(db, 'permission_definitions', 'link_to_employee'))) {
        await db.exec('ALTER TABLE permission_definitions ADD COLUMN link_to_employee INTEGER NOT NULL DEFAULT 0');
        await db.exec("UPDATE permission_definitions SET link_to_employee = 1 WHERE perm_key = 'licenses.private_labs'");
    }
    if (!(await columnExists(db, 'templates', 'module_key'))) {
        await db.exec("ALTER TABLE templates ADD COLUMN module_key TEXT NOT NULL DEFAULT ''");
    }
    if (!(await columnExists(db, 'module_renewals', 'enforce_unique_year'))) {
        await db.exec('ALTER TABLE module_renewals ADD COLUMN enforce_unique_year INTEGER NOT NULL DEFAULT 1');
        await db.exec('DROP INDEX IF EXISTS idx_module_renewals_unique_year');
    }
    if (!(await columnExists(db, 'departments', 'has_private_licenses'))) {
        await db.exec('ALTER TABLE departments ADD COLUMN has_private_licenses INTEGER NOT NULL DEFAULT 0');
    }
    if (!(await columnExists(db, 'departments', 'permissions_json'))) {
        await db.exec("ALTER TABLE departments ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!(await columnExists(db, 'users', 'is_super_admin'))) {
        await db.exec('ALTER TABLE users ADD COLUMN is_super_admin INTEGER NOT NULL DEFAULT 0');
    }
    if (!(await columnExists(db, 'templates', 'department_id'))) {
        await db.exec('ALTER TABLE templates ADD COLUMN department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE');
    }
    if (!(await columnExists(db, 'contracts', 'department_id'))) {
        await db.exec('ALTER TABLE contracts ADD COLUMN department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE');
    }
    if (!(await columnExists(db, 'contracts', 'entity_id'))) {
        if (db.dialect === 'sqlite') {
            // Recreate contracts table in SQLite so employee_id becomes nullable for
            // facility/entity documents (e.g. Private Lab / Pharmacy documents)
            await db.exec('PRAGMA foreign_keys = OFF');
            try {
                await db.exec(`
          CREATE TABLE contracts_v2 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
            employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
            module_key TEXT NOT NULL DEFAULT '',
            entity_id INTEGER REFERENCES module_entities(id) ON DELETE SET NULL,
            target_name TEXT NOT NULL DEFAULT '',
            template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
            created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            batch_id TEXT NOT NULL DEFAULT '',
            contract_year INTEGER NOT NULL,
            contract_number TEXT NOT NULL DEFAULT '',
            contract_date TEXT NOT NULL DEFAULT '',
            docx_path TEXT NOT NULL DEFAULT '',
            rendered_html_snapshot TEXT NOT NULL DEFAULT '',
            resolved_values_json TEXT NOT NULL DEFAULT '{}',
            status TEXT NOT NULL DEFAULT 'generated',
            created_at TEXT NOT NULL
          );
          INSERT INTO contracts_v2
            (id, department_id, employee_id, module_key, entity_id, target_name, template_id,
             created_by_user_id, batch_id, contract_year, contract_number, contract_date,
             docx_path, rendered_html_snapshot, resolved_values_json, status, created_at)
          SELECT id, department_id, employee_id, '', NULL, '', template_id,
             created_by_user_id, batch_id, contract_year, contract_number, contract_date,
             docx_path, rendered_html_snapshot, resolved_values_json, status, created_at
          FROM contracts;
          DROP TABLE contracts;
          ALTER TABLE contracts_v2 RENAME TO contracts;
        `);
            }
            finally {
                await db.exec('PRAGMA foreign_keys = ON');
            }
        }
        else {
            await db.exec('ALTER TABLE contracts ALTER COLUMN employee_id DROP NOT NULL');
            await db.exec("ALTER TABLE contracts ADD COLUMN module_key TEXT NOT NULL DEFAULT ''");
            await db.exec('ALTER TABLE contracts ADD COLUMN entity_id INTEGER REFERENCES module_entities(id) ON DELETE SET NULL');
            await db.exec("ALTER TABLE contracts ADD COLUMN target_name TEXT NOT NULL DEFAULT ''");
        }
    }
    if (!(await columnExists(db, 'variable_definitions', 'department_id'))) {
        if (db.dialect === 'sqlite') {
            // Recreate variable_definitions in SQLite to drop the old global UNIQUE(var_key)
            // so different departments can each have their own key "1" / "2" cleanly!
            await db.exec('PRAGMA foreign_keys = OFF');
            try {
                await db.exec(`
          CREATE TABLE variable_definitions_v2 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
            var_key TEXT NOT NULL,
            label TEXT NOT NULL,
            scope TEXT NOT NULL CHECK(scope IN ('employee', 'contract', 'global')),
            field_type TEXT NOT NULL CHECK(field_type IN ('text', 'date', 'number', 'multiline', 'dropdown', 'autoSequence')),
            options_json TEXT NOT NULL DEFAULT '[]',
            default_value TEXT NOT NULL DEFAULT '',
            is_required INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
          );
          INSERT INTO variable_definitions_v2
            (id, department_id, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
          SELECT id, NULL, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at
          FROM variable_definitions;
          DROP TABLE variable_definitions;
          ALTER TABLE variable_definitions_v2 RENAME TO variable_definitions;
        `);
            }
            finally {
                await db.exec('PRAGMA foreign_keys = ON');
            }
        }
        else {
            await db.exec('ALTER TABLE variable_definitions ADD COLUMN department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE');
            await db.exec('ALTER TABLE variable_definitions DROP CONSTRAINT IF EXISTS variable_definitions_var_key_key');
        }
    }
    if (!(await columnExists(db, 'variable_definitions', 'module_key'))) {
        if (db.dialect === 'sqlite') {
            await db.exec('PRAGMA foreign_keys = OFF');
            try {
                await db.exec('DROP INDEX IF EXISTS idx_var_dept_key');
                await db.exec(`
          CREATE TABLE variable_definitions_v3 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
            module_key TEXT NOT NULL DEFAULT '',
            var_key TEXT NOT NULL,
            label TEXT NOT NULL,
            scope TEXT NOT NULL CHECK(scope IN ('employee', 'entity', 'contract', 'global')),
            field_type TEXT NOT NULL CHECK(field_type IN ('text', 'date', 'number', 'multiline', 'dropdown', 'autoSequence')),
            options_json TEXT NOT NULL DEFAULT '[]',
            default_value TEXT NOT NULL DEFAULT '',
            is_required INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
          );
          INSERT INTO variable_definitions_v3
            (id, department_id, module_key, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
          SELECT id, department_id, '', var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at
          FROM variable_definitions;
          DROP TABLE variable_definitions;
          ALTER TABLE variable_definitions_v3 RENAME TO variable_definitions;
        `);
            }
            finally {
                await db.exec('PRAGMA foreign_keys = ON');
            }
        }
        else {
            await db.exec("ALTER TABLE variable_definitions ADD COLUMN module_key TEXT NOT NULL DEFAULT ''");
            await db.exec('ALTER TABLE variable_definitions DROP CONSTRAINT IF EXISTS variable_definitions_scope_check');
            await db.exec("ALTER TABLE variable_definitions ADD CONSTRAINT variable_definitions_scope_check CHECK(scope IN ('employee', 'entity', 'contract', 'global'))");
        }
    }
    // One-time seamless migration of legacy private_labs & lab_license_renewals into generic module tables
    const modEntCnt = await db.get('SELECT COUNT(*) AS cnt FROM module_entities');
    const legacyLabCnt = await db.get('SELECT COUNT(*) AS cnt FROM private_labs');
    if (Number(modEntCnt?.cnt ?? 0) === 0 && Number(legacyLabCnt?.cnt ?? 0) > 0) {
        const legacyLabs = await db.all('SELECT * FROM private_labs ORDER BY id ASC');
        const idMap = new Map();
        for (const l of legacyLabs) {
            const inserted = await db.get(`INSERT INTO module_entities
          (department_id, module_key, license_number, name, owner_name, director_name, employee_id,
           specialty, address, phone, issue_date, expiry_date, status, notes, created_at, updated_at)
         VALUES (?, 'licenses.private_labs', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, [
                Number(l.department_id),
                String(l.license_number ?? ''),
                String(l.lab_name ?? ''),
                String(l.owner_name ?? ''),
                String(l.director_name ?? ''),
                l.employee_id != null ? Number(l.employee_id) : null,
                String(l.specialty ?? ''),
                String(l.address ?? ''),
                String(l.phone ?? ''),
                String(l.issue_date ?? ''),
                String(l.expiry_date ?? ''),
                String(l.status ?? 'active'),
                String(l.notes ?? ''),
                String(l.created_at ?? new Date().toISOString()),
                String(l.updated_at ?? new Date().toISOString()),
            ]);
            idMap.set(Number(l.id), Number(inserted.id));
        }
        // Migrate renewals keeping only the latest renewal per (department_id, lab_id, renewal_year)
        // so the strict yearly unique constraint is satisfied cleanly
        const legacyRenewals = await db.all('SELECT * FROM lab_license_renewals ORDER BY id DESC');
        const seenKeys = new Set();
        for (const r of legacyRenewals) {
            const newEntityId = idMap.get(Number(r.lab_id));
            if (!newEntityId)
                continue;
            const key = `${r.department_id}:${newEntityId}:${r.renewal_year}`;
            if (seenKeys.has(key))
                continue;
            seenKeys.add(key);
            await db.run(`INSERT INTO module_renewals
          (department_id, module_key, target_type, target_id, template_id, created_by_user_id,
           renewal_year, renewal_number, renewal_date, valid_from, valid_until, fee_amount, notes,
           docx_path, rendered_html_snapshot, resolved_values_json, created_at)
         VALUES (?, 'licenses.private_labs', 'entity', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                Number(r.department_id),
                newEntityId,
                r.template_id != null ? Number(r.template_id) : null,
                r.created_by_user_id != null ? Number(r.created_by_user_id) : null,
                Number(r.renewal_year),
                String(r.renewal_number ?? ''),
                String(r.renewal_date ?? ''),
                String(r.valid_from ?? ''),
                String(r.valid_until ?? ''),
                String(r.fee_amount ?? ''),
                String(r.notes ?? ''),
                String(r.docx_path ?? ''),
                String(r.rendered_html_snapshot ?? ''),
                String(r.resolved_values_json ?? '{}'),
                String(r.created_at ?? new Date().toISOString()),
            ]);
        }
    }
    if (!(await columnExists(db, 'correspondences', 'contract_id'))) {
        await db.exec('ALTER TABLE correspondences ADD COLUMN contract_id INTEGER REFERENCES contracts(id) ON DELETE SET NULL');
    }
    if (!(await columnExists(db, 'correspondences', 'rendered_html'))) {
        await db.exec("ALTER TABLE correspondences ADD COLUMN rendered_html TEXT NOT NULL DEFAULT ''");
    }
}
async function seedDefaultsIfEmpty(db) {
    const now = new Date().toISOString();
    const year = new Date().getFullYear();
    // 0. Seed built-in dynamic permission & renewal module definitions (Super Admin can add unlimited custom ones!)
    const builtInPerms = [
        {
            perm_key: 'documents.orders',
            label_ckb: 'دروستکردنی فەرمان و نووسراو (کارمەند، شوێن/تاقیگە، یان فەرمانی گشتی)',
            label_en: 'Issue Orders & Official Documents (Employee, Entity & General)',
            description: 'Enables the Orders / New Document module for this department (supports Employee, Lab/Facility, and General official orders).',
            category: 'core',
            target_type: 'none',
            renewal_period_months: 0,
            expiry_warning_days: 30,
            entity_label_ckb: '',
            entity_label_en: '',
            is_system: 1,
            sort_order: 5,
        },
        {
            perm_key: 'employees.manage',
            label_ckb: 'ڕێگەپێدان بە زیادکردن و دەستکاریکردنی پرۆفایلی کارمەندانی هاوبەش',
            label_en: 'Create & Edit Shared Employee Profiles',
            description: 'Allows this department to add, edit, and delete shared directorate employees.',
            category: 'core',
            target_type: 'none',
            renewal_period_months: 0,
            expiry_warning_days: 30,
            entity_label_ckb: '',
            entity_label_en: '',
            is_system: 1,
            sort_order: 10,
        },
        {
            perm_key: 'licenses.private_labs',
            label_ckb: 'تۆمارکردن و نوێکردنەوەی مۆڵەتی ساڵانەی تاقیگە ئەهلییەکان',
            label_en: 'Private Lab Licenses & Yearly Renewal',
            description: 'Enables the Private Lab License Registry and yearly certificate renewals.',
            category: 'module',
            target_type: 'entity',
            has_renewal: 1,
            allow_duplicate_renewal: 0,
            link_to_employee: 1,
            renewal_period_months: 12,
            expiry_warning_days: 30,
            entity_label_ckb: 'تاقیگەی ئەهلی',
            entity_label_en: 'Private Lab',
            is_system: 1,
            sort_order: 20,
        },
        {
            perm_key: 'renewals.employee_yearly',
            label_ckb: 'نوێکردنەوەی ساڵانەی کارمەندان (گرێبەست و مۆڵەت)',
            label_en: 'Employee Yearly Renewal & Expiry',
            description: 'Tracks yearly renewal & expiry countdown per employee with strict duplicate blocking.',
            category: 'module',
            target_type: 'employee',
            has_renewal: 1,
            allow_duplicate_renewal: 0,
            link_to_employee: 0,
            renewal_period_months: 12,
            expiry_warning_days: 30,
            entity_label_ckb: 'کارمەند',
            entity_label_en: 'Employee',
            is_system: 1,
            sort_order: 25,
        },
        {
            perm_key: 'documents.batch_print',
            label_ckb: 'دروستکردن و چاپکردنی بەکۆمەڵی گرێبەست و نووسراو',
            label_en: 'Batch Document Generation & Printing',
            description: 'Enables multi-employee batch generation and 1-click batch A4 printing.',
            category: 'core',
            target_type: 'none',
            renewal_period_months: 0,
            expiry_warning_days: 30,
            entity_label_ckb: '',
            entity_label_en: '',
            is_system: 1,
            sort_order: 30,
        },
        {
            perm_key: 'templates.manage',
            label_ckb: 'دەستکاریکردنی قاڵب و گۆڕاوەکانی بەش (سەرۆکی بەش)',
            label_en: 'Manage Department Templates & Variables',
            description: 'Allows Department Heads to customize Word/A4 templates and department variables.',
            category: 'core',
            target_type: 'none',
            renewal_period_months: 0,
            expiry_warning_days: 30,
            entity_label_ckb: '',
            entity_label_en: '',
            is_system: 1,
            sort_order: 40,
        },
    ];
    for (const p of builtInPerms) {
        const exists = await db.get('SELECT id, target_type, renewal_period_months FROM permission_definitions WHERE perm_key = ?', [p.perm_key]);
        if (!exists) {
            await db.run(`INSERT INTO permission_definitions
          (perm_key, label_ckb, label_en, description, category, target_type, has_renewal, allow_duplicate_renewal, link_to_employee,
           renewal_period_months, expiry_warning_days, entity_label_ckb, entity_label_en, is_system, is_active, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`, [
                p.perm_key,
                p.label_ckb,
                p.label_en,
                p.description,
                p.category,
                p.target_type,
                p.has_renewal ?? 0,
                p.allow_duplicate_renewal ?? 0,
                p.link_to_employee ?? 0,
                p.renewal_period_months,
                p.expiry_warning_days,
                p.entity_label_ckb,
                p.entity_label_en,
                p.is_system,
                p.sort_order,
                now,
            ]);
        }
        else if (p.target_type !== 'none' &&
            (exists.target_type === 'none' || Number(exists.renewal_period_months ?? 0) === 0)) {
            // Backfill renewal metadata on existing built-in module permission after upgrade
            await db.run(`UPDATE permission_definitions
         SET target_type = ?, has_renewal = ?, renewal_period_months = ?, expiry_warning_days = ?,
             entity_label_ckb = ?, entity_label_en = ?
         WHERE id = ?`, [
                p.target_type,
                p.has_renewal ?? 1,
                p.renewal_period_months,
                p.expiry_warning_days,
                p.entity_label_ckb,
                p.entity_label_en,
                exists.id,
            ]);
        }
    }
    // 1. Ensure default Directorate base departments exist:
    //    Dept #1: Contracts Department (can manage shared employees)
    //    Dept #2: Laboratory Department (read-only shared employees + Private Lab License Registry)
    let defaultDept = await db.get("SELECT id FROM departments WHERE code = 'CONTRACT' LIMIT 1");
    if (!defaultDept) {
        defaultDept = await db.get('SELECT id FROM departments ORDER BY id ASC LIMIT 1');
    }
    if (!defaultDept) {
        defaultDept = await db.get(`INSERT INTO departments
        (code, name_ckb, name_en, description, can_manage_employees, has_private_licenses, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 0, 1, ?, ?) RETURNING id`, [
            'CONTRACT',
            'بەشی گرێبەستە گشتییەکان',
            'Contracts Department',
            'گرێبەست و نوێکردنەوەی ساڵانەی کارمەندان',
            now,
            now,
        ]);
    }
    const defaultDeptId = Number(defaultDept.id);
    const labDept = await db.get("SELECT id FROM departments WHERE code = 'LAB' LIMIT 1");
    if (!labDept) {
        const createdLab = await db.get(`INSERT INTO departments
        (code, name_ckb, name_en, description, can_manage_employees, has_private_licenses, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, 1, 1, ?, ?) RETURNING id`, [
            'LAB',
            'بەشی تاقیگەکان',
            'Laboratory Department',
            'نووسراوی کارمەندانی تاقیگە و تۆمارکردن و نوێکردنەوەی مۆڵەتی ساڵانەی تاقیگە ئەهلییەکان',
            now,
            now,
        ]);
        const labDeptId = Number(createdLab.id);
        const labStarterVars = [
            { var_key: 'ژمارەی_نووسراو', label: 'ژمارەی نووسراو', scope: 'contract', field_type: 'autoSequence', default_value: '', is_required: 1, sort_order: 10 },
            { var_key: 'بەرواری_نووسراو', label: 'بەرواری نووسراو', scope: 'contract', field_type: 'date', default_value: '@TODAY', is_required: 1, sort_order: 20 },
            { var_key: 'بابەت', label: 'بابەتی نووسراو / فەرمان', scope: 'contract', field_type: 'text', default_value: '', is_required: 0, sort_order: 30 },
            { var_key: 'سەرۆکی_بەشی_تاقیگەکان', label: 'سەرۆکی بەشی تاقیگەکان', scope: 'global', field_type: 'text', default_value: '', is_required: 0, sort_order: 10 },
            { var_key: 'بەڕێوەبەری_گشتی', label: 'بەڕێوەبەری گشتی تەندروستی گەرمیان', scope: 'global', field_type: 'text', default_value: '', is_required: 0, sort_order: 20 },
        ];
        for (const v of labStarterVars) {
            await db.run(`INSERT INTO variable_definitions
          (department_id, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?, 1, ?)`, [
                v.scope === 'global' ? null : labDeptId,
                v.var_key,
                v.label,
                v.scope,
                v.field_type,
                v.default_value,
                v.is_required,
                v.sort_order,
                now,
            ]);
        }
        // Seed a clean starter A4 Kurdish RTL Private Lab License Renewal certificate template for Lab Dept
        const labLicenseHtml = `<div dir="rtl" style="text-align: center; margin-bottom: 12px;">
  <p style="font-size: 15pt; font-weight: bold;">حکومەتی هەرێمی کوردستان — وەزارەتی تەندروستی</p>
  <p style="font-size: 14pt; font-weight: bold;">بەڕێوەبەرایەتی گشتی تەندروستی گەرمیان — بەشی تاقیگەکان</p>
  <p style="font-size: 16pt; font-weight: bold; color: #002060; margin-top: 8px;">مۆڵەتی کارکردن و نوێکردنەوەی ساڵانەی تاقیگەی ئەهلی</p>
</div>
<hr style="border: 0; border-top: 2px dashed #111827; margin: 8px 0 12px 0;" />
<div dir="rtl" style="display: flex; justify-content: space-between; margin-bottom: 14px; font-weight: bold;">
  <span>ژمارەی نوێکردنەوە: «ژمارەی_نوێکردنەوە»</span>
  <span>بەروار: «بەرواری_نوێکردنەوە»</span>
</div>
<p dir="rtl">بەپێی ڕێنماییەکانی وەزارەتی تەندروستی و پشکنینی لێژنەی بەشی تاقیگەکان، ڕەزامەندی درا لەسەر نوێکردنەوەی مۆڵەتی کارکردنی تاقیگەی خوارەوە بۆ ساڵی (<strong>«ساڵی_نوێکردنەوە»</strong>):</p>
<p dir="rtl"><strong>ناوی تاقیگە:</strong> «ناوی_تاقیگە»</p>
<p dir="rtl"><strong>ژمارەی مۆڵەت:</strong> «ژمارەی_مۆڵەت»</p>
<p dir="rtl"><strong>خاوەن مۆڵەت:</strong> «ناوی_خاوەن_تاقیگە»</p>
<p dir="rtl"><strong>بەڕێوەبەری هونەری تاقیگە:</strong> «بەڕێوەبەری_تاقیگە»</p>
<p dir="rtl"><strong>بواری پسپۆری تاقیگە:</strong> «بواری_تاقیگە»</p>
<p dir="rtl"><strong>ناونیشان:</strong> «ناونیشان» &emsp; | &emsp; <strong>ژمارەی مۆبایل:</strong> «ژمارەی_مۆبایل»</p>
<p dir="rtl"><strong>ماوەی کارایی مۆڵەت:</strong> لە <strong>«بەرواری_دەستپێکردن»</strong> تا <strong>«بەرواری_بەسەرچوون»</strong></p>
<div dir="rtl" style="display: flex; justify-content: space-around; margin-top: 56px; text-align: center; font-weight: bold; color: #002060;">
  <div><p>سەرۆکی بەشی تاقیگەکان</p><p>«سەرۆکی_بەشی_تاقیگەکان»</p></div>
  <div><p>بەڕێوەبەری گشتی تەندروستی گەرمیان</p><p>«بەڕێوەبەری_گشتی»</p></div>
</div>`;
        await db.run(`INSERT INTO templates
        (department_id, module_key, name, file_path, html_body, header_html, footer_html, page_css, detected_vars_json, is_default, version, created_at, updated_at)
       VALUES (?, 'licenses.private_labs', ?, '', ?, '', '', '', ?, 1, 1, ?, ?)`, [
            labDeptId,
            'مۆڵەتی ساڵانەی تاقیگەی ئەهلی',
            labLicenseHtml,
            JSON.stringify([
                'ژمارەی_نوێکردنەوە',
                'بەرواری_نوێکردنەوە',
                'ساڵی_نوێکردنەوە',
                'ناوی_تاقیگە',
                'ژمارەی_مۆڵەت',
                'ناوی_خاوەن_تاقیگە',
                'بەڕێوەبەری_تاقیگە',
                'بواری_تاقیگە',
                'ناونیشان',
                'ژمارەی_مۆبایل',
                'بەرواری_دەستپێکردن',
                'بەرواری_بەسەرچوون',
                'سەرۆکی_بەشی_تاقیگەکان',
                'بەڕێوەبەری_گشتی',
            ]),
            now,
            now,
        ]);
    }
    // Backfill permissions_json for any department still having empty '[]'
    const allDepts = await db.all('SELECT id, can_manage_employees, has_private_licenses, permissions_json FROM departments');
    for (const d of allDepts) {
        let parsed = [];
        try {
            parsed = JSON.parse(d.permissions_json || '[]');
        }
        catch {
            parsed = [];
        }
        if (!Array.isArray(parsed) || parsed.length === 0) {
            const perms = ['documents.orders', 'documents.batch_print', 'templates.manage'];
            if (Number(d.can_manage_employees) === 1)
                perms.unshift('employees.manage');
            if (Number(d.has_private_licenses) === 1)
                perms.push('licenses.private_labs');
            await db.run('UPDATE departments SET permissions_json = ? WHERE id = ?', [
                JSON.stringify(perms),
                d.id,
            ]);
        }
    }
    // One-time upgrade: enable built-in 'documents.orders' on all existing departments so every department can issue orders immediately
    const ordersBackfilled = await db.get("SELECT value FROM app_settings WHERE key = 'orders_perm_backfilled'");
    if (!ordersBackfilled) {
        const existingDepts = await db.all('SELECT id, permissions_json FROM departments');
        for (const d of existingDepts) {
            let parsed = [];
            try {
                parsed = JSON.parse(d.permissions_json || '[]');
            }
            catch {
                parsed = [];
            }
            if (!Array.isArray(parsed))
                parsed = [];
            if (!parsed.includes('documents.orders')) {
                parsed.unshift('documents.orders');
                await db.run('UPDATE departments SET permissions_json = ? WHERE id = ?', [
                    JSON.stringify(parsed),
                    d.id,
                ]);
            }
        }
        await db.run("INSERT INTO app_settings (key, value) VALUES ('orders_perm_backfilled', '1')");
    }
    // One-time upgrade: convert Private Labs module fields into dynamic 'entity' variables + module_entity_values
    const labVarsBackfilled = await db.get("SELECT value FROM app_settings WHERE key = 'private_labs_dynamic_vars_v1'");
    if (!labVarsBackfilled) {
        const deptsForLabs = await db.all('SELECT id, has_private_licenses, permissions_json FROM departments');
        const labEntityVars = [
            { var_key: 'ناوی_خاوەن_تاقیگە', label: 'خاوەن مۆڵەت', field_type: 'text', sort_order: 10, legacyCol: 'owner_name' },
            { var_key: 'بەڕێوەبەری_تاقیگە', label: 'بەڕێوەبەری هونەری تاقیگە', field_type: 'text', sort_order: 20, legacyCol: 'director_name' },
            { var_key: 'بواری_تاقیگە', label: 'بواری تاقیگە', field_type: 'text', sort_order: 30, legacyCol: 'specialty' },
            { var_key: 'ناونیشان', label: 'ناونیشان / شوێن', field_type: 'text', sort_order: 40, legacyCol: 'address' },
            { var_key: 'ژمارەی_مۆبایل', label: 'ژمارەی مۆبایل', field_type: 'text', sort_order: 50, legacyCol: 'phone' },
        ];
        for (const d of deptsForLabs) {
            let perms = [];
            try {
                perms = JSON.parse(d.permissions_json || '[]');
            }
            catch {
                perms = [];
            }
            if (!perms.includes('licenses.private_labs') && Number(d.has_private_licenses) !== 1) {
                continue;
            }
            const varIdByLegacyCol = new Map();
            for (const lv of labEntityVars) {
                let existingVar = await db.get(`SELECT id FROM variable_definitions
           WHERE department_id = ? AND module_key = 'licenses.private_labs' AND var_key = ?`, [d.id, lv.var_key]);
                if (!existingVar) {
                    existingVar = await db.get(`INSERT INTO variable_definitions
              (department_id, module_key, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
             VALUES (?, 'licenses.private_labs', ?, ?, 'entity', ?, '[]', '', 0, ?, 1, ?) RETURNING id`, [d.id, lv.var_key, lv.label, lv.field_type, lv.sort_order, now]);
                }
                varIdByLegacyCol.set(lv.legacyCol, Number(existingVar.id));
            }
            const entities = await db.all("SELECT * FROM module_entities WHERE department_id = ? AND module_key = 'licenses.private_labs'", [d.id]);
            for (const ent of entities) {
                const entId = Number(ent.id);
                for (const [col, varId] of varIdByLegacyCol.entries()) {
                    const val = String(ent[col] ?? '').trim();
                    if (!val)
                        continue;
                    const existsVal = await db.get('SELECT entity_id FROM module_entity_values WHERE entity_id = ? AND var_id = ?', [entId, varId]);
                    if (!existsVal) {
                        await db.run('INSERT INTO module_entity_values (entity_id, var_id, value) VALUES (?, ?, ?)', [entId, varId, val]);
                    }
                }
            }
            // Also tag starter lab template if untagged
            await db.run(`UPDATE templates SET module_key = 'licenses.private_labs'
         WHERE department_id = ? AND module_key = '' AND name = 'مۆڵەتی ساڵانەی تاقیگەی ئەهلی'`, [d.id]);
        }
        await db.run("INSERT INTO app_settings (key, value) VALUES ('private_labs_dynamic_vars_v1', '1')");
    }
    // Backfill any existing v1 rows into Department #1 (employee vars remain department_id = NULL -> shared!)
    await db.run('UPDATE templates SET department_id = ? WHERE department_id IS NULL', [defaultDeptId]);
    await db.run('UPDATE contracts SET department_id = ? WHERE department_id IS NULL', [defaultDeptId]);
    await db.run("UPDATE variable_definitions SET department_id = ? WHERE department_id IS NULL AND scope = 'contract'", [defaultDeptId]);
    // Migrate legacy department-scoped global variables to shared system-wide global variables (department_id = NULL)
    const legacyGlobals = await db.all("SELECT id, var_key, default_value FROM variable_definitions WHERE scope = 'global' AND department_id IS NOT NULL ORDER BY CASE WHEN TRIM(default_value) <> '' THEN 0 ELSE 1 END, id ASC");
    if (legacyGlobals.length > 0) {
        const existingSharedGlobals = await db.all("SELECT id, var_key FROM variable_definitions WHERE scope = 'global' AND department_id IS NULL");
        const seenKeys = new Set(existingSharedGlobals.map((g) => String(g.var_key).trim()));
        for (const row of legacyGlobals) {
            const key = String(row.var_key).trim();
            if (seenKeys.has(key)) {
                await db.run('DELETE FROM variable_definitions WHERE id = ?', [row.id]);
            }
            else {
                seenKeys.add(key);
                await db.run("UPDATE variable_definitions SET department_id = NULL, module_key = '' WHERE id = ?", [row.id]);
            }
        }
    }
    // Promote existing admin(s) to super_admin if none exists yet (preserves access after upgrade)
    const superCnt = await db.get('SELECT COUNT(*) AS cnt FROM users WHERE is_super_admin = 1');
    if (Number(superCnt?.cnt ?? 0) === 0) {
        await db.run("UPDATE users SET is_super_admin = 1 WHERE role = 'admin'");
    }
    // Assign any non-super-admin users without department memberships to default department
    const orphanUsers = await db.all(`SELECT u.id, u.role FROM users u
     WHERE u.is_super_admin = 0
       AND NOT EXISTS (SELECT 1 FROM user_departments ud WHERE ud.user_id = u.id)`);
    for (const u of orphanUsers) {
        await db.run('INSERT INTO user_departments (user_id, department_id, dept_role) VALUES (?, ?, ?)', [u.id, defaultDeptId, u.role === 'admin' ? 'dept_admin' : 'staff']);
    }
    // 2. Default app settings
    const defaultSettings = {
        language: 'ckb',
        kurdish_digits: '1',
        blank_unmatched_tags: '0',
        default_year: String(year),
        document_font: 'Calibri',
        duplex_pad_blank: '0',
        organization_name_ckb: 'بەڕێوەبەرایەتی گشتی تەندروستی گەرمیان',
        organization_name_en: 'Garmian Health Directorate',
    };
    for (const [key, value] of Object.entries(defaultSettings)) {
        const existing = await db.get('SELECT key FROM app_settings WHERE key = ?', [key]);
        if (!existing) {
            await db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', [key, value]);
        }
    }
    // 3. Seed starter shared Employee / Global / Contracts variables if missing
    //    (Check scope = 'employee' instead of total count, because Lab Dept starter vars were inserted above!)
    const empVarCount = await db.get("SELECT COUNT(*) AS cnt FROM variable_definitions WHERE scope = 'employee'");
    if (Number(empVarCount?.cnt ?? 0) > 0)
        return;
    const seedVars = [
        // Shared Employee variables (department_id = null)
        { deptId: null, var_key: 'ناوی_سیانی', label: 'ناوی سیانی', scope: 'employee', field_type: 'text', options: [], default_value: '', is_required: 1, sort_order: 10 },
        { deptId: null, var_key: 'بەرواری_لەدایکبوون', label: 'بەرواری لەدایکبوون', scope: 'employee', field_type: 'date', options: [], default_value: '', is_required: 0, sort_order: 20 },
        { deptId: null, var_key: 'بڕوانامە', label: 'بڕوانامە', scope: 'employee', field_type: 'dropdown', options: ['بەکالۆریۆس', 'پەیمانگا', 'ئامادەیی', 'ناوەندی', 'خوێندەوار'], default_value: '', is_required: 0, sort_order: 30 },
        { deptId: null, var_key: 'شوێنی_دەرچوون_زانکۆ_یان_پەیمانگا', label: 'شوێنی دەرچوون (زانکۆ یان پەیمانگا)', scope: 'employee', field_type: 'text', options: [], default_value: '', is_required: 0, sort_order: 40 },
        { deptId: null, var_key: 'ناونیشان', label: 'ناونیشان / بواری پسپۆری', scope: 'employee', field_type: 'text', options: [], default_value: '', is_required: 0, sort_order: 50 },
        { deptId: null, var_key: 'شوێنی_کار', label: 'شوێنی کار', scope: 'employee', field_type: 'text', options: [], default_value: '', is_required: 0, sort_order: 60 },
        { deptId: null, var_key: 'شوێنی_نیشتەجێ_بوون', label: 'شوێنی نیشتەجێ بوون', scope: 'employee', field_type: 'text', options: [], default_value: '', is_required: 0, sort_order: 70 },
        { deptId: null, var_key: 'ژمارەی_مۆبایل', label: 'ژمارەی مۆبایل', scope: 'employee', field_type: 'text', options: [], default_value: '', is_required: 0, sort_order: 80 },
        // Shared Global variables (department_id = null, across all departments)
        { deptId: null, var_key: 'ناوی_لایەنی_یەکەم', label: 'ناوی لایەنی یەکەم', scope: 'global', field_type: 'text', options: [], default_value: '', is_required: 1, sort_order: 10 },
        { deptId: null, var_key: 'ژمارەی_نووسراوی_ئەنجومەن', label: 'ژمارەی نووسراوی ئەنجومەنی وەزیران', scope: 'global', field_type: 'text', options: [], default_value: '6319', is_required: 0, sort_order: 20 },
        { deptId: null, var_key: 'بەرواری_نووسراوی_ئەنجومەن', label: 'بەرواری نووسراوی ئەنجومەنی وەزیران', scope: 'global', field_type: 'date', options: [], default_value: '2025/05/22', is_required: 0, sort_order: 30 },
        { deptId: null, var_key: 'ژمارەی_نووسراوی_وەزارەت', label: 'ژمارەی نووسراوی وەزارەتی تەندروستی', scope: 'global', field_type: 'text', options: [], default_value: '10448', is_required: 0, sort_order: 40 },
        { deptId: null, var_key: 'بەرواری_نووسراوی_وەزارەت', label: 'بەرواری نووسراوی وەزارەتی تەندروستی', scope: 'global', field_type: 'date', options: [], default_value: '2025/05/28', is_required: 0, sort_order: 50 },
        { deptId: null, var_key: 'ژمارەی_فەرمانی_کارگێڕی', label: 'ژمارەی فەرمانی کارگێڕی', scope: 'global', field_type: 'text', options: [], default_value: '3089', is_required: 0, sort_order: 60 },
        { deptId: null, var_key: 'بەرواری_فەرمانی_کارگێڕی', label: 'بەرواری فەرمانی کارگێڕی', scope: 'global', field_type: 'date', options: [], default_value: '2025/06/16', is_required: 0, sort_order: 70 },
        // Contracts Dept Document variables
        { deptId: defaultDeptId, var_key: 'Variable 1', label: 'ژمارەی گرێبەست', scope: 'contract', field_type: 'autoSequence', options: [], default_value: '', is_required: 1, sort_order: 10 },
        { deptId: defaultDeptId, var_key: 'Variable 2', label: 'بەرواری گرێبەست', scope: 'contract', field_type: 'date', options: [], default_value: '@TODAY', is_required: 1, sort_order: 20 },
        { deptId: defaultDeptId, var_key: 'بەرواری_دەستپێکردن', label: 'بەرواری دەستپێکردن', scope: 'contract', field_type: 'date', options: [], default_value: `${year}/01/01`, is_required: 0, sort_order: 30 },
        { deptId: defaultDeptId, var_key: 'بەرواری_کۆتایی', label: 'بەرواری کۆتایی', scope: 'contract', field_type: 'date', options: [], default_value: `${year}/12/31`, is_required: 0, sort_order: 40 },
    ];
    for (const v of seedVars) {
        const existingVar = await db.get('SELECT id FROM variable_definitions WHERE COALESCE(department_id, 0) = COALESCE(?, 0) AND var_key = ?', [v.deptId, v.var_key]);
        if (existingVar)
            continue;
        await db.run(`INSERT INTO variable_definitions
        (department_id, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`, [
            v.deptId,
            v.var_key,
            v.label,
            v.scope,
            v.field_type,
            JSON.stringify(v.options),
            v.default_value,
            v.is_required,
            v.sort_order,
            now,
        ]);
    }
}
//# sourceMappingURL=schema.js.map