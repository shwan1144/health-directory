import type { DbAdapter, QueryRunner } from './adapter.js';
import { toAsciiDigits } from '../services/kurdishDigits.js';

export type VariableScope = 'employee' | 'entity' | 'contract' | 'global';
export type VariableFieldType =
  | 'text'
  | 'date'
  | 'number'
  | 'multiline'
  | 'dropdown'
  | 'autoSequence';

export type ModuleTargetType = 'none' | 'entity' | 'employee';

export interface PermissionDefDto {
  id: number;
  permKey: string;
  labelCkb: string;
  labelEn: string;
  description: string;
  category: string;
  targetType: ModuleTargetType;
  hasRenewal: boolean;
  allowDuplicateRenewal: boolean;
  linkToEmployee: boolean;
  renewalPeriodMonths: number;
  expiryWarningDays: number;
  entityLabelCkb: string;
  entityLabelEn: string;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface ModuleEntityDto {
  id: number;
  departmentId: number;
  moduleKey: string;
  licenseNumber: string;
  name: string;
  ownerName: string;
  directorName: string;
  employeeId: number | null;
  specialty: string;
  address: string;
  phone: string;
  issueDate: string;
  expiryDate: string;
  status: 'active' | 'expired' | 'suspended' | 'closed';
  notes: string;
  values: Record<number, string>;
  createdAt: string;
  updatedAt: string;
}

export interface ModuleRenewalDto {
  id: number;
  departmentId: number;
  moduleKey: string;
  targetType: 'entity' | 'employee';
  targetId: number;
  targetName: string;
  targetCode: string;
  templateId: number | null;
  templateName: string;
  createdByUserId: number | null;
  renewalYear: number;
  renewalNumber: string;
  renewalDate: string;
  validFrom: string;
  validUntil: string;
  feeAmount: string;
  notes: string;
  docxPath: string;
  hasDocx: boolean;
  renderedHtmlSnapshot: string;
  resolvedValues: Record<string, string>;
  createdAt: string;
}

export interface DepartmentDto {
  id: number;
  code: string;
  nameCkb: string;
  nameEn: string;
  description: string;
  canManageEmployees: boolean;
  hasPrivateLicenses: boolean;
  permissions: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateLabDto {
  id: number;
  departmentId: number;
  licenseNumber: string;
  labName: string;
  ownerName: string;
  directorName: string;
  employeeId: number | null;
  specialty: string;
  address: string;
  phone: string;
  issueDate: string;
  expiryDate: string;
  status: 'active' | 'expired' | 'suspended' | 'closed';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LabRenewalDto {
  id: number;
  departmentId: number;
  labId: number;
  labName: string;
  licenseNumber: string;
  templateId: number | null;
  templateName: string;
  createdByUserId: number | null;
  renewalYear: number;
  renewalNumber: string;
  renewalDate: string;
  validFrom: string;
  validUntil: string;
  feeAmount: string;
  notes: string;
  docxPath: string;
  hasDocx: boolean;
  renderedHtmlSnapshot: string;
  resolvedValues: Record<string, string>;
  createdAt: string;
}

export interface UserDepartmentMembership {
  departmentId: number;
  deptRole: 'dept_admin' | 'staff';
  departmentCode?: string;
  departmentNameCkb?: string;
  departmentNameEn?: string;
  canManageEmployees?: boolean;
}

export interface VariableDefDto {
  id: number;
  departmentId: number | null;
  moduleKey: string;
  varKey: string;
  label: string;
  scope: VariableScope;
  fieldType: VariableFieldType;
  options: string[];
  defaultValue: string;
  isRequired: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface EmployeeDto {
  id: number;
  employeeCode: string;
  isActive: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  values: Record<number, string>;
}

export interface TemplateDto {
  id: number;
  departmentId: number;
  moduleKey: string;
  name: string;
  filePath: string;
  hasDocx: boolean;
  htmlBody: string;
  headerHtml: string;
  footerHtml: string;
  pageCss: string;
  detectedVars: string[];
  isDefault: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContractDto {
  id: number;
  departmentId: number;
  employeeId: number | null;
  moduleKey: string;
  entityId: number | null;
  targetName: string;
  templateId: number | null;
  createdByUserId: number | null;
  batchId: string;
  contractYear: number;
  contractNumber: string;
  contractDate: string;
  docxPath: string;
  hasDocx: boolean;
  renderedHtmlSnapshot: string;
  resolvedValues: Record<string, string>;
  status: string;
  createdAt: string;
  employeeName: string;
  templateName: string;
}

export interface UserDto {
  id: number;
  username: string;
  fullName: string;
  role: 'admin' | 'staff';
  isSuperAdmin: boolean;
  isActive: boolean;
  createdAt: string;
  memberships: UserDepartmentMembership[];
}

export interface CustomFontDto {
  id: number;
  fontName: string;
  fileName: string;
  urlPath: string;
  createdAt: string;
}

export interface AuditLogDto {
  id: number;
  userId: number | null;
  username: string;
  departmentId: number | null;
  departmentName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const d = JSON.parse(raw);
    return Array.isArray(d) ? d.map(String) : [];
  } catch {
    return [];
  }
}

function parseJsonRecord(raw: unknown): Record<string, string> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const d = JSON.parse(raw);
    if (d && typeof d === 'object' && !Array.isArray(d)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(d as Record<string, unknown>)) {
        out[k] = v == null ? '' : String(v);
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

export class AppRepository {
  constructor(private db: DbAdapter) {}

  // ---------------- Dynamic Department Permissions & Renewal Modules ----------------
  private mapPermission(r: Record<string, unknown>): PermissionDefDto {
    const rawTarget = String(r.target_type ?? 'none');
    const targetType: ModuleTargetType =
      rawTarget === 'entity' || rawTarget === 'employee' ? rawTarget : 'none';
    return {
      id: Number(r.id),
      permKey: String(r.perm_key ?? '').trim(),
      labelCkb: String(r.label_ckb ?? '').trim(),
      labelEn: String(r.label_en ?? '').trim(),
      description: String(r.description ?? '').trim(),
      category: String(r.category ?? 'custom'),
      targetType,
      hasRenewal: Number(r.has_renewal ?? 0) === 1,
      allowDuplicateRenewal: Number(r.allow_duplicate_renewal ?? 0) === 1,
      linkToEmployee: Number(r.link_to_employee ?? 0) === 1,
      renewalPeriodMonths: Number(r.renewal_period_months ?? 0),
      expiryWarningDays: Number(r.expiry_warning_days ?? 30),
      entityLabelCkb: String(r.entity_label_ckb ?? '').trim(),
      entityLabelEn: String(r.entity_label_en ?? '').trim(),
      isSystem: Number(r.is_system ?? 0) === 1,
      isActive: Number(r.is_active ?? 1) === 1,
      sortOrder: Number(r.sort_order ?? 100),
      createdAt: String(r.created_at ?? ''),
    };
  }

  async loadPermissions(activeOnly = false): Promise<PermissionDefDto[]> {
    const sql = activeOnly
      ? 'SELECT * FROM permission_definitions WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
      : 'SELECT * FROM permission_definitions ORDER BY sort_order ASC, id ASC';
    const rows = await this.db.all<Record<string, unknown>>(sql);
    return rows.map((r) => this.mapPermission(r));
  }

  async getPermissionByKey(permKey: string): Promise<PermissionDefDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM permission_definitions WHERE perm_key = ?',
      [permKey.trim()]
    );
    return r ? this.mapPermission(r) : undefined;
  }

  async savePermission(input: {
    id?: number;
    permKey: string;
    labelCkb: string;
    labelEn?: string;
    description?: string;
    category?: string;
    targetType?: ModuleTargetType;
    hasRenewal?: boolean;
    allowDuplicateRenewal?: boolean;
    linkToEmployee?: boolean;
    renewalPeriodMonths?: number;
    expiryWarningDays?: number;
    entityLabelCkb?: string;
    entityLabelEn?: string;
    isActive?: boolean;
    sortOrder?: number;
  }): Promise<number> {
    const cleanKey = input.permKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '_');
    const now = new Date().toISOString();
    const targetType: ModuleTargetType =
      input.targetType === 'entity' || input.targetType === 'employee'
        ? input.targetType
        : 'none';
    const hasRenewal =
      targetType === 'none'
        ? false
        : input.hasRenewal !== undefined
          ? Boolean(input.hasRenewal)
          : true;
    const allowDuplicateRenewal = hasRenewal ? Boolean(input.allowDuplicateRenewal) : true;
    const linkToEmployee = targetType === 'entity' ? Boolean(input.linkToEmployee) : false;
    const renewalPeriodMonths = !hasRenewal
      ? 0
      : Math.max(1, Math.min(120, Number(input.renewalPeriodMonths) || 12));
    const expiryWarningDays = Math.max(
      1,
      Math.min(365, Number(input.expiryWarningDays) || 30)
    );
    const category =
      targetType !== 'none' || input.category === 'module'
        ? 'module'
        : (input.category ?? 'custom').trim() || 'custom';

    if (input.id) {
      const existing = await this.db.get<{ is_system: number; perm_key: string }>(
        'SELECT is_system, perm_key FROM permission_definitions WHERE id = ?',
        [input.id]
      );
      // Keep system perm_key immutable so built-in guards never break
      const finalKey = existing && Number(existing.is_system) === 1 ? existing.perm_key : cleanKey;
      await this.db.run(
        `UPDATE permission_definitions
         SET perm_key = ?, label_ckb = ?, label_en = ?, description = ?,
             category = ?, target_type = ?, has_renewal = ?, allow_duplicate_renewal = ?,
             link_to_employee = ?, renewal_period_months = ?,
             expiry_warning_days = ?, entity_label_ckb = ?, entity_label_en = ?,
             is_active = ?, sort_order = ?
         WHERE id = ?`,
        [
          finalKey,
          input.labelCkb.trim(),
          (input.labelEn ?? '').trim(),
          (input.description ?? '').trim(),
          category,
          targetType,
          hasRenewal ? 1 : 0,
          allowDuplicateRenewal ? 1 : 0,
          linkToEmployee ? 1 : 0,
          renewalPeriodMonths,
          expiryWarningDays,
          (input.entityLabelCkb ?? '').trim(),
          (input.entityLabelEn ?? '').trim(),
          input.isActive !== false ? 1 : 0,
          input.sortOrder ?? 100,
          input.id,
        ]
      );
      return input.id;
    }

    const row = await this.db.get<{ id: number }>(
      `INSERT INTO permission_definitions
        (perm_key, label_ckb, label_en, description, category, target_type,
         has_renewal, allow_duplicate_renewal, link_to_employee,
         renewal_period_months, expiry_warning_days, entity_label_ckb, entity_label_en,
         is_system, is_active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?) RETURNING id`,
      [
        cleanKey,
        input.labelCkb.trim(),
        (input.labelEn ?? '').trim(),
        (input.description ?? '').trim(),
        category,
        targetType,
        hasRenewal ? 1 : 0,
        allowDuplicateRenewal ? 1 : 0,
        linkToEmployee ? 1 : 0,
        renewalPeriodMonths,
        expiryWarningDays,
        (input.entityLabelCkb ?? '').trim(),
        (input.entityLabelEn ?? '').trim(),
        input.isActive !== false ? 1 : 0,
        input.sortOrder ?? 100,
        now,
      ]
    );
    return Number(row!.id);
  }

  async deletePermission(id: number): Promise<void> {
    const existing = await this.db.get<{ is_system: number; perm_key: string }>(
      'SELECT is_system, perm_key FROM permission_definitions WHERE id = ?',
      [id]
    );
    if (!existing) return;
    if (Number(existing.is_system) === 1) {
      throw new Error('Built-in system permissions cannot be deleted (you can edit or disable them)');
    }
    await this.db.run('DELETE FROM permission_definitions WHERE id = ?', [id]);
  }

  // ---------------- Departments ----------------
  private mapDepartment(r: Record<string, unknown>): DepartmentDto {
    const perms = parseJsonArray(r.permissions_json);
    const canManageEmployees =
      perms.includes('employees.manage') || Number(r.can_manage_employees ?? 0) === 1;
    const hasPrivateLicenses =
      perms.includes('licenses.private_labs') || Number(r.has_private_licenses ?? 0) === 1;

    return {
      id: Number(r.id),
      code: String(r.code ?? ''),
      nameCkb: String(r.name_ckb ?? ''),
      nameEn: String(r.name_en ?? ''),
      description: String(r.description ?? ''),
      canManageEmployees,
      hasPrivateLicenses,
      permissions: perms,
      isActive: Number(r.is_active ?? 1) === 1,
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    };
  }

  async loadDepartments(activeOnly = false): Promise<DepartmentDto[]> {
    const sql = activeOnly
      ? 'SELECT * FROM departments WHERE is_active = 1 ORDER BY id ASC'
      : 'SELECT * FROM departments ORDER BY id ASC';
    const rows = await this.db.all<Record<string, unknown>>(sql);
    return rows.map((r) => this.mapDepartment(r));
  }

  async getDepartmentById(id: number): Promise<DepartmentDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM departments WHERE id = ?',
      [id]
    );
    return r ? this.mapDepartment(r) : undefined;
  }

