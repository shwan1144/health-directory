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

export interface UserDepartmentMembership {
  departmentId: number;
  deptRole: 'dept_admin' | 'staff';
  departmentCode?: string;
  departmentNameCkb?: string;
  departmentNameEn?: string;
  canManageEmployees?: boolean;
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
  moduleKey?: string;
  entityId?: number | null;
  targetName?: string;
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

export interface CustomFontDto {
  id: number;
  fontName: string;
  fileName: string;
  urlPath: string;
  createdAt: string;
}

// ---------------- Electronic Correspondence ----------------
export type LetterStatus = 'draft' | 'open' | 'completed' | 'rejected';
export type LetterRouteStatus =
  | 'pending'
  | 'forwarded'
  | 'completed'
  | 'returned'
  | 'rejected'
  | 'closed';
export type LetterAction =
  | 'create'
  | 'send'
  | 'forward'
  | 'approve'
  | 'return'
  | 'complete'
  | 'reject'
  | 'comment';
export type LetterBox = 'inbox' | 'sent' | 'closed' | 'drafts' | 'all';

export interface LetterSummaryDto {
  id: number;
  refNo: string;
  subject: string;
  priority: 'normal' | 'urgent';
  status: LetterStatus;
  fromDepartmentId: number | null;
  fromDepartmentName: string;
  createdByName: string;
  sentAt: string;
  closedAt: string;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
  currentLocations: Array<{ departmentId: number; departmentName: string; since: string }>;
  myRoute: {
    id: number;
    status: LetterRouteStatus;
    kind: string;
    isRead: boolean;
    receivedAt: string;
    fromDepartmentName: string;
  } | null;
}

export interface LetterDetailDto extends LetterSummaryDto {
  body: string;
  contractId: number | null;
  renderedHtml: string;
  routes: Array<{
    id: number;
    departmentId: number;
    departmentName: string;
    fromDepartmentId: number | null;
    fromDepartmentName: string;
    kind: string;
    status: LetterRouteStatus;
    isRead: boolean;
    receivedAt: string;
    actedAt: string;
  }>;
  actions: Array<{
    id: number;
    action: LetterAction;
    departmentId: number | null;
    departmentName: string;
    userId: number | null;
    userName: string;
    targetDepartmentIds: number[];
    targetDepartmentNames: string;
    note: string;
    signatureData: string;
    createdAt: string;
  }>;
  attachments: Array<{
    id: number;
    departmentId: number | null;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedByName: string;
    createdAt: string;
  }>;
}

export interface RoutableDepartmentDto {
  id: number;
  code: string;
  nameCkb: string;
  nameEn: string;
}

export interface LetterCounts {
  inbox: number;
  unread: number;
  sent: number;
  drafts: number;
}

export interface MigrationSummary {
  variablesImported: number;
  employeesImported: number;
  templatesImported: number;
  contractsImported: number;
  usersImported: number;
  settingsImported: number;
  notes: string[];
}
