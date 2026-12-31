import type {
  AuditLogDto,
  ContractDto,
  CustomFontDto,
  DepartmentDto,
  EmployeeDto,
  LabRenewalDto,
  LetterAction,
  LetterBox,
  LetterCounts,
  LetterDetailDto,
  LetterSummaryDto,
  MigrationSummary,
  RoutableDepartmentDto,
  ModuleEntityDto,
  ModuleRenewalDto,
  ModuleTargetType,
  PermissionDefDto,
  PrivateLabDto,
  TemplateDto,
  UserDto,
  VariableDefDto,
} from '../types';

let currentDepartmentId: number | null = null;

export function setApiDepartmentId(deptId: number | null) {
  currentDepartmentId = deptId;
}

export function getApiDepartmentId(): number | null {
  return currentDepartmentId;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json' };

  if (currentDepartmentId != null) {
    headers['X-Department-Id'] = String(currentDepartmentId);
  }

  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data.error || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  authStatus: () =>
    request<{
      needsFirstSetup: boolean;
      user: UserDto | null;
      settings: Record<string, string>;
      customFonts: CustomFontDto[];
    }>('/api/auth/status'),

  setupAdmin: (body: { username: string; fullName: string; password: string }) =>
    request<{ user: UserDto; recoveryCode: string }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { username: string; password: string }) =>
    request<{ user: UserDto }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resetWithRecovery: (body: {
    recoveryCode: string;
    username: string;
    newPassword: string;
  }) =>
    request<{ ok: boolean }>('/api/auth/reset-with-recovery', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Departments & Audit
  getDepartments: () => request<{ departments: DepartmentDto[] }>('/api/departments'),

  getDirectorateOverview: () =>
    request<{
      totals: {
        departments: number;
        employees: number;
        users: number;
        documents: number;
        privateLabs: number;
      };
      deptStats: Array<{
        departmentId: number;
        documentsCount: number;
        templatesCount: number;
        membersCount: number;
        privateLabsCount: number;
      }>;
    }>('/api/departments/overview'),

  // Dynamic Department Permissions
  getPermissions: () =>
    request<{ permissions: PermissionDefDto[] }>('/api/departments/permissions'),

  savePermission: (p: {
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
  }) =>
    request<{ id: number; permissions: PermissionDefDto[] }>(
      p.id ? `/api/departments/permissions/${p.id}` : '/api/departments/permissions',
      {
        method: p.id ? 'PUT' : 'POST',
        body: JSON.stringify(p),
      }
    ),

  deletePermission: (id: number) =>
    request<{ ok: boolean; permissions: PermissionDefDto[] }>(
      `/api/departments/permissions/${id}`,
      { method: 'DELETE' }
    ),

  saveDepartment: (d: {
    id?: number;
    code: string;
    nameCkb: string;
    nameEn?: string;
    description?: string;
    permissions?: string[];
    canManageEmployees?: boolean;
    hasPrivateLicenses?: boolean;
    isActive?: boolean;
    seedStarterVars?: boolean;
  }) =>
    request<{ id: number; departments: DepartmentDto[] }>(
      d.id ? `/api/departments/${d.id}` : '/api/departments',
      {
        method: d.id ? 'PUT' : 'POST',
        body: JSON.stringify(d),
      }
    ),

  deleteDepartment: (id: number) =>
    request<{ ok: boolean; departments: DepartmentDto[] }>(`/api/departments/${id}`, {
      method: 'DELETE',
    }),

  getAuditLogs: (all = false) =>
    request<{ logs: AuditLogDto[] }>(`/api/departments/audit-logs?all=${all ? '1' : '0'}`),

  // Settings
  getSettings: () =>
    request<{
      settings: Record<string, string>;
      customFonts: CustomFontDto[];
      dbDialect: string;
    }>('/api/settings'),

  setLanguage: (language: 'ckb' | 'en') =>
    request<{ language: string }>('/api/settings/language', {
      method: 'PUT',
      body: JSON.stringify({ language }),
    }),

  updateSettings: (settings: Record<string, string>) =>
    request<{ settings: Record<string, string> }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),

  uploadFont: (file: File, fontName: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (fontName.trim()) fd.append('fontName', fontName.trim());
    return request<{ customFonts: CustomFontDto[] }>('/api/settings/fonts', {
      method: 'POST',
      body: fd,
    });
  },

  deleteFont: (id: number) =>
    request<{ ok: boolean }>(`/api/settings/fonts/${id}`, { method: 'DELETE' }),

  migrateDesktop: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; summary: MigrationSummary }>(
      '/api/settings/migrate-desktop',
      { method: 'POST', body: fd }
    );
  },

  // Variables
  getVariables: () => request<{ variables: VariableDefDto[] }>('/api/variables'),

  getGlobalVariables: () => request<{ variables: VariableDefDto[] }>('/api/variables/global'),

  saveVariable: (v: Partial<VariableDefDto> & { id?: number }) =>
    request<{ id: number; variables: VariableDefDto[] }>(
      v.id ? `/api/variables/${v.id}` : '/api/variables',
      {
        method: v.id ? 'PUT' : 'POST',
        body: JSON.stringify(v),
      }
    ),

  saveGlobalVariable: (v: Partial<VariableDefDto> & { id?: number }) =>
    request<{ id: number; variables: VariableDefDto[] }>(
      v.id ? `/api/variables/global/${v.id}` : '/api/variables/global',
      {
        method: v.id ? 'PUT' : 'POST',
        body: JSON.stringify(v),
      }
    ),

  swapVariables: (idA: number, idB: number) =>
    request<{ variables: VariableDefDto[] }>('/api/variables/swap', {
      method: 'POST',
      body: JSON.stringify({ idA, idB }),
    }),

  swapGlobalVariables: (idA: number, idB: number) =>
    request<{ variables: VariableDefDto[] }>('/api/variables/global/swap', {
      method: 'POST',
      body: JSON.stringify({ idA, idB }),
    }),

  deleteVariable: (id: number) =>
    request<{ ok: boolean; variables: VariableDefDto[] }>(`/api/variables/${id}`, {
      method: 'DELETE',
    }),

  deleteGlobalVariable: (id: number) =>
    request<{ ok: boolean; variables: VariableDefDto[] }>(`/api/variables/global/${id}`, {
      method: 'DELETE',
    }),

  // Shared Employees
  getEmployees: () =>
    request<{ employees: EmployeeDto[]; canManageEmployees: boolean }>('/api/employees'),

  saveEmployee: (e: {
    id?: number;
    employeeCode: string;
    isActive: boolean;
    notes: string;
    values: Record<number, string>;
  }) =>
    request<{ id: number; employees: EmployeeDto[] }>(
      e.id ? `/api/employees/${e.id}` : '/api/employees',
      {
        method: e.id ? 'PUT' : 'POST',
        body: JSON.stringify(e),
      }
    ),

  deleteEmployee: (id: number) =>
    request<{ ok: boolean; employees: EmployeeDto[] }>(`/api/employees/${id}`, {
      method: 'DELETE',
    }),

  // Templates
  getTemplates: () => request<{ templates: TemplateDto[] }>('/api/templates'),

  saveTemplate: (t: {
    id?: number;
    moduleKey?: string;
    name: string;
    htmlBody: string;
    headerHtml: string;
    footerHtml: string;
    pageCss: string;
    isDefault?: boolean;
  }) =>
    request<{ id: number; templates: TemplateDto[] }>(
      t.id ? `/api/templates/${t.id}` : '/api/templates',
      {
        method: t.id ? 'PUT' : 'POST',
        body: JSON.stringify(t),
      }
    ),

  importDocxTemplate: (file: File, name: string, moduleKey?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (name.trim()) fd.append('name', name.trim());
    if (moduleKey?.trim()) fd.append('moduleKey', moduleKey.trim());
    return request<{ id: number; templates: TemplateDto[] }>(
      '/api/templates/import-docx',
      { method: 'POST', body: fd }
    );
  },

  attachDocxToTemplate: (id: number, file: File, overwriteHtml: boolean) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('overwriteHtml', overwriteHtml ? '1' : '0');
    return request<{ id: number; templates: TemplateDto[] }>(
      `/api/templates/${id}/attach-docx`,
      { method: 'POST', body: fd }
    );
  },

  uploadTemplateAsset: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ fileName: string; urlPath: string }>(
      '/api/templates/upload-asset',
      { method: 'POST', body: fd }
    );
  },

  setDefaultTemplate: (id: number) =>
    request<{ templates: TemplateDto[] }>(`/api/templates/${id}/set-default`, {
      method: 'POST',
    }),

  rescanTemplate: (id: number) =>
    request<{ templates: TemplateDto[] }>(`/api/templates/${id}/rescan`, {
      method: 'POST',
    }),

  previewTemplate: (id: number, values?: Record<string, string>) =>
    request<{ html: string; values: Record<string, string> }>(
      `/api/templates/${id}/preview`,
      {
        method: 'POST',
        body: JSON.stringify({ values: values ?? {} }),
      }
    ),

  deleteTemplate: (id: number) =>
    request<{ ok: boolean; templates: TemplateDto[] }>(`/api/templates/${id}`, {
      method: 'DELETE',
    }),

  // Documents / Contracts
  getContracts: (params?: { year?: number; employeeId?: number }) => {
    const qs = new URLSearchParams();
    if (params?.year) qs.set('year', String(params.year));
    if (params?.employeeId) qs.set('employeeId', String(params.employeeId));
    const q = qs.toString();
    return request<{ contracts: ContractDto[] }>(
      `/api/contracts${q ? `?${q}` : ''}`
    );
  },

  getNextSequences: (year: number) =>
    request<{ year: number; sequences: Record<number, number> }>(
      `/api/contracts/next-sequences?year=${year}`
    ),

  generateSingleContract: (body: {
    targetMode?: 'employee' | 'entity' | 'general';
    employeeId?: number | null;
    moduleKey?: string;
    entityId?: number | null;
    orderRecipient?: string;
    orderSubject?: string;
    orderCc?: string;
    templateId: number;
    year: number;
    contractValues: Record<number, string>;
    globalOverrides: Record<string, string>;
  }) =>
    request<{ contract: ContractDto }>('/api/contracts/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  generateBatchContracts: (body: {
    employeeIds?: number[];
    moduleKey?: string;
    entityIds?: number[];
    templateId: number;
    year: number;
    prefix: string;
    startSequence: number;
    contractValues: Record<number, string>;
    globalOverrides: Record<string, string>;
  }) =>
    request<{ batchId: string; count: number; contracts: ContractDto[] }>(
      '/api/contracts/generate-batch',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  deleteContract: (id: number) =>
    request<{ ok: boolean }>(`/api/contracts/${id}`, { method: 'DELETE' }),

  // Private Lab Licenses & Yearly Renewals
  getLicenses: (year?: number) =>
    request<{
      labs: PrivateLabDto[];
      renewals: LabRenewalDto[];
      nextRenewalNumber: number;
    }>(`/api/licenses${year ? `?year=${year}` : ''}`),

  savePrivateLab: (lab: {
    id?: number;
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
  }) =>
    request<{ id: number; labs: PrivateLabDto[] }>(
      lab.id ? `/api/licenses/labs/${lab.id}` : '/api/licenses/labs',
      {
        method: lab.id ? 'PUT' : 'POST',
        body: JSON.stringify(lab),
      }
    ),

  deletePrivateLab: (id: number) =>
    request<{ ok: boolean; labs: PrivateLabDto[] }>(`/api/licenses/labs/${id}`, {
      method: 'DELETE',
    }),

  renewPrivateLabs: (body: {
    labIds: number[];
    renewalYear: number;
    renewalDate: string;
    validFrom: string;
    validUntil: string;
    feeAmount: string;
    notes: string;
    templateId?: number | null;
  }) =>
    request<{ count: number; renewals: LabRenewalDto[]; labs: PrivateLabDto[] }>(
      '/api/licenses/renew',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  deleteLabRenewal: (id: number) =>
    request<{ ok: boolean }>(`/api/licenses/renewals/${id}`, { method: 'DELETE' }),

  // Generic Reusable Module Entities & Yearly Renewals (strict no-duplicate)
  getModuleData: (moduleKey: string, year?: number) =>
    request<{
      module: PermissionDefDto;
      entities: ModuleEntityDto[];
      renewals: ModuleRenewalDto[];
      nextRenewalNumber: number;
      variables?: VariableDefDto[];
    }>(`/api/modules/${encodeURIComponent(moduleKey)}${year ? `?year=${year}` : ''}`),

  saveModuleEntity: (
    moduleKey: string,
    entity: {
      id?: number;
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
      status: 'active' | 'expired' | 'suspended' | 'closed';
      notes?: string;
      values?: Record<number, string>;
    }
  ) =>
    request<{ id: number; entities: ModuleEntityDto[] }>(
      entity.id
        ? `/api/modules/${encodeURIComponent(moduleKey)}/entities/${entity.id}`
        : `/api/modules/${encodeURIComponent(moduleKey)}/entities`,
      {
        method: entity.id ? 'PUT' : 'POST',
        body: JSON.stringify(entity),
      }
    ),

  deleteModuleEntity: (moduleKey: string, id: number) =>
    request<{ ok: boolean; entities: ModuleEntityDto[] }>(
      `/api/modules/${encodeURIComponent(moduleKey)}/entities/${id}`,
      { method: 'DELETE' }
    ),

  renewModuleTargets: (
    moduleKey: string,
    body: {
      targetIds: number[];
      renewalYear: number;
      renewalDate: string;
      validFrom: string;
      validUntil: string;
      feeAmount: string;
      notes: string;
      templateId?: number | null;
      contractValues?: Record<number, string>;
      globalOverrides?: Record<string, string>;
    }
  ) =>
    request<{
      count: number;
      renewals: ModuleRenewalDto[];
      entities: ModuleEntityDto[];
    }>(`/api/modules/${encodeURIComponent(moduleKey)}/renew`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteModuleRenewal: (moduleKey: string, id: number) =>
    request<{ ok: boolean }>(
      `/api/modules/${encodeURIComponent(moduleKey)}/renewals/${id}`,
      { method: 'DELETE' }
    ),

  // Users (Super Admin)
  getUsers: () => request<{ users: UserDto[] }>('/api/users'),

  createUser: (body: {
    username: string;
    fullName: string;
    password: string;
    isSuperAdmin: boolean;
    isActive: boolean;
    memberships: Array<{ departmentId: number; deptRole: 'dept_admin' | 'staff' }>;
  }) =>
    request<{ id: number; users: UserDto[] }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateUser: (
    id: number,
    body: {
      username: string;
      fullName: string;
      isSuperAdmin: boolean;
      isActive: boolean;
      memberships: Array<{ departmentId: number; deptRole: 'dept_admin' | 'staff' }>;
    }
  ) =>
    request<{ users: UserDto[] }>(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  resetUserPassword: (id: number, newPassword: string) =>
    request<{ ok: boolean }>(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),

  deleteUser: (id: number) =>
    request<{ users: UserDto[] }>(`/api/users/${id}`, { method: 'DELETE' }),

  // Electronic Correspondence (هاتوچۆی نووسراو)
  getLetterDepartments: () =>
    request<{ departments: RoutableDepartmentDto[] }>('/api/correspondence/departments'),

  getLetterCounts: () => request<LetterCounts>('/api/correspondence/counts'),

  getLetters: (box: LetterBox) =>
    request<{ letters: LetterSummaryDto[] }>(`/api/correspondence?box=${box}`),

  getLetter: (id: number) =>
    request<{ letter: LetterDetailDto }>(`/api/correspondence/${id}`),

  createLetter: (form: FormData) =>
    request<{ id: number; letter: LetterDetailDto }>('/api/correspondence', {
      method: 'POST',
      body: form,
    }),

  updateLetterDraft: (
    id: number,
    body: { subject: string; body: string; priority: 'normal' | 'urgent' }
  ) =>
    request<{ letter: LetterDetailDto }>(`/api/correspondence/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteLetterDraft: (id: number) =>
    request<{ ok: boolean }>(`/api/correspondence/${id}`, { method: 'DELETE' }),

  uploadLetterAttachments: (id: number, form: FormData) =>
    request<{ letter: LetterDetailDto }>(`/api/correspondence/${id}/attachments`, {
      method: 'POST',
      body: form,
    }),

  deleteLetterAttachment: (attId: number) =>
    request<{ ok: boolean }>(`/api/correspondence/attachments/${attId}`, { method: 'DELETE' }),

  letterAction: (
    id: number,
    body: {
      action: LetterAction;
      note?: string;
      targetDepartmentIds?: number[];
      sign?: boolean;
    }
  ) =>
    request<{ delivered: number[]; letter: LetterDetailDto }>(
      `/api/correspondence/${id}/actions`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  getMySignature: () =>
    request<{ signatureData: string }>('/api/correspondence/signature/me'),

  saveMySignature: (signatureData: string) =>
    request<{ ok: boolean; signatureData: string }>('/api/correspondence/signature/me', {
      method: 'PUT',
      body: JSON.stringify({ signatureData }),
    }),

  deleteMySignature: () =>
    request<{ ok: boolean }>('/api/correspondence/signature/me', { method: 'DELETE' }),
};