  async saveDepartment(input: {
    id?: number;
    code: string;
    nameCkb: string;
    nameEn?: string;
    description?: string;
    canManageEmployees?: boolean;
    hasPrivateLicenses?: boolean;
    permissions?: string[];
    isActive?: boolean;
    seedStarterVars?: boolean;
  }): Promise<number> {
    const now = new Date().toISOString();
    const cleanCode = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');

    // Sync dynamic permissions array with legacy boolean flags cleanly
    const permSet = new Set<string>(
      Array.isArray(input.permissions)
        ? input.permissions.map((p) => String(p).trim()).filter(Boolean)
        : []
    );
    if (input.permissions === undefined) {
      permSet.add('documents.orders');
      permSet.add('documents.batch_print');
      permSet.add('templates.manage');
      if (input.canManageEmployees) permSet.add('employees.manage');
      if (input.hasPrivateLicenses) permSet.add('licenses.private_labs');
    }
    const finalPerms = Array.from(permSet);
    const canManageEmp = finalPerms.includes('employees.manage') ? 1 : 0;
    const hasPrivLic = finalPerms.includes('licenses.private_labs') ? 1 : 0;

    return this.db.transaction(async (tx) => {
      if (input.id) {
        await tx.run(
          `UPDATE departments
           SET code = ?, name_ckb = ?, name_en = ?, description = ?,
               can_manage_employees = ?, has_private_licenses = ?, permissions_json = ?,
               is_active = ?, updated_at = ?
           WHERE id = ?`,
          [
            cleanCode,
            input.nameCkb.trim(),
            (input.nameEn ?? '').trim(),
            (input.description ?? '').trim(),
            canManageEmp,
            hasPrivLic,
            JSON.stringify(finalPerms),
            input.isActive !== false ? 1 : 0,
            now,
            input.id,
          ]
        );
        return input.id;
      }

      const row = await tx.get<{ id: number }>(
        `INSERT INTO departments
          (code, name_ckb, name_en, description, can_manage_employees, has_private_licenses, permissions_json, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        [
          cleanCode,
          input.nameCkb.trim(),
          (input.nameEn ?? '').trim(),
          (input.description ?? '').trim(),
          canManageEmp,
          hasPrivLic,
          JSON.stringify(finalPerms),
          input.isActive !== false ? 1 : 0,
          now,
          now,
        ]
      );
      const deptId = Number(row!.id);

      // Optionally seed starter Document Number (autoSequence) + Document Date (@TODAY) for the new department
      if (input.seedStarterVars !== false) {
        const starterVars = [
          {
            var_key: 'ژمارەی_نووسراو',
            label: 'ژمارەی نووسراو',
            scope: 'contract',
            field_type: 'autoSequence',
            default_value: '',
            is_required: 1,
            sort_order: 10,
          },
          {
            var_key: 'بەرواری_نووسراو',
            label: 'بەرواری نووسراو',
            scope: 'contract',
            field_type: 'date',
            default_value: '@TODAY',
            is_required: 1,
            sort_order: 20,
          },
          {
            var_key: 'ناوەڕۆک',
            label: 'ناوەڕۆکی فەرمان / نووسراو',
            scope: 'contract',
            field_type: 'multiline',
            default_value: '',
            is_required: 0,
            sort_order: 30,
          },
        ];

        for (const sv of starterVars) {
          await tx.run(
            `INSERT INTO variable_definitions
              (department_id, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?, 1, ?)`,
            [
              deptId,
              sv.var_key,
              sv.label,
              sv.scope,
              sv.field_type,
              sv.default_value,
              sv.is_required,
              sv.sort_order,
              now,
            ]
          );
        }

        // Seed a starter General Order template so every new department can issue official orders immediately
        if (finalPerms.includes('documents.orders')) {
          const orderHtml = `<div dir="rtl" style="font-size: 13pt; line-height: 1.9;">
<p style="text-align: center; font-size: 14pt; font-weight: bold; margin: 0;">بەڕێوەبەرایەتی گشتی تەندروستی گەرمیان</p>
<p style="text-align: center; font-size: 13pt; font-weight: bold; margin: 4px 0 12px 0;">«ناوی_بەش»</p>
<hr style="border: 0; border-top: 2px solid #0f172a; margin: 10px 0 16px 0;" />
<div style="display: flex; justify-content: space-between; margin-bottom: 14px;">
  <span><strong>ژمارە:</strong> «ژمارەی_فەرمان»</span>
  <span><strong>بەروار:</strong> «بەرواری_فەرمان»</span>
</div>
<p style="margin: 8px 0;"><strong>بۆ /</strong> «بۆ»</p>
<p style="margin: 8px 0 16px 0;"><strong>بابەت /</strong> «بابەت»</p>
<p style="margin: 12px 0; white-space: pre-line;">«ناوەڕۆک»</p>
<div style="margin-top: 48px; text-align: left;">
  <p style="margin: 0; font-weight: bold;">«سەرۆکی_بەش»</p>
  <p style="margin: 4px 0 0 0;">«ناوی_بەش»</p>
</div>
<div style="margin-top: 32px; font-size: 11pt; border-top: 1px dashed #94a3b8; padding-top: 10px;">
  <p style="margin: 0; font-weight: bold;">وێنەیەک بۆ /</p>
  <p style="margin: 4px 0 0 0; white-space: pre-line;">«وێنەیەک_بۆ»</p>
</div>
</div>`;
          await tx.run(
            `INSERT INTO templates
              (department_id, name, file_path, html_body, header_html, footer_html, page_css, detected_vars_json, is_default, version, created_at, updated_at)
             VALUES (?, ?, '', ?, '', '', '', ?, 1, 1, ?, ?)`,
            [
              deptId,
              'فەرمانی کارگێڕی / نووسراوی فەرمی',
              orderHtml,
              JSON.stringify([
                'ناوی_بەش',
                'ژمارەی_فەرمان',
                'بەرواری_فەرمان',
                'بۆ',
                'بابەت',
                'ناوەڕۆک',
                'سەرۆکی_بەش',
                'وێنەیەک_بۆ',
              ]),
              now,
              now,
            ]
          );
        }
      }

      return deptId;
    });
  }

  async deleteDepartment(id: number): Promise<void> {
    await this.db.run('DELETE FROM departments WHERE id = ?', [id]);
  }

  // ---------------- Audit Logs ----------------
  async logAudit(input: {
    userId?: number | null;
    username?: string;
    departmentId?: number | null;
    action: string;
    entityType: string;
    entityId?: string | number;
    details?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.db.run(
        `INSERT INTO audit_logs
          (user_id, username, department_id, action, entity_type, entity_id, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.userId ?? null,
          input.username ?? '',
          input.departmentId ?? null,
          input.action,
          input.entityType,
          input.entityId != null ? String(input.entityId) : '',
          JSON.stringify(input.details ?? {}),
          new Date().toISOString(),
        ]
      );
    } catch {
      // Never block business operations on audit log failure
    }
  }

  async loadAuditLogs(options?: {
    departmentId?: number;
    limit?: number;
  }): Promise<AuditLogDto[]> {
    const limit = Math.min(200, Math.max(10, options?.limit ?? 100));
    const where = options?.departmentId ? 'WHERE a.department_id = ?' : '';
    const params = options?.departmentId ? [options.departmentId, limit] : [limit];

    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT a.*, d.name_ckb AS dept_name_ckb
       FROM audit_logs a
       LEFT JOIN departments d ON d.id = a.department_id
       ${where}
       ORDER BY a.id DESC
       LIMIT ?`,
      params
    );

    return rows.map((r) => {
      let details: Record<string, unknown> = {};
      try {
        details = JSON.parse(String(r.details_json ?? '{}'));
      } catch {
        details = {};
      }
      return {
        id: Number(r.id),
        userId: r.user_id != null ? Number(r.user_id) : null,
        username: String(r.username ?? ''),
        departmentId: r.department_id != null ? Number(r.department_id) : null,
        departmentName: String(r.dept_name_ckb ?? ''),
        action: String(r.action ?? ''),
        entityType: String(r.entity_type ?? ''),
        entityId: String(r.entity_id ?? ''),
        details,
        createdAt: String(r.created_at ?? ''),
      };
    });
  }

  // ---------------- Settings ----------------
  async loadSettings(): Promise<Record<string, string>> {
    const rows = await this.db.all<{ key: string; value: string }>(
      'SELECT key, value FROM app_settings'
    );
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.key] = r.value ?? '';
    }
    return map;
  }

  async setSetting(key: string, value: string): Promise<void> {
    const existing = await this.db.get('SELECT key FROM app_settings WHERE key = ?', [key]);
    if (existing) {
      await this.db.run('UPDATE app_settings SET value = ? WHERE key = ?', [value, key]);
    } else {
      await this.db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', [key, value]);
    }
  }

  // ---------------- Custom Fonts ----------------
  async loadCustomFonts(): Promise<CustomFontDto[]> {
    const rows = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM custom_fonts ORDER BY id DESC'
    );
    return rows.map((r) => ({
      id: Number(r.id),
      fontName: String(r.font_name ?? ''),
      fileName: String(r.file_name ?? ''),
      urlPath: String(r.url_path ?? ''),
      createdAt: String(r.created_at ?? ''),
    }));
  }

  async saveCustomFont(fontName: string, fileName: string, urlPath: string): Promise<number> {
    const now = new Date().toISOString();
    const existing = await this.db.get<{ id: number }>(
      'SELECT id FROM custom_fonts WHERE font_name = ?',
      [fontName]
    );
    if (existing) {
      await this.db.run(
        'UPDATE custom_fonts SET file_name = ?, url_path = ?, created_at = ? WHERE id = ?',
        [fileName, urlPath, now, existing.id]
      );
      return Number(existing.id);
    }
    const row = await this.db.get<{ id: number }>(
      `INSERT INTO custom_fonts (font_name, file_name, url_path, created_at)
       VALUES (?, ?, ?, ?) RETURNING id`,
      [fontName, fileName, urlPath, now]
    );
    return Number(row!.id);
  }

  async deleteCustomFont(id: number): Promise<CustomFontDto | undefined> {
    const row = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM custom_fonts WHERE id = ?',
      [id]
    );
    if (!row) return undefined;
    await this.db.run('DELETE FROM custom_fonts WHERE id = ?', [id]);
    return {
      id: Number(row.id),
      fontName: String(row.font_name ?? ''),
      fileName: String(row.file_name ?? ''),
      urlPath: String(row.url_path ?? ''),
      createdAt: String(row.created_at ?? ''),
    };
  }

  // ---------------- Variables (Shared Employee & Global + Department/Module Entity, Contract) ----------------
  async loadVariables(
    departmentId: number,
    includeInactive = true,
    moduleKey?: string
  ): Promise<VariableDefDto[]> {
    const activeClause = includeInactive ? '' : 'AND is_active = 1';
    const modClause =
      moduleKey !== undefined
        ? "AND (scope IN ('employee', 'global') OR module_key = ?)"
        : '';
    const params: unknown[] =
      moduleKey !== undefined ? [departmentId, moduleKey] : [departmentId];
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT * FROM variable_definitions
       WHERE ((scope IN ('employee', 'global') AND department_id IS NULL)
          OR (scope IN ('entity', 'contract') AND department_id = ?))
       ${activeClause}
       ${modClause}
       ORDER BY scope ASC, module_key ASC, sort_order ASC, id ASC`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      departmentId: r.department_id != null ? Number(r.department_id) : null,
      moduleKey: String(r.module_key ?? '').trim(),
      varKey: String(r.var_key ?? '').trim(),
      label: String(r.label ?? '').trim(),
      scope: String(r.scope ?? 'employee') as VariableScope,
      fieldType: String(r.field_type ?? 'text') as VariableFieldType,
      options: parseJsonArray(r.options_json),
      defaultValue: String(r.default_value ?? ''),
      isRequired: Number(r.is_required ?? 0) === 1,
      sortOrder: Number(r.sort_order ?? 0),
      isActive: Number(r.is_active ?? 1) === 1,
      createdAt: String(r.created_at ?? ''),
    }));
  }

  async loadGlobalVariables(includeInactive = true): Promise<VariableDefDto[]> {
    const activeClause = includeInactive ? '' : 'AND is_active = 1';
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT * FROM variable_definitions
       WHERE scope = 'global' AND department_id IS NULL
       ${activeClause}
       ORDER BY sort_order ASC, id ASC`
    );
    return rows.map((r) => ({
      id: Number(r.id),
      departmentId: r.department_id != null ? Number(r.department_id) : null,
      moduleKey: String(r.module_key ?? '').trim(),
      varKey: String(r.var_key ?? '').trim(),
      label: String(r.label ?? '').trim(),
      scope: String(r.scope ?? 'global') as VariableScope,
      fieldType: String(r.field_type ?? 'text') as VariableFieldType,
      options: parseJsonArray(r.options_json),
      defaultValue: String(r.default_value ?? ''),
      isRequired: Number(r.is_required ?? 0) === 1,
      sortOrder: Number(r.sort_order ?? 0),
      isActive: Number(r.is_active ?? 1) === 1,
      createdAt: String(r.created_at ?? ''),
    }));
  }

  async getVariableById(id: number): Promise<VariableDefDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM variable_definitions WHERE id = ?',
      [id]
    );
    if (!r) return undefined;
    return {
      id: Number(r.id),
      departmentId: r.department_id != null ? Number(r.department_id) : null,
      moduleKey: String(r.module_key ?? '').trim(),
      varKey: String(r.var_key ?? '').trim(),
      label: String(r.label ?? '').trim(),
      scope: String(r.scope ?? 'employee') as VariableScope,
      fieldType: String(r.field_type ?? 'text') as VariableFieldType,
      options: parseJsonArray(r.options_json),
      defaultValue: String(r.default_value ?? ''),
      isRequired: Number(r.is_required ?? 0) === 1,
      sortOrder: Number(r.sort_order ?? 0),
      isActive: Number(r.is_active ?? 1) === 1,
      createdAt: String(r.created_at ?? ''),
    };
  }

  async saveVariable(input: {
    id?: number;
    departmentId: number | null;
    moduleKey?: string;
    varKey: string;
    label: string;
    scope: VariableScope;
    fieldType: VariableFieldType;
    options: string[];
    defaultValue: string;
    isRequired: boolean;
    sortOrder: number;
    isActive: boolean;
  }): Promise<number> {
    const now = new Date().toISOString();
    const effectiveDeptId =
      input.scope === 'employee' || input.scope === 'global' ? null : input.departmentId;
    const effectiveModuleKey =
      input.scope === 'employee' || input.scope === 'global'
        ? ''
        : (input.moduleKey ?? '').trim();

    if (input.id) {
      await this.db.run(
        `UPDATE variable_definitions
         SET department_id = ?, module_key = ?, var_key = ?, label = ?, scope = ?, field_type = ?, options_json = ?,
             default_value = ?, is_required = ?, sort_order = ?, is_active = ?
         WHERE id = ?`,
        [
          effectiveDeptId,
          effectiveModuleKey,
          input.varKey.trim(),
          input.label.trim(),
          input.scope,
          input.fieldType,
          JSON.stringify(input.options ?? []),
          input.defaultValue ?? '',
          input.isRequired ? 1 : 0,
          input.sortOrder ?? 0,
          input.isActive ? 1 : 0,
          input.id,
        ]
      );
      return input.id;
    }
    const row = await this.db.get<{ id: number }>(
      `INSERT INTO variable_definitions
        (department_id, module_key, var_key, label, scope, field_type, options_json, default_value, is_required, sort_order, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [
        effectiveDeptId,
        effectiveModuleKey,
        input.varKey.trim(),
        input.label.trim(),
        input.scope,
        input.fieldType,
        JSON.stringify(input.options ?? []),
        input.defaultValue ?? '',
        input.isRequired ? 1 : 0,
        input.sortOrder ?? 0,
        input.isActive ? 1 : 0,
        now,
      ]
    );
    return Number(row!.id);
  }

  async deleteVariable(id: number): Promise<void> {
    await this.db.run('DELETE FROM variable_definitions WHERE id = ?', [id]);
  }

  async swapVariableOrder(idA: number, idB: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const a = await tx.get<{ id: number; sort_order: number }>(
        'SELECT id, sort_order FROM variable_definitions WHERE id = ?',
        [idA]
      );
      const b = await tx.get<{ id: number; sort_order: number }>(
        'SELECT id, sort_order FROM variable_definitions WHERE id = ?',
        [idB]
      );
      if (!a || !b) return;
      let orderA = Number(b.sort_order);
      let orderB = Number(a.sort_order);
      if (orderA === orderB) {
        orderA = orderB + 1;
      }
      await tx.run('UPDATE variable_definitions SET sort_order = ? WHERE id = ?', [orderA, idA]);
      await tx.run('UPDATE variable_definitions SET sort_order = ? WHERE id = ?', [orderB, idB]);
    });
  }

  // ---------------- Shared Master Employees ----------------
  async loadEmployees(): Promise<EmployeeDto[]> {
    const empRows = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM employees ORDER BY id DESC'
    );
    const valRows = await this.db.all<{ employee_id: number; var_id: number; value: string }>(
      'SELECT employee_id, var_id, value FROM employee_values'
    );

    const valMap = new Map<number, Record<number, string>>();
    for (const r of valRows) {
      const eid = Number(r.employee_id);
      if (!valMap.has(eid)) valMap.set(eid, {});
      valMap.get(eid)![Number(r.var_id)] = String(r.value ?? '');
    }

    return empRows.map((r) => ({
      id: Number(r.id),
      employeeCode: String(r.employee_code ?? ''),
      isActive: Number(r.is_active ?? 1) === 1,
      notes: String(r.notes ?? ''),
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
      values: valMap.get(Number(r.id)) ?? {},
    }));
  }

  async getEmployeeById(id: number): Promise<EmployeeDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM employees WHERE id = ?',
      [id]
    );
    if (!r) return undefined;
    const valRows = await this.db.all<{ var_id: number; value: string }>(
      'SELECT var_id, value FROM employee_values WHERE employee_id = ?',
      [id]
    );
    const values: Record<number, string> = {};
    for (const v of valRows) {
      values[Number(v.var_id)] = String(v.value ?? '');
    }
    return {
      id: Number(r.id),
      employeeCode: String(r.employee_code ?? ''),
      isActive: Number(r.is_active ?? 1) === 1,
      notes: String(r.notes ?? ''),
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
      values,
    };
  }

  async saveEmployee(input: {
    id?: number;
    employeeCode?: string;
    isActive?: boolean;
    notes?: string;
    values: Record<string | number, string>;
  }): Promise<number> {
    const now = new Date().toISOString();
    return this.db.transaction(async (tx) => {
      let empId: number;
      if (input.id) {
        empId = input.id;
        await tx.run(
          `UPDATE employees SET employee_code = ?, is_active = ?, notes = ?, updated_at = ?
           WHERE id = ?`,
          [
            (input.employeeCode ?? '').trim(),
            input.isActive !== false ? 1 : 0,
            (input.notes ?? '').trim(),
            now,
            empId,
          ]
        );
      } else {
        const row = await tx.get<{ id: number }>(
          `INSERT INTO employees (employee_code, is_active, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?) RETURNING id`,
          [
            (input.employeeCode ?? '').trim(),
            input.isActive !== false ? 1 : 0,
            (input.notes ?? '').trim(),
            now,
            now,
          ]
        );
        empId = Number(row!.id);
      }

      for (const [k, val] of Object.entries(input.values ?? {})) {
        const varId = Number(k);
        if (Number.isNaN(varId)) continue;
        const existing = await tx.get(
          'SELECT employee_id FROM employee_values WHERE employee_id = ? AND var_id = ?',
          [empId, varId]
        );
        if (existing) {
          await tx.run(
            'UPDATE employee_values SET value = ? WHERE employee_id = ? AND var_id = ?',
            [String(val ?? ''), empId, varId]
          );
        } else {
          await tx.run(
            'INSERT INTO employee_values (employee_id, var_id, value) VALUES (?, ?, ?)',
            [empId, varId, String(val ?? '')]
          );
        }
      }

      return empId;
    });
  }

  async deleteEmployee(id: number): Promise<void> {
    await this.db.run('DELETE FROM employees WHERE id = ?', [id]);
  }

  // ---------------- Department-Scoped Templates ----------------
  private mapTemplate(r: Record<string, unknown>): TemplateDto {
    const filePath = String(r.file_path ?? '');
    return {
      id: Number(r.id),
      departmentId: Number(r.department_id ?? 1),
      moduleKey: String(r.module_key ?? '').trim(),
      name: String(r.name ?? ''),
      filePath,
      hasDocx: filePath.trim().length > 0,
      htmlBody: String(r.html_body ?? ''),
      headerHtml: String(r.header_html ?? ''),
      footerHtml: String(r.footer_html ?? ''),
      pageCss: String(r.page_css ?? ''),
      detectedVars: parseJsonArray(r.detected_vars_json),
      isDefault: Number(r.is_default ?? 0) === 1,
      version: Number(r.version ?? 1),
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    };
  }

  async loadTemplates(departmentId: number): Promise<TemplateDto[]> {
    const rows = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM templates WHERE department_id = ? ORDER BY is_default DESC, id DESC',
      [departmentId]
    );
    return rows.map((r) => this.mapTemplate(r));
  }

  async getTemplateById(id: number): Promise<TemplateDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM templates WHERE id = ?',
      [id]
    );
    return r ? this.mapTemplate(r) : undefined;
  }

  async saveTemplate(input: {
    id?: number;
    departmentId: number;
    moduleKey?: string;
    name: string;
    filePath?: string;
    htmlBody: string;
    headerHtml?: string;
    footerHtml?: string;
    pageCss?: string;
    detectedVars: string[];
    isDefault?: boolean;
  }): Promise<number> {
    const now = new Date().toISOString();
    const moduleKey = (input.moduleKey ?? '').trim();
    return this.db.transaction(async (tx) => {
      if (input.isDefault) {
        await tx.run('UPDATE templates SET is_default = 0 WHERE department_id = ?', [
          input.departmentId,
        ]);
      }
      if (input.id) {
        await tx.run(
          `UPDATE templates
           SET module_key = ?, name = ?, file_path = ?, html_body = ?, header_html = ?, footer_html = ?,
               page_css = ?, detected_vars_json = ?, is_default = ?, version = version + 1, updated_at = ?
           WHERE id = ? AND department_id = ?`,
          [
            moduleKey,
            input.name.trim(),
            input.filePath ?? '',
            input.htmlBody ?? '',
            input.headerHtml ?? '',
            input.footerHtml ?? '',
            input.pageCss ?? '',
            JSON.stringify(input.detectedVars ?? []),
            input.isDefault ? 1 : 0,
            now,
            input.id,
            input.departmentId,
          ]
        );
        return input.id;
      }

      const existingCount = await tx.get<{ cnt: number | string }>(
        'SELECT COUNT(*) AS cnt FROM templates WHERE department_id = ?',
        [input.departmentId]
      );
      const shouldBeDefault = input.isDefault || Number(existingCount?.cnt ?? 0) === 0;

      const row = await tx.get<{ id: number }>(
        `INSERT INTO templates
          (department_id, module_key, name, file_path, html_body, header_html, footer_html, page_css, detected_vars_json, is_default, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?) RETURNING id`,
        [
          input.departmentId,
          moduleKey,
          input.name.trim(),
          input.filePath ?? '',
          input.htmlBody ?? '',
          input.headerHtml ?? '',
          input.footerHtml ?? '',
          input.pageCss ?? '',
          JSON.stringify(input.detectedVars ?? []),
          shouldBeDefault ? 1 : 0,
          now,
          now,
        ]
      );
      return Number(row!.id);
    });
  }

  async setDefaultTemplate(departmentId: number, id: number): Promise<void> {
    const now = new Date().toISOString();
    await this.db.transaction(async (tx) => {
      await tx.run('UPDATE templates SET is_default = 0 WHERE department_id = ?', [departmentId]);
      await tx.run(
        'UPDATE templates SET is_default = 1, updated_at = ? WHERE id = ? AND department_id = ?',
        [now, id, departmentId]
      );
    });
  }

  async deleteTemplate(departmentId: number, id: number): Promise<TemplateDto | undefined> {
    const existing = await this.getTemplateById(id);
    if (!existing || existing.departmentId !== departmentId) return undefined;
    await this.db.run('DELETE FROM templates WHERE id = ? AND department_id = ?', [
      id,
      departmentId,
    ]);
    return existing;
  }

  // ---------------- Department-Scoped Documents / Contracts ----------------
  async getPreferredNameVarIds(): Promise<number[]> {
    const rows = await this.db.all<{ id: number; var_key: string; label: string }>(
      `SELECT id, var_key, label FROM variable_definitions
       WHERE scope = 'employee' AND department_id IS NULL AND is_active = 1
       ORDER BY sort_order ASC, id ASC`
    );
    const ids: number[] = [];
    for (const v of rows) {
      if (
        v.var_key.includes('ناوی_سیانی') ||
        v.label.includes('ناوی سیانی') ||
        v.var_key.toLowerCase().includes('name')
      ) {
        ids.push(Number(v.id));
      }
    }
    for (const v of rows) {
      const id = Number(v.id);
      if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  resolveEmployeeDisplayName(emp: EmployeeDto, preferredIds: number[]): string {
    for (const vid of preferredIds) {
      const v = emp.values[vid]?.trim();
      if (v) return v;
    }
    for (const v of Object.values(emp.values)) {
      if (v?.trim()) return v.trim();
    }
    if (emp.employeeCode.trim()) return emp.employeeCode.trim();
    return `#${emp.id}`;
  }

  async loadContracts(filters: {
    departmentId: number;
    year?: number;
    employeeId?: number;
    batchId?: string;
  }): Promise<ContractDto[]> {
    const preferredIds = await this.getPreferredNameVarIds();
    const where: string[] = ['c.department_id = ?'];
    const params: unknown[] = [filters.departmentId];

    if (filters.year) {
      where.push('c.contract_year = ?');
      params.push(filters.year);
    }
    if (filters.employeeId) {
      where.push('c.employee_id = ?');
      params.push(filters.employeeId);
    }
    if (filters.batchId) {
      where.push('c.batch_id = ?');
      params.push(filters.batchId);
    }

    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT c.*, t.name AS template_name, e.employee_code AS employee_code,
              me.name AS entity_name
       FROM contracts c
       LEFT JOIN templates t ON t.id = c.template_id
       LEFT JOIN employees e ON e.id = c.employee_id
       LEFT JOIN module_entities me ON me.id = c.entity_id
       WHERE ${where.join(' AND ')}
       ORDER BY c.id DESC`,
      params
    );

    const empVals = await this.db.all<{ employee_id: number; var_id: number; value: string }>(
      'SELECT employee_id, var_id, value FROM employee_values'
    );
    const empMap = new Map<number, Record<number, string>>();
    for (const r of empVals) {
      const eid = Number(r.employee_id);
      if (!empMap.has(eid)) empMap.set(eid, {});
      empMap.get(eid)![Number(r.var_id)] = String(r.value ?? '');
    }

    return rows.map((r) => {
      const eid = r.employee_id != null ? Number(r.employee_id) : null;
      const entityId = r.entity_id != null ? Number(r.entity_id) : null;
      const moduleKey = String(r.module_key ?? '');
      const savedTargetName = String(r.target_name ?? '').trim();
      const joinedEntityName = String(r.entity_name ?? '').trim();

      let displayName = joinedEntityName || savedTargetName;
      if (!displayName && eid != null) {
        const vals = empMap.get(eid) ?? {};
        for (const vid of preferredIds) {
          const v = vals[vid]?.trim();
          if (v) {
            displayName = v;
            break;
          }
        }
        if (!displayName) {
          for (const v of Object.values(vals)) {
            if (v.trim()) {
              displayName = v.trim();
              break;
            }
          }
        }
        if (!displayName) displayName = String(r.employee_code ?? '').trim() || `#${eid}`;
      }
      if (!displayName) displayName = `#${r.id}`;

      const docxPath = String(r.docx_path ?? '');
      return {
        id: Number(r.id),
        departmentId: Number(r.department_id ?? filters.departmentId),
        employeeId: eid,
        moduleKey,
        entityId,
        targetName: displayName,
        templateId: r.template_id != null ? Number(r.template_id) : null,
        createdByUserId: r.created_by_user_id != null ? Number(r.created_by_user_id) : null,
        batchId: String(r.batch_id ?? ''),
        contractYear: Number(r.contract_year),
        contractNumber: String(r.contract_number ?? ''),
        contractDate: String(r.contract_date ?? ''),
        docxPath,
        hasDocx: docxPath.trim().length > 0,
        renderedHtmlSnapshot: String(r.rendered_html_snapshot ?? ''),
        resolvedValues: parseJsonRecord(r.resolved_values_json),
        status: String(r.status ?? 'generated'),
        createdAt: String(r.created_at ?? ''),
        employeeName: displayName,
        templateName: String(r.template_name ?? ''),
      };
    });
  }

  async getContractById(departmentId: number, id: number): Promise<ContractDto | undefined> {
    const list = await this.loadContracts({ departmentId });
    return list.find((c) => c.id === id);
  }

  async nextSequenceNumber(
    departmentId: number,
    year: number,
    varId: number,
    startAt = 1,
    tx?: QueryRunner
  ): Promise<number> {
    const runner = tx ?? this.db;
    if (runner.dialect === 'postgres' && tx) {
      await tx.run('SELECT pg_advisory_xact_lock(?, ?)', [
        departmentId * 10000 + year,
        varId,
      ]);
    }

    const rows = await runner.all<{ value: string }>(
      `SELECT cv.value
       FROM contract_values cv
       INNER JOIN contracts c ON c.id = cv.contract_id
       WHERE c.department_id = ? AND c.contract_year = ? AND cv.var_id = ?`,
      [departmentId, year, varId]
    );

    let maxFound = startAt - 1;
    for (const r of rows) {
      const raw = toAsciiDigits(String(r.value ?? '')).trim();
      const matches = raw.match(/\d+/g);
      if (matches && matches.length > 0) {
        const parsed = parseInt(matches[matches.length - 1], 10);
        if (!Number.isNaN(parsed) && parsed > maxFound) {
          maxFound = parsed;
        }
      }
    }
    return maxFound + 1;
  }

  async saveContractTx(
    tx: QueryRunner,
    input: {
      departmentId: number;
      employeeId: number | null;
      moduleKey?: string;
      entityId?: number | null;
      targetName?: string;
      templateId: number | null;
      createdByUserId: number | null;
      batchId?: string;
      contractYear: number;
      contractNumber: string;
      contractDate: string;
      docxPath: string;
      renderedHtmlSnapshot: string;
      resolvedValues: Record<string, string>;
      contractVarValues: Record<number, string>;
      status?: string;
    }
  ): Promise<number> {
    const now = new Date().toISOString();
    const row = await tx.get<{ id: number }>(
      `INSERT INTO contracts
        (department_id, employee_id, module_key, entity_id, target_name, template_id,
         created_by_user_id, batch_id, contract_year, contract_number, contract_date,
         docx_path, rendered_html_snapshot, resolved_values_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [
        input.departmentId,
        input.employeeId,
        input.moduleKey ?? '',
        input.entityId ?? null,
        input.targetName ?? '',
        input.templateId,
        input.createdByUserId,
        input.batchId ?? '',
        input.contractYear,
        input.contractNumber,
        input.contractDate,
        input.docxPath,
        input.renderedHtmlSnapshot,
        JSON.stringify(input.resolvedValues),
        input.status ?? 'generated',
        now,
      ]
    );
    const contractId = Number(row!.id);

    for (const [vidStr, val] of Object.entries(input.contractVarValues)) {
      const varId = Number(vidStr);
      if (Number.isNaN(varId)) continue;
      await tx.run(
        `INSERT INTO contract_values (contract_id, var_id, value) VALUES (?, ?, ?)`,
        [contractId, varId, String(val ?? '')]
      );
    }
    return contractId;
  }

  async deleteContract(departmentId: number, id: number): Promise<ContractDto | undefined> {
    const existing = await this.getContractById(departmentId, id);
    if (!existing) return undefined;
    await this.db.run('DELETE FROM contracts WHERE id = ? AND department_id = ?', [
      id,
      departmentId,
    ]);
    return existing;
  }

  // ---------------- Users & Department Memberships ----------------
  async countUsers(): Promise<number> {
    const row = await this.db.get<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM users');
    return Number(row?.cnt ?? 0);
  }

  async loadUserMembershipsMap(): Promise<Map<number, UserDepartmentMembership[]>> {
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT ud.user_id, ud.department_id, ud.dept_role,
              d.code AS dept_code, d.name_ckb AS dept_name_ckb, d.name_en AS dept_name_en,
              d.can_manage_employees AS can_manage_employees
       FROM user_departments ud
       INNER JOIN departments d ON d.id = ud.department_id
       WHERE d.is_active = 1
       ORDER BY d.id ASC`
    );
    const map = new Map<number, UserDepartmentMembership[]>();
    for (const r of rows) {
      const uid = Number(r.user_id);
      if (!map.has(uid)) map.set(uid, []);
      map.get(uid)!.push({
        departmentId: Number(r.department_id),
        deptRole: String(r.dept_role) === 'dept_admin' ? 'dept_admin' : 'staff',
        departmentCode: String(r.dept_code ?? ''),
        departmentNameCkb: String(r.dept_name_ckb ?? ''),
        departmentNameEn: String(r.dept_name_en ?? ''),
        canManageEmployees: Number(r.can_manage_employees ?? 0) === 1,
      });
    }
    return map;
  }

  async loadUsers(): Promise<UserDto[]> {
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT id, username, full_name, role, is_super_admin, is_active, created_at
       FROM users
       ORDER BY is_super_admin DESC, CASE WHEN role = 'admin' THEN 0 ELSE 1 END, id ASC`
    );
    const memMap = await this.loadUserMembershipsMap();
    return rows.map((r) => ({
      id: Number(r.id),
      username: String(r.username ?? ''),
      fullName: String(r.full_name ?? ''),
      role: String(r.role ?? 'staff') === 'admin' ? 'admin' : 'staff',
      isSuperAdmin: Number(r.is_super_admin ?? 0) === 1,
      isActive: Number(r.is_active ?? 1) === 1,
      createdAt: String(r.created_at ?? ''),
      memberships: memMap.get(Number(r.id)) ?? [],
    }));
  }

  async findUserRowByUsername(username: string): Promise<Record<string, unknown> | undefined> {
    return this.db.get<Record<string, unknown>>(
      'SELECT * FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
      [username.trim()]
    );
  }

  async findUserById(id: number): Promise<UserDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT id, username, full_name, role, is_super_admin, is_active, created_at FROM users WHERE id = ?',
      [id]
    );
    if (!r) return undefined;
    const memMap = await this.loadUserMembershipsMap();
    return {
      id: Number(r.id),
      username: String(r.username ?? ''),
      fullName: String(r.full_name ?? ''),
      role: String(r.role ?? 'staff') === 'admin' ? 'admin' : 'staff',
      isSuperAdmin: Number(r.is_super_admin ?? 0) === 1,
      isActive: Number(r.is_active ?? 1) === 1,
      createdAt: String(r.created_at ?? ''),
      memberships: memMap.get(Number(r.id)) ?? [],
    };
  }

  async createUser(input: {
    username: string;
    fullName: string;
    passwordHash: string;
    salt: string;
    role: 'admin' | 'staff';
    isSuperAdmin?: boolean;
    isActive?: boolean;
    memberships?: Array<{ departmentId: number; deptRole: 'dept_admin' | 'staff' }>;
  }): Promise<number> {
    return this.db.transaction(async (tx) => {
      const row = await tx.get<{ id: number }>(
        `INSERT INTO users (username, full_name, password_hash, salt, role, is_super_admin, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        [
          input.username.trim(),
          input.fullName.trim(),
          input.passwordHash,
          input.salt,
          input.isSuperAdmin ? 'admin' : input.role,
          input.isSuperAdmin ? 1 : 0,
          input.isActive !== false ? 1 : 0,
          new Date().toISOString(),
        ]
      );
      const userId = Number(row!.id);

      if (input.memberships && input.memberships.length > 0) {
        for (const m of input.memberships) {
          await tx.run(
            `INSERT INTO user_departments (user_id, department_id, dept_role) VALUES (?, ?, ?)`,
            [userId, m.departmentId, m.deptRole]
          );
        }
      }
      return userId;
    });
  }

  async updateUser(input: {
    id: number;
    username: string;
    fullName: string;
    role: 'admin' | 'staff';
    isSuperAdmin: boolean;
    isActive: boolean;
    memberships?: Array<{ departmentId: number; deptRole: 'dept_admin' | 'staff' }>;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.run(
        `UPDATE users SET username = ?, full_name = ?, role = ?, is_super_admin = ?, is_active = ? WHERE id = ?`,
        [
          input.username.trim(),
          input.fullName.trim(),
          input.isSuperAdmin ? 'admin' : input.role,
          input.isSuperAdmin ? 1 : 0,
          input.isActive ? 1 : 0,
          input.id,
        ]
      );
      if (input.memberships !== undefined) {
        await tx.run('DELETE FROM user_departments WHERE user_id = ?', [input.id]);
        for (const m of input.memberships) {
          await tx.run(
            `INSERT INTO user_departments (user_id, department_id, dept_role) VALUES (?, ?, ?)`,
            [input.id, m.departmentId, m.deptRole]
          );
        }
      }
    });
  }

  async updateUserPassword(id: number, passwordHash: string, salt: string): Promise<void> {
    await this.db.run('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?', [
      passwordHash,
      salt,
      id,
    ]);
  }

  async deleteUser(id: number): Promise<void> {
    await this.db.run('DELETE FROM users WHERE id = ?', [id]);
  }

  // ---------------- Private Lab Licenses & Yearly Renewals ----------------
  private mapPrivateLab(r: Record<string, unknown>): PrivateLabDto {
    const rawStatus = String(r.status ?? 'active');
    const status =
      rawStatus === 'expired' || rawStatus === 'suspended' || rawStatus === 'closed'
        ? rawStatus
        : 'active';
    return {
      id: Number(r.id),
      departmentId: Number(r.department_id),
      licenseNumber: String(r.license_number ?? ''),
      labName: String(r.lab_name ?? ''),
      ownerName: String(r.owner_name ?? ''),
      directorName: String(r.director_name ?? ''),
      employeeId: r.employee_id != null ? Number(r.employee_id) : null,
      specialty: String(r.specialty ?? ''),
      address: String(r.address ?? ''),
      phone: String(r.phone ?? ''),
      issueDate: String(r.issue_date ?? ''),
      expiryDate: String(r.expiry_date ?? ''),
      status,
      notes: String(r.notes ?? ''),
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    };
  }

  async loadPrivateLabs(departmentId: number): Promise<PrivateLabDto[]> {
    const rows = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM private_labs WHERE department_id = ? ORDER BY id DESC',
      [departmentId]
    );
    return rows.map((r) => this.mapPrivateLab(r));
  }

  async getPrivateLabById(departmentId: number, id: number): Promise<PrivateLabDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM private_labs WHERE id = ? AND department_id = ?',
      [id, departmentId]
    );
    return r ? this.mapPrivateLab(r) : undefined;
  }

  async savePrivateLab(input: {
    id?: number;
    departmentId: number;
    licenseNumber: string;
    labName: string;
    ownerName: string;
    directorName: string;
    employeeId?: number | null;
    specialty: string;
    address: string;
    phone: string;
    issueDate: string;
    expiryDate: string;
    status: 'active' | 'expired' | 'suspended' | 'closed';
    notes: string;
  }): Promise<number> {
    const now = new Date().toISOString();
    if (input.id) {
      await this.db.run(
        `UPDATE private_labs
         SET license_number = ?, lab_name = ?, owner_name = ?, director_name = ?,
             employee_id = ?, specialty = ?, address = ?, phone = ?,
             issue_date = ?, expiry_date = ?, status = ?, notes = ?, updated_at = ?
         WHERE id = ? AND department_id = ?`,
        [
          input.licenseNumber.trim(),
          input.labName.trim(),
          input.ownerName.trim(),
          input.directorName.trim(),
          input.employeeId ?? null,
          input.specialty.trim(),
          input.address.trim(),
          input.phone.trim(),
          input.issueDate.trim(),
          input.expiryDate.trim(),
          input.status,
          input.notes.trim(),
          now,
          input.id,
          input.departmentId,
        ]
      );
      return input.id;
    }

    const row = await this.db.get<{ id: number }>(
      `INSERT INTO private_labs
        (department_id, license_number, lab_name, owner_name, director_name, employee_id,
         specialty, address, phone, issue_date, expiry_date, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [
        input.departmentId,
        input.licenseNumber.trim(),
        input.labName.trim(),
        input.ownerName.trim(),
        input.directorName.trim(),
        input.employeeId ?? null,
        input.specialty.trim(),
        input.address.trim(),
        input.phone.trim(),
        input.issueDate.trim(),
        input.expiryDate.trim(),
        input.status,
        input.notes.trim(),
        now,
        now,
      ]
    );
    return Number(row!.id);
  }

  async deletePrivateLab(departmentId: number, id: number): Promise<void> {
    await this.db.run('DELETE FROM private_labs WHERE id = ? AND department_id = ?', [
      id,
      departmentId,
    ]);
  }

  async nextLabRenewalNumber(
    departmentId: number,
    year: number,
    tx?: QueryRunner
  ): Promise<number> {
    const runner = tx ?? this.db;
    if (runner.dialect === 'postgres' && tx) {
      await tx.run('SELECT pg_advisory_xact_lock(?, ?)', [
        departmentId * 10000 + year,
        999999,
      ]);
    }
    const rows = await runner.all<{ renewal_number: string }>(
      `SELECT renewal_number FROM lab_license_renewals
       WHERE department_id = ? AND renewal_year = ?`,
      [departmentId, year]
    );
    let maxFound = 0;
    for (const r of rows) {
      const raw = toAsciiDigits(String(r.renewal_number ?? '')).trim();
      const matches = raw.match(/\d+/g);
      if (matches && matches.length > 0) {
        const n = parseInt(matches[matches.length - 1], 10);
        if (!Number.isNaN(n) && n > maxFound) maxFound = n;
      }
    }
    return maxFound + 1;
  }

  async loadLabRenewals(departmentId: number, year?: number): Promise<LabRenewalDto[]> {
    const where = year ? 'WHERE r.department_id = ? AND r.renewal_year = ?' : 'WHERE r.department_id = ?';
    const params = year ? [departmentId, year] : [departmentId];
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT r.*, l.lab_name, l.license_number, t.name AS template_name
       FROM lab_license_renewals r
       INNER JOIN private_labs l ON l.id = r.lab_id
       LEFT JOIN templates t ON t.id = r.template_id
       ${where}
       ORDER BY r.id DESC`,
      params
    );
    return rows.map((r) => {
      const docxPath = String(r.docx_path ?? '');
      return {
        id: Number(r.id),
        departmentId: Number(r.department_id),
        labId: Number(r.lab_id),
        labName: String(r.lab_name ?? ''),
        licenseNumber: String(r.license_number ?? ''),
        templateId: r.template_id != null ? Number(r.template_id) : null,
        templateName: String(r.template_name ?? ''),
        createdByUserId: r.created_by_user_id != null ? Number(r.created_by_user_id) : null,
        renewalYear: Number(r.renewal_year),
        renewalNumber: String(r.renewal_number ?? ''),
        renewalDate: String(r.renewal_date ?? ''),
        validFrom: String(r.valid_from ?? ''),
        validUntil: String(r.valid_until ?? ''),
        feeAmount: String(r.fee_amount ?? ''),
        notes: String(r.notes ?? ''),
        docxPath,
        hasDocx: docxPath.trim().length > 0,
        renderedHtmlSnapshot: String(r.rendered_html_snapshot ?? ''),
        resolvedValues: parseJsonRecord(r.resolved_values_json),
        createdAt: String(r.created_at ?? ''),
      };
    });
  }

  async saveLabRenewalTx(
    tx: QueryRunner,
    input: {
      departmentId: number;
      labId: number;
      templateId: number | null;
      createdByUserId: number | null;
      renewalYear: number;
      renewalNumber: string;
      renewalDate: string;
      validFrom: string;
      validUntil: string;
      feeAmount: string;
      notes: string;
      docxPath: string;
      renderedHtmlSnapshot: string;
      resolvedValues: Record<string, string>;
    }
  ): Promise<number> {
    const now = new Date().toISOString();
    const row = await tx.get<{ id: number }>(
      `INSERT INTO lab_license_renewals
        (department_id, lab_id, template_id, created_by_user_id, renewal_year,
         renewal_number, renewal_date, valid_from, valid_until, fee_amount, notes,
         docx_path, rendered_html_snapshot, resolved_values_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [
        input.departmentId,
        input.labId,
        input.templateId,
        input.createdByUserId,
        input.renewalYear,
        input.renewalNumber,
        input.renewalDate,
        input.validFrom,
        input.validUntil,
        input.feeAmount,
        input.notes,
        input.docxPath,
        input.renderedHtmlSnapshot,
        JSON.stringify(input.resolvedValues),
        now,
      ]
    );

    // Update the private lab's expiry_date & mark active!
    await tx.run(
      `UPDATE private_labs SET expiry_date = ?, status = 'active', updated_at = ? WHERE id = ?`,
      [input.validUntil, now, input.labId]
    );

    return Number(row!.id);
  }

  async deleteLabRenewal(departmentId: number, id: number): Promise<void> {
    await this.db.run(
      'DELETE FROM lab_license_renewals WHERE id = ? AND department_id = ?',
      [id, departmentId]
    );
  }

  // ---------------- Unified Reusable Module Entities & Yearly Renewals ----------------
  private mapModuleEntity(
    r: Record<string, unknown>,
    values: Record<number, string> = {}
  ): ModuleEntityDto {
    const rawStatus = String(r.status ?? 'active');
    const status: ModuleEntityDto['status'] =
      rawStatus === 'expired' || rawStatus === 'suspended' || rawStatus === 'closed'
        ? rawStatus
        : 'active';
    return {
      id: Number(r.id),
      departmentId: Number(r.department_id),
      moduleKey: String(r.module_key ?? ''),
      licenseNumber: String(r.license_number ?? ''),
      name: String(r.name ?? ''),
      ownerName: String(r.owner_name ?? ''),
      directorName: String(r.director_name ?? ''),
      employeeId: r.employee_id != null ? Number(r.employee_id) : null,
      specialty: String(r.specialty ?? ''),
      address: String(r.address ?? ''),
      phone: String(r.phone ?? ''),
      issueDate: String(r.issue_date ?? ''),
      expiryDate: String(r.expiry_date ?? ''),
      status,
      notes: String(r.notes ?? ''),
      values,
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    };
  }

  async loadModuleEntities(departmentId: number, moduleKey: string): Promise<ModuleEntityDto[]> {
    const rows = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM module_entities WHERE department_id = ? AND module_key = ? ORDER BY id DESC',
      [departmentId, moduleKey]
    );
    if (rows.length === 0) return [];
    const entityIds = rows.map((r) => Number(r.id));
    const placeholders = entityIds.map(() => '?').join(', ');
    const valRows = await this.db.all<{ entity_id: number; var_id: number; value: string }>(
      `SELECT entity_id, var_id, value FROM module_entity_values WHERE entity_id IN (${placeholders})`,
      entityIds
    );
    const valMap = new Map<number, Record<number, string>>();
    for (const vr of valRows) {
      const eid = Number(vr.entity_id);
      if (!valMap.has(eid)) valMap.set(eid, {});
      valMap.get(eid)![Number(vr.var_id)] = String(vr.value ?? '');
    }
    return rows.map((r) => this.mapModuleEntity(r, valMap.get(Number(r.id)) ?? {}));
  }

  async getModuleEntityById(
    departmentId: number,
    moduleKey: string,
    id: number
  ): Promise<ModuleEntityDto | undefined> {
    const r = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM module_entities WHERE id = ? AND department_id = ? AND module_key = ?',
      [id, departmentId, moduleKey]
    );
    if (!r) return undefined;
    const valRows = await this.db.all<{ var_id: number; value: string }>(
      'SELECT var_id, value FROM module_entity_values WHERE entity_id = ?',
      [id]
    );
    const values: Record<number, string> = {};
    for (const vr of valRows) {
      values[Number(vr.var_id)] = String(vr.value ?? '');
    }
    return this.mapModuleEntity(r, values);
  }

  async saveModuleEntity(input: {
    id?: number;
    departmentId: number;
    moduleKey: string;
    licenseNumber?: string;
    name: string;
    ownerName?: string;
    directorName?: string;
    employeeId?: number | null;
    specialty?: string;
    address?: string;
    phone?: string;
    issueDate?: string;
    expiryDate?: string;
    status?: 'active' | 'expired' | 'suspended' | 'closed';
    notes?: string;
    values?: Record<string | number, string>;
  }): Promise<number> {
    const now = new Date().toISOString();
    return this.db.transaction(async (tx) => {
      let entityId: number;
      if (input.id) {
        entityId = input.id;
        await tx.run(
          `UPDATE module_entities
           SET license_number = ?, name = ?, owner_name = ?, director_name = ?,
               employee_id = ?, specialty = ?, address = ?, phone = ?,
               issue_date = ?, expiry_date = ?, status = ?, notes = ?, updated_at = ?
           WHERE id = ? AND department_id = ? AND module_key = ?`,
          [
            (input.licenseNumber ?? '').trim(),
            input.name.trim(),
            (input.ownerName ?? '').trim(),
            (input.directorName ?? '').trim(),
            input.employeeId ?? null,
            (input.specialty ?? '').trim(),
            (input.address ?? '').trim(),
            (input.phone ?? '').trim(),
            (input.issueDate ?? '').trim(),
            (input.expiryDate ?? '').trim(),
            input.status || 'active',
            (input.notes ?? '').trim(),
            now,
            entityId,
            input.departmentId,
            input.moduleKey,
          ]
        );
      } else {
        const row = await tx.get<{ id: number }>(
          `INSERT INTO module_entities
            (department_id, module_key, license_number, name, owner_name, director_name, employee_id,
             specialty, address, phone, issue_date, expiry_date, status, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
          [
            input.departmentId,
            input.moduleKey,
            (input.licenseNumber ?? '').trim(),
            input.name.trim(),
            (input.ownerName ?? '').trim(),
            (input.directorName ?? '').trim(),
            input.employeeId ?? null,
            (input.specialty ?? '').trim(),
            (input.address ?? '').trim(),
            (input.phone ?? '').trim(),
            (input.issueDate ?? '').trim(),
            (input.expiryDate ?? '').trim(),
            input.status || 'active',
            (input.notes ?? '').trim(),
            now,
            now,
          ]
        );
        entityId = Number(row!.id);
      }

      if (input.values) {
        for (const [k, val] of Object.entries(input.values)) {
          const varId = Number(k);
          if (Number.isNaN(varId) || varId <= 0) continue;
          const existing = await tx.get(
            'SELECT entity_id FROM module_entity_values WHERE entity_id = ? AND var_id = ?',
            [entityId, varId]
          );
          if (existing) {
            await tx.run(
              'UPDATE module_entity_values SET value = ? WHERE entity_id = ? AND var_id = ?',
              [String(val ?? ''), entityId, varId]
            );
          } else {
            await tx.run(
              'INSERT INTO module_entity_values (entity_id, var_id, value) VALUES (?, ?, ?)',
              [entityId, varId, String(val ?? '')]
            );
          }
        }
      }

      return entityId;
    });
  }

  async deleteModuleEntity(departmentId: number, moduleKey: string, id: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.run(
        `DELETE FROM module_renewals
         WHERE department_id = ? AND module_key = ? AND target_type = 'entity' AND target_id = ?`,
        [departmentId, moduleKey, id]
      );
      await tx.run(
        'DELETE FROM module_entities WHERE id = ? AND department_id = ? AND module_key = ?',
        [id, departmentId, moduleKey]
      );
    });
  }

  async nextModuleRenewalNumber(
    departmentId: number,
    moduleKey: string,
    year: number,
    tx?: QueryRunner
  ): Promise<number> {
    const runner = tx ?? this.db;
    if (runner.dialect === 'postgres' && tx) {
      let hash = 0;
      for (let i = 0; i < moduleKey.length; i++) {
        hash = ((hash << 5) - hash + moduleKey.charCodeAt(i)) | 0;
      }
      await tx.run('SELECT pg_advisory_xact_lock(?, ?)', [
        departmentId * 10000 + year,
        hash,
      ]);
    }
    const rows = await runner.all<{ renewal_number: string }>(
      `SELECT renewal_number FROM module_renewals
       WHERE department_id = ? AND module_key = ? AND renewal_year = ?`,
      [departmentId, moduleKey, year]
    );
    let maxFound = 0;
    for (const r of rows) {
      const raw = toAsciiDigits(String(r.renewal_number ?? '')).trim();
      const matches = raw.match(/\d+/g);
      if (matches && matches.length > 0) {
        const n = parseInt(matches[matches.length - 1], 10);
        if (!Number.isNaN(n) && n > maxFound) maxFound = n;
      }
    }
    return maxFound + 1;
  }

  async findExistingModuleRenewals(
    departmentId: number,
    moduleKey: string,
    targetType: 'entity' | 'employee',
    targetIds: number[],
    renewalYear: number,
    tx?: QueryRunner
  ): Promise<Array<{ targetId: number; renewalNumber: string; validUntil: string }>> {
    if (targetIds.length === 0) return [];
    const runner = tx ?? this.db;
    const placeholders = targetIds.map(() => '?').join(', ');
    const rows = await runner.all<{
      target_id: number;
      renewal_number: string;
      valid_until: string;
    }>(
      `SELECT target_id, renewal_number, valid_until
       FROM module_renewals
       WHERE department_id = ?
         AND module_key = ?
         AND target_type = ?
         AND renewal_year = ?
         AND target_id IN (${placeholders})`,
      [departmentId, moduleKey, targetType, renewalYear, ...targetIds]
    );
    return rows.map((r) => ({
      targetId: Number(r.target_id),
      renewalNumber: String(r.renewal_number ?? ''),
      validUntil: String(r.valid_until ?? ''),
    }));
  }

  async loadModuleRenewals(
    departmentId: number,
    moduleKey: string,
    year?: number
  ): Promise<ModuleRenewalDto[]> {
    const where = year
      ? 'WHERE r.department_id = ? AND r.module_key = ? AND r.renewal_year = ?'
      : 'WHERE r.department_id = ? AND r.module_key = ?';
    const params = year ? [departmentId, moduleKey, year] : [departmentId, moduleKey];
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT r.*, e.name AS entity_name, e.license_number AS entity_code,
              emp.employee_code AS emp_code, t.name AS template_name
       FROM module_renewals r
       LEFT JOIN module_entities e
         ON r.target_type = 'entity' AND e.id = r.target_id
       LEFT JOIN employees emp
         ON r.target_type = 'employee' AND emp.id = r.target_id
       LEFT JOIN templates t ON t.id = r.template_id
       ${where}
       ORDER BY r.id DESC`,
      params
    );

    const hasEmployeeTargets = rows.some((r) => r.target_type === 'employee');
    let empNameMap = new Map<number, string>();
    if (hasEmployeeTargets) {
      const [allEmps, preferredIds] = await Promise.all([
        this.loadEmployees(),
        this.getPreferredNameVarIds(),
      ]);
      empNameMap = new Map(
        allEmps.map((emp) => [emp.id, this.resolveEmployeeDisplayName(emp, preferredIds)])
      );
    }

    return rows.map((r) => {
      const docxPath = String(r.docx_path ?? '');
      const targetType: 'entity' | 'employee' =
        r.target_type === 'employee' ? 'employee' : 'entity';
      const targetId = Number(r.target_id);
      const targetName =
        targetType === 'employee'
          ? empNameMap.get(targetId) || String(r.emp_code ?? `#${targetId}`)
          : String(r.entity_name ?? `#${targetId}`);
      const targetCode =
        targetType === 'employee'
          ? String(r.emp_code ?? '')
          : String(r.entity_code ?? '');

      return {
        id: Number(r.id),
        departmentId: Number(r.department_id),
        moduleKey: String(r.module_key ?? ''),
        targetType,
        targetId,
        targetName,
        targetCode,
        templateId: r.template_id != null ? Number(r.template_id) : null,
        templateName: String(r.template_name ?? ''),
        createdByUserId: r.created_by_user_id != null ? Number(r.created_by_user_id) : null,
        renewalYear: Number(r.renewal_year),
        renewalNumber: String(r.renewal_number ?? ''),
        renewalDate: String(r.renewal_date ?? ''),
        validFrom: String(r.valid_from ?? ''),
        validUntil: String(r.valid_until ?? ''),
        feeAmount: String(r.fee_amount ?? ''),
        notes: String(r.notes ?? ''),
        docxPath,
        hasDocx: docxPath.trim().length > 0,
        renderedHtmlSnapshot: String(r.rendered_html_snapshot ?? ''),
        resolvedValues: parseJsonRecord(r.resolved_values_json),
        createdAt: String(r.created_at ?? ''),
      };
    });
  }

  async saveModuleRenewalTx(
    tx: QueryRunner,
    input: {
      departmentId: number;
      moduleKey: string;
      targetType: 'entity' | 'employee';
      targetId: number;
      templateId: number | null;
      createdByUserId: number | null;
      renewalYear: number;
      renewalNumber: string;
      renewalDate: string;
      validFrom: string;
      validUntil: string;
      feeAmount: string;
      notes: string;
      docxPath: string;
      renderedHtmlSnapshot: string;
      resolvedValues: Record<string, string>;
      enforceUniqueYear?: boolean;
    }
  ): Promise<number> {
    const now = new Date().toISOString();
    const enforceUniqueYear = input.enforceUniqueYear !== false;
    const row = await tx.get<{ id: number }>(
      `INSERT INTO module_renewals
        (department_id, module_key, target_type, target_id, template_id, created_by_user_id,
         renewal_year, renewal_number, renewal_date, valid_from, valid_until, fee_amount, notes,
         docx_path, rendered_html_snapshot, resolved_values_json, enforce_unique_year, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [
        input.departmentId,
        input.moduleKey,
        input.targetType,
        input.targetId,
        input.templateId,
        input.createdByUserId,
        input.renewalYear,
        input.renewalNumber,
        input.renewalDate,
        input.validFrom,
        input.validUntil,
        input.feeAmount,
        input.notes,
        input.docxPath,
        input.renderedHtmlSnapshot,
        JSON.stringify(input.resolvedValues),
        enforceUniqueYear ? 1 : 0,
        now,
      ]
    );

    if (input.targetType === 'entity' && input.validUntil.trim()) {
      await tx.run(
        `UPDATE module_entities
         SET expiry_date = ?, status = 'active', updated_at = ?
         WHERE id = ? AND department_id = ? AND module_key = ?`,
        [input.validUntil, now, input.targetId, input.departmentId, input.moduleKey]
      );
    }

    return Number(row!.id);
  }

  async deleteModuleRenewal(
    departmentId: number,
    moduleKey: string,
    id: number
  ): Promise<{ docxPath: string } | null> {
    return this.db.transaction(async (tx) => {
      const existing = await tx.get<{
        id: number;
        target_type: string;
        target_id: number;
        docx_path: string;
      }>(
        `SELECT id, target_type, target_id, docx_path
         FROM module_renewals
         WHERE id = ? AND department_id = ? AND module_key = ?`,
        [id, departmentId, moduleKey]
      );
      if (!existing) return null;

      await tx.run(
        'DELETE FROM module_renewals WHERE id = ? AND department_id = ? AND module_key = ?',
        [id, departmentId, moduleKey]
      );

      if (existing.target_type === 'entity') {
        const latest = await tx.get<{ valid_until: string }>(
          `SELECT valid_until FROM module_renewals
           WHERE department_id = ? AND module_key = ? AND target_type = 'entity' AND target_id = ?
           ORDER BY renewal_year DESC, id DESC LIMIT 1`,
          [departmentId, moduleKey, Number(existing.target_id)]
        );
        if (latest?.valid_until) {
          await tx.run(
            `UPDATE module_entities SET expiry_date = ?, updated_at = ?
             WHERE id = ? AND department_id = ? AND module_key = ?`,
            [
              latest.valid_until,
              new Date().toISOString(),
              Number(existing.target_id),
              departmentId,
              moduleKey,
            ]
          );
        }
      }

      return { docxPath: String(existing.docx_path ?? '') };
    });
  }

  getDbAdapter(): DbAdapter {
    return this.db;
  }
}
