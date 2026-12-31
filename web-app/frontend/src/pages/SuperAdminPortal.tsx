import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Building2,
  Check,
  Copy,
  Database,
  Download,
  FileText,
  FlaskConical,
  Globe,
  KeyRound,
  LayoutGrid,
  Pencil,
  Plus,
  Settings2,
  ShieldCheck,
  Sliders,
  Trash2,
  Type,
  Upload,
  Users as UsersIcon,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { VariableModal } from '../components/VariableModal';
import type { AppStrings } from '../i18n/strings';
import type {
  AuditLogDto,
  CustomFontDto,
  DepartmentDto,
  MigrationSummary,
  ModuleTargetType,
  PermissionDefDto,
  UserDto,
  VariableDefDto,
} from '../types';

export type PortalTabKey =
  | 'overview'
  | 'departments'
  | 'permissions'
  | 'users'
  | 'global-vars'
  | 'audit'
  | 'system';

interface Props {
  activeTab: PortalTabKey;
  lang: 'ckb' | 'en';
  departments: DepartmentDto[];
  permissions: PermissionDefDto[];
  users: UserDto[];
  globalVariables: VariableDefDto[];
  currentUser: UserDto;
  settings: Record<string, string>;
  customFonts: CustomFontDto[];
  dbDialect: string;
  s: AppStrings;
  onEnterDepartment: (dept: DepartmentDto) => void;
  onDepartmentsChanged: (depts: DepartmentDto[]) => void;
  onPermissionsChanged: (perms: PermissionDefDto[]) => void;
  onUsersChanged: (users: UserDto[]) => void;
  onGlobalVariablesChanged: (vars: VariableDefDto[]) => void;
  onSettingsChanged: (settings: Record<string, string>) => void;
  onFontsChanged: (fonts: CustomFontDto[]) => void;
  onRefreshAll: () => Promise<void>;
}

export function SuperAdminPortal({
  activeTab,
  lang,
  departments,
  permissions,
  users,
  globalVariables,
  currentUser,
  settings,
  customFonts,
  dbDialect,
  s,
  onEnterDepartment,
  onDepartmentsChanged,
  onPermissionsChanged,
  onUsersChanged,
  onGlobalVariablesChanged,
  onSettingsChanged,
  onFontsChanged,
  onRefreshAll,
}: Props) {
  const [overview, setOverview] = useState<{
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
  } | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [error, setError] = useState('');
  const [busyMsg, setBusyMsg] = useState('');

  // Department modal (uses dynamic permission keys!)
  const [editingDept, setEditingDept] = useState<DepartmentDto | null | undefined>(undefined);
  const [deptForm, setDeptForm] = useState({
    code: '',
    nameCkb: '',
    nameEn: '',
    description: '',
    permissions: ['documents.batch_print', 'templates.manage'] as string[],
    isActive: true,
  });

  // Dynamic Permission & Renewal Module modal
  const [editingPerm, setEditingPerm] = useState<PermissionDefDto | null | undefined>(undefined);
  const [permForm, setPermForm] = useState({
    permKey: '',
    labelCkb: '',
    labelEn: '',
    description: '',
    category: 'custom',
    targetType: 'none' as ModuleTargetType,
    hasRenewal: true,
    allowDuplicateRenewal: false,
    linkToEmployee: false,
    renewalPeriodMonths: 12,
    expiryWarningDays: 30,
    entityLabelCkb: '',
    entityLabelEn: '',
    isActive: true,
  });

  // User modal (Super Admin / Head of Dept / Staff + Password)
  const [editingUser, setEditingUser] = useState<UserDto | null | undefined>(undefined);
  const [userForm, setUserForm] = useState({
    username: '',
    fullName: '',
    password: '',
    isSuperAdmin: false,
    isActive: true,
    memberships: {} as Record<number, 'none' | 'dept_admin' | 'staff'>,
  });

  // Global Variables (shared across all departments)
  const [globalDrafts, setGlobalDrafts] = useState<Record<number, string>>({});
  const [editingGlobalVar, setEditingGlobalVar] = useState<VariableDefDto | null | undefined>(
    undefined
  );

  useEffect(() => {
    const m: Record<number, string> = {};
    for (const v of globalVariables) {
      m[v.id] = v.defaultValue;
    }
    setGlobalDrafts(m);
  }, [globalVariables]);

  const handleSaveGlobalValues = async () => {
    setBusyMsg(s.save);
    setError('');
    try {
      let latest = globalVariables;
      for (const v of globalVariables) {
        const nextVal = globalDrafts[v.id] ?? v.defaultValue;
        if (nextVal !== v.defaultValue) {
          const res = await api.saveGlobalVariable({ ...v, defaultValue: nextVal });
          latest = res.variables;
        }
      }
      onGlobalVariablesChanged(latest);
      setBusyMsg(s.savedOk);
      setTimeout(() => setBusyMsg(''), 1500);
    } catch (e) {
      setError(String(e));
      setBusyMsg('');
    }
  };

  // System tab
  const [includeArchive, setIncludeArchive] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationSummary, setMigrationSummary] = useState<MigrationSummary | null>(null);
  const [fontNameInput, setFontNameInput] = useState('');
  const migrateFileRef = useRef<HTMLInputElement>(null);
  const fontFileRef = useRef<HTMLInputElement>(null);

  const loadOverview = () => {
    api
      .getDirectorateOverview()
      .then(setOverview)
      .catch(() => undefined);
  };

  useEffect(() => {
    if (activeTab === 'overview' || activeTab === 'departments') {
      loadOverview();
    }
    if (activeTab === 'audit') {
      api
        .getAuditLogs(true)
        .then((res) => setAuditLogs(res.logs))
        .catch(() => undefined);
    }
  }, [activeTab, departments.length, users.length]);

  const statForDept = (deptId: number) =>
    overview?.deptStats.find((x) => x.departmentId === deptId);

  const openCreateDept = () => {
    setError('');
    setDeptForm({
      code: '',
      nameCkb: '',
      nameEn: '',
      description: '',
      permissions: ['documents.orders', 'documents.batch_print', 'templates.manage'],
      isActive: true,
    });
    setEditingDept(null);
  };

  const openEditDept = (d: DepartmentDto) => {
    setError('');
    setDeptForm({
      code: d.code,
      nameCkb: d.nameCkb,
      nameEn: d.nameEn,
      description: d.description,
      permissions: [...d.permissions],
      isActive: d.isActive,
    });
    setEditingDept(d);
  };

  const toggleDeptPerm = (key: string) => {
    setDeptForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(key)
        ? prev.permissions.filter((k) => k !== key)
        : [...prev.permissions, key],
    }));
  };

  const openCreatePerm = () => {
    setError('');
    setPermForm({
      permKey: '',
      labelCkb: '',
      labelEn: '',
      description: '',
      category: 'module',
      targetType: 'entity',
      hasRenewal: true,
      allowDuplicateRenewal: false,
      linkToEmployee: false,
      renewalPeriodMonths: 12,
      expiryWarningDays: 30,
      entityLabelCkb: '',
      entityLabelEn: '',
      isActive: true,
    });
    setEditingPerm(null);
  };

  const openEditPerm = (p: PermissionDefDto) => {
    setError('');
    setPermForm({
      permKey: p.permKey,
      labelCkb: p.labelCkb,
      labelEn: p.labelEn,
      description: p.description,
      category: p.category,
      targetType: p.targetType,
      hasRenewal: p.hasRenewal,
      allowDuplicateRenewal: p.allowDuplicateRenewal,
      linkToEmployee: p.linkToEmployee,
      renewalPeriodMonths: p.renewalPeriodMonths || 12,
      expiryWarningDays: p.expiryWarningDays || 30,
      entityLabelCkb: p.entityLabelCkb || '',
      entityLabelEn: p.entityLabelEn || '',
      isActive: p.isActive,
    });
    setEditingPerm(p);
  };

  const handleSavePerm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.savePermission({
        id: editingPerm?.id,
        ...permForm,
      });
      onPermissionsChanged(res.permissions);
      setEditingPerm(undefined);
    } catch (err) {
      setError(String(err));
    }
  };

  const permLabel = (key: string) => {
    const found = permissions.find((p) => p.permKey === key);
    if (!found) return key;
    return lang === 'ckb' ? found.labelCkb : found.labelEn || found.labelCkb;
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.saveDepartment({
        id: editingDept?.id,
        ...deptForm,
        seedStarterVars: !editingDept,
      });
      onDepartmentsChanged(res.departments);
      setEditingDept(undefined);
      loadOverview();
    } catch (err) {
      setError(String(err));
    }
  };

  const openCreateUser = () => {
    setError('');
    const mem: Record<number, 'none' | 'dept_admin' | 'staff'> = {};
    for (const d of departments) mem[d.id] = 'none';
    setUserForm({
      username: '',
      fullName: '',
      password: '',
      isSuperAdmin: false,
      isActive: true,
      memberships: mem,
    });
    setEditingUser(null);
  };

  const openEditUser = (u: UserDto) => {
    setError('');
    const mem: Record<number, 'none' | 'dept_admin' | 'staff'> = {};
    for (const d of departments) mem[d.id] = 'none';
    for (const m of u.memberships) mem[m.departmentId] = m.deptRole;
    setUserForm({
      username: u.username,
      fullName: u.fullName,
      password: '',
      isSuperAdmin: u.isSuperAdmin,
      isActive: u.isActive,
      memberships: mem,
    });
    setEditingUser(u);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const memberships = Object.entries(userForm.memberships)
      .filter(([, role]) => role === 'dept_admin' || role === 'staff')
      .map(([deptId, role]) => ({
        departmentId: Number(deptId),
        deptRole: role as 'dept_admin' | 'staff',
      }));

    try {
      if (editingUser) {
        const res = await api.updateUser(editingUser.id, {
          username: userForm.username,
          fullName: userForm.fullName,
          isSuperAdmin: userForm.isSuperAdmin,
          isActive: userForm.isActive,
          memberships,
        });
        onUsersChanged(res.users);
      } else {
        const res = await api.createUser({
          username: userForm.username,
          fullName: userForm.fullName,
          password: userForm.password,
          isSuperAdmin: userForm.isSuperAdmin,
          isActive: userForm.isActive,
          memberships,
        });
        onUsersChanged(res.users);
      }
      setEditingUser(undefined);
    } catch (err) {
      setError(String(err));
    }
  };

  const updateSetting = async (key: string, value: string) => {
    setError('');
    try {
      const res = await api.updateSettings({ [key]: value });
      onSettingsChanged(res.settings);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleMigrateDesktop = async (file: File) => {
    setMigrating(true);
    setError('');
    setMigrationSummary(null);
    try {
      const res = await api.migrateDesktop(file);
      setMigrationSummary(res.summary);
      await onRefreshAll();
      loadOverview();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === 'desktop_already_migrated' ? s.migrateAlreadyDoneError : msg);
    } finally {
      setMigrating(false);
    }
  };

  const documentFont = settings.document_font || 'Calibri';
  const inputCls =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}
      {busyMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          {busyMsg}
        </div>
      )}

      {/* ==================== OVERVIEW TAB ==================== */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                {s.superAdminPortal}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{s.appTitle}</p>
            </div>
            <button
              type="button"
              onClick={openCreateDept}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {s.addDepartment}
            </button>
          </div>

          {/* Directorate-wide KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              {
                label: s.tabDepartments,
                val: overview?.totals.departments ?? departments.length,
                icon: Building2,
                color: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-400',
              },
              {
                label: s.navEmployees,
                val: overview?.totals.employees ?? 0,
                icon: UsersIcon,
                color: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400',
              },
              {
                label: s.tabUsers,
                val: overview?.totals.users ?? users.length,
                icon: ShieldCheck,
                color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400',
              },
              {
                label: s.navHistory,
                val: overview?.totals.documents ?? 0,
                icon: FileText,
                color: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
              },
              {
                label: s.totalPrivateLabs,
                val: overview?.totals.privateLabs ?? 0,
                icon: FlaskConical,
                color: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400',
              },
            ].map((st) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.label}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {st.label}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                      {st.val}
                    </p>
                  </div>
                  <div className={`rounded-xl p-2.5 ${st.color}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Department Workspace Launcher Cards */}
          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-200">
              <LayoutGrid className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {s.tabDepartments}
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {departments.map((d) => {
                const st = statForDept(d.id);
                return (
                  <div
                    key={d.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                            {lang === 'ckb' ? d.nameCkb : d.nameEn || d.nameCkb}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {lang === 'ckb' ? d.nameEn : d.nameCkb}
                          </p>
                        </div>
                        <span
                          className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          dir="ltr"
                        >
                          {d.code}
                        </span>
                      </div>

                      {d.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {d.description}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {d.permissions.map((pk) => (
                          <span
                            key={pk}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              pk === 'employees.manage'
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : pk === 'licenses.private_labs'
                                  ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {permLabel(pk)}
                          </span>
                        ))}
                      </div>

                      {st && (
                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs dark:bg-slate-800/70">
                          <div>
                            <div className="font-extrabold text-slate-900 dark:text-slate-100">
                              {st.documentsCount}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">Docs</div>
                          </div>
                          <div>
                            <div className="font-extrabold text-slate-900 dark:text-slate-100">
                              {st.templatesCount}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Templates
                            </div>
                          </div>
                          <div>
                            <div className="font-extrabold text-slate-900 dark:text-slate-100">
                              {d.hasPrivateLicenses ? st.privateLabsCount : st.membersCount}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {d.hasPrivateLicenses ? 'Labs' : 'Staff'}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => openEditDept(d)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        {s.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEnterDepartment(d)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <span>{s.enterDepartment}</span>
                        <ArrowLeft className={`h-3.5 w-3.5 ${lang === 'en' ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== DEPARTMENTS MANAGEMENT TAB ==================== */}
      {activeTab === 'departments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5">
              <Building2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {s.tabDepartments}
              </h3>
            </div>
            <button
              type="button"
              onClick={openCreateDept}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {s.addDepartment}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {departments.map((d) => (
              <div
                key={d.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {d.nameCkb}
                      </h4>
                      <span
                        className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        dir="ltr"
                      >
                        {d.code}
                      </span>
                    </div>
                    {d.nameEn && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{d.nameEn}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEnterDepartment(d)}
                      className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60 cursor-pointer"
                    >
                      {s.enterDepartment}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditDept(d)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {departments.length > 1 && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`${s.confirmDelete}\n${d.nameCkb}`)) return;
                          try {
                            const res = await api.deleteDepartment(d.id);
                            onDepartmentsChanged(res.departments);
                          } catch (err) {
                            setError(String(err));
                          }
                        }}
                        className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
                {d.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{d.description}</p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {d.permissions.map((pk) => (
                    <span
                      key={pk}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        pk === 'employees.manage'
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : pk === 'licenses.private_labs'
                            ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {permLabel(pk)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== DYNAMIC PERMISSIONS MANAGER TAB ==================== */}
      {activeTab === 'permissions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5">
              <Sliders className="h-5 w-5 text-purple-600 dark:text-purple-400" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {s.tabPermissions}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {s.deptPermissionsTitle}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openCreatePerm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {s.addPermission}
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 text-start">{s.permLabelCkb}</th>
                  <th className="px-4 py-3 text-start">Key</th>
                  <th className="px-4 py-3 text-start">{s.permCategory}</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-end"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {permissions.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {p.labelCkb}
                      </div>
                      {p.labelEn && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {p.labelEn}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                      {p.permKey}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            p.isSystem
                              ? 'bg-purple-50 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                              : 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          }`}
                        >
                          {p.isSystem ? s.systemBadge : s.customBadge} • {p.category}
                        </span>
                        {p.targetType !== 'none' && (
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {p.targetType === 'employee'
                              ? s.scopeEmployee
                              : p.entityLabelCkb || 'Entity'}{' '}
                            •{' '}
                            {p.hasRenewal
                              ? `${p.renewalPeriodMonths} ${s.monthsUnit}`
                              : s.registryOnlyBadge}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          p.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {p.isActive ? s.active : s.inactive}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditPerm(p)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {!p.isSystem && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm(`${s.confirmDelete}\n${p.labelCkb}`)) return;
                              try {
                                const res = await api.deletePermission(p.id);
                                onPermissionsChanged(res.permissions);
                              } catch (err) {
                                setError(String(err));
                              }
                            }}
                            className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== USERS MANAGEMENT TAB (HEADS & STAFF + PASSWORDS) ==================== */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {s.tabUsers} ({s.roleSuperAdmin} / {s.roleDeptAdmin} / {s.roleStaff})
              </h3>
            </div>
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {s.addUser}
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 text-start">{s.fullName}</th>
                  <th className="px-4 py-3 text-start">{s.username}</th>
                  <th className="px-4 py-3 text-start">
                    {s.role} / {s.tabDepartments}
                  </th>
                  <th className="px-4 py-3 text-end"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {u.fullName}
                      </div>
                      {!u.isActive && (
                        <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                          {s.inactive}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                      {u.username}
                    </td>
                    <td className="px-4 py-3">
                      {u.isSuperAdmin ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-bold text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                          <ShieldCheck className="h-3 w-3" />
                          {s.roleSuperAdmin}
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {u.memberships.map((m) => (
                            <span
                              key={m.departmentId}
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                m.deptRole === 'dept_admin'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {m.departmentNameCkb || `#${m.departmentId}`} •{' '}
                              {m.deptRole === 'dept_admin' ? s.roleDeptAdmin : s.roleStaff}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                          title={s.editUser}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const pwd = window.prompt(`${s.resetPassword} (${u.username}):`);
                            if (!pwd) return;
                            try {
                              await api.resetUserPassword(u.id, pwd);
                              setBusyMsg(s.savedOk);
                              setTimeout(() => setBusyMsg(''), 1500);
                            } catch (err) {
                              setError(String(err));
                            }
                          }}
                          className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/60 cursor-pointer"
                          title={s.resetPassword}
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm(`${s.confirmDelete}\n${u.username}`)) return;
                              try {
                                const res = await api.deleteUser(u.id);
                                onUsersChanged(res.users);
                              } catch (err) {
                                setError(String(err));
                              }
                            }}
                            className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== GLOBAL VARIABLES (ALL DEPARTMENTS, ADMIN ONLY) ==================== */}
      {activeTab === 'global-vars' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-purple-50 p-2 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                <Globe className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {s.tabGlobalVars} — {s.allDepartmentsShared}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {s.globalVarsPortalDesc}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setEditingGlobalVar(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {s.addVariable}
              </button>
              {globalVariables.length > 0 && (
                <button
                  type="button"
                  onClick={handleSaveGlobalValues}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  {s.saveValues}
                </button>
              )}
            </div>
          </div>

          {globalVariables.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              {s.noGlobalVarsYet}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 text-start">{s.variableLabel}</th>
                    <th className="px-4 py-3 text-start">{s.tag}</th>
                    <th className="px-4 py-3 text-start">{s.fieldType}</th>
                    <th className="px-4 py-3 text-start min-w-[240px]">{s.value}</th>
                    <th className="px-4 py-3 text-end"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {globalVariables.map((v, idx) => (
                    <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {v.label}
                        {v.isRequired && <span className="text-red-500 ms-1">*</span>}
                        {!v.isActive && (
                          <span className="ms-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {s.inactive}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => navigator.clipboard.writeText(`«${v.varKey}»`)}
                          className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700 hover:bg-emerald-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-emerald-950/60 cursor-pointer"
                          dir="auto"
                          title={s.copyTag}
                        >
                          <Copy className="h-3 w-3" />
                          «{v.varKey}»
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                        {v.fieldType}
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          value={globalDrafts[v.id] ?? v.defaultValue}
                          onChange={(e) =>
                            setGlobalDrafts((prev) => ({
                              ...prev,
                              [v.id]: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <div className="inline-flex items-center gap-1">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await api.swapGlobalVariables(
                                  v.id,
                                  globalVariables[idx - 1].id
                                );
                                onGlobalVariablesChanged(res.variables);
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {idx < globalVariables.length - 1 && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await api.swapGlobalVariables(
                                  v.id,
                                  globalVariables[idx + 1].id
                                );
                                onGlobalVariablesChanged(res.variables);
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setError('');
                              setEditingGlobalVar(v);
                            }}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                            title={s.editVariable}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm(`${s.confirmDelete}\n${v.label}`)) return;
                              try {
                                const res = await api.deleteGlobalVariable(v.id);
                                onGlobalVariablesChanged(res.variables);
                              } catch (err) {
                                setError(String(err));
                              }
                            }}
                            className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                            title={s.delete}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== CROSS-DEPARTMENT AUDIT LOGS ==================== */}
      {activeTab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <Activity className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {s.tabAuditLogs} ({s.all} {s.tabDepartments})
            </h3>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 text-start">Time</th>
                  <th className="px-4 py-3 text-start">{s.username}</th>
                  <th className="px-4 py-3 text-start">{s.activeDepartment}</th>
                  <th className="px-4 py-3 text-start">Action</th>
                  <th className="px-4 py-3 text-start">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400" dir="ltr">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-800 dark:text-slate-200">
                      {log.username}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {log.departmentName || 'Directorate'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-emerald-700 dark:text-emerald-400" dir="ltr">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400 max-w-md truncate" dir="ltr">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== SYSTEM, FONTS, MIGRATION & BACKUP ==================== */}
      {activeTab === 'system' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {s.documentFont}
              </span>
              <select
                value={documentFont}
                onChange={(e) => updateSetting('document_font', e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="Calibri">Calibri (Default — Carlito fallback)</option>
                <option value="Carlito">Carlito (Calibri Metric-Compatible)</option>
                <option value="Noto Sans Arabic">Noto Sans Arabic</option>
                {customFonts.map((f) => (
                  <option key={f.id} value={f.fontName}>
                    {f.fontName} (Custom)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Type className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <input
                type="text"
                placeholder="Font name (e.g. Calibri or Rudaw)"
                value={fontNameInput}
                onChange={(e) => setFontNameInput(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <input
                ref={fontFileRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    try {
                      const res = await api.uploadFont(f, fontNameInput);
                      onFontsChanged(res.customFonts);
                      setFontNameInput('');
                    } catch (err) {
                      setError(String(err));
                    }
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fontFileRef.current?.click()}
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {s.uploadFont}
              </button>
              {customFonts.map((f) => (
                <span
                  key={f.id}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs dark:bg-slate-800 dark:text-slate-200"
                >
                  {f.fontName}
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteFont(f.id);
                      onFontsChanged(customFonts.filter((x) => x.id !== f.id));
                    }}
                    className="text-red-500 hover:text-red-700 dark:text-red-400 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.kurdish_digits === '1'}
                  onChange={(e) => updateSetting('kurdish_digits', e.target.checked ? '1' : '0')}
                />
                {s.useKurdishDigits}
              </label>
              <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.blank_unmatched_tags === '1'}
                  onChange={(e) =>
                    updateSetting('blank_unmatched_tags', e.target.checked ? '1' : '0')
                  }
                />
                {s.blankUnmatched}
              </label>
            </div>

            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Active Database Engine: <strong className="uppercase">{dbDialect}</strong>
            </div>
          </div>

          {/* One-Time Desktop Migration */}
          {(() => {
            const migratedAt = settings.desktop_migrated_at || '';
            let savedSummary: MigrationSummary | null = migrationSummary;
            if (!savedSummary && settings.desktop_migration_summary) {
              try {
                savedSummary = JSON.parse(settings.desktop_migration_summary) as MigrationSummary;
              } catch {
                savedSummary = null;
              }
            }

            if (migratedAt) {
              return (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-5 shadow-xs space-y-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-300">
                      <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      {s.migrateCompletedTitle}
                    </h3>
                    <span
                      className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300"
                      dir="ltr"
                    >
                      {new Date(migratedAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300/90">
                    {s.migrateCompletedNote}
                  </p>
                  {savedSummary && (
                    <div className="rounded-xl border border-emerald-200 bg-white p-4 text-xs dark:border-emerald-900/50 dark:bg-slate-900">
                      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 text-slate-700 dark:text-slate-300">
                        <span>Variables: <strong>{savedSummary.variablesImported}</strong></span>
                        <span>Employees: <strong>{savedSummary.employeesImported}</strong></span>
                        <span>Templates: <strong>{savedSummary.templatesImported}</strong></span>
                        <span>Contracts: <strong>{savedSummary.contractsImported}</strong></span>
                        <span>Users: <strong>{savedSummary.usersImported}</strong></span>
                        <span>Settings: <strong>{savedSummary.settingsImported}</strong></span>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 p-5 shadow-xs space-y-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
                  {s.migrateDesktopTitle}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">{s.migrateDesktopDesc}</p>
                <input
                  ref={migrateFileRef}
                  type="file"
                  accept=".db,.sqlite,.zip"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleMigrateDesktop(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={migrating}
                  onClick={() => migrateFileRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  {migrating ? '...' : s.migrateNow}
                </button>
              </div>
            );
          })()}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeArchive}
                onChange={(e) => setIncludeArchive(e.target.checked)}
              />
              {s.includeArchive}
            </label>
            <a
              href={`/api/settings/backup?includeArchive=${includeArchive ? '1' : '0'}`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <Download className="h-4 w-4" />
              {s.backupNow}
            </a>
          </div>
        </div>
      )}

      {/* ==================== DEPARTMENT MODAL ==================== */}
      {editingDept !== undefined && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingDept ? s.editDepartment : s.addDepartment}
              </h3>
              <button
                type="button"
                onClick={() => setEditingDept(undefined)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveDept} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.deptCode} *
                  </label>
                  <input
                    dir="ltr"
                    required
                    placeholder="LAB"
                    value={deptForm.code}
                    onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.deptNameCkb} *
                  </label>
                  <input
                    required
                    value={deptForm.nameCkb}
                    onChange={(e) => setDeptForm({ ...deptForm, nameCkb: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.deptNameEn}
                </label>
                <input
                  dir="ltr"
                  value={deptForm.nameEn}
                  onChange={(e) => setDeptForm({ ...deptForm, nameEn: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.deptDesc}
                </label>
                <textarea
                  rows={2}
                  value={deptForm.description}
                  onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {s.deptPermissionsTitle}
                  </span>
                  <button
                    type="button"
                    onClick={openCreatePerm}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-emerald-700 border border-emerald-200 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-400 dark:hover:bg-emerald-950/60 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    {s.addPermission}
                  </button>
                </div>
                <div className="max-h-52 space-y-2 overflow-y-auto pt-1">
                  {permissions
                    .filter((p) => p.isActive)
                    .map((p) => (
                      <label
                        key={p.id}
                        className="flex items-start gap-2.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-800 border border-slate-200/80 hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-600 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={deptForm.permissions.includes(p.permKey)}
                          onChange={() => toggleDeptPerm(p.permKey)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div>{lang === 'ckb' ? p.labelCkb : p.labelEn || p.labelCkb}</div>
                          <div className="font-mono text-[10px] text-slate-400" dir="ltr">
                            {p.permKey}
                          </div>
                        </div>
                      </label>
                    ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingDept(undefined)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {s.cancel}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {s.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== DYNAMIC PERMISSION MODAL ==================== */}
      {editingPerm !== undefined && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingPerm ? s.editPermission : s.addPermission}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPerm(undefined)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSavePerm} className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.permKeyLabel} *
                </label>
                <input
                  dir="ltr"
                  required
                  disabled={Boolean(editingPerm?.isSystem)}
                  placeholder="pharmacy.licenses"
                  value={permForm.permKey}
                  onChange={(e) => setPermForm({ ...permForm, permKey: e.target.value })}
                  className={`${inputCls} font-mono disabled:bg-slate-100 dark:disabled:bg-slate-800/50`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.permLabelCkb} *
                </label>
                <input
                  required
                  value={permForm.labelCkb}
                  onChange={(e) => setPermForm({ ...permForm, labelCkb: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.permLabelEn}
                  </label>
                  <input
                    dir="ltr"
                    value={permForm.labelEn}
                    onChange={(e) => setPermForm({ ...permForm, labelEn: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.permCategory}
                  </label>
                  <select
                    value={permForm.category}
                    onChange={(e) => setPermForm({ ...permForm, category: e.target.value })}
                    className={inputCls}
                  >
                    <option value="custom">Custom</option>
                    <option value="module">Module</option>
                    <option value="core">Core</option>
                  </select>
                </div>
              </div>
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 dark:border-indigo-900/50 dark:bg-indigo-950/30">
                <div>
                  <label className="mb-1 block text-xs font-bold text-indigo-900 dark:text-indigo-200">
                    {s.moduleTargetType}
                  </label>
                  <select
                    value={permForm.targetType}
                    onChange={(e) => {
                      const next = e.target.value as ModuleTargetType;
                      setPermForm((prev) => ({
                        ...prev,
                        targetType: next,
                        category: next !== 'none' ? 'module' : prev.category,
                        hasRenewal: next !== 'none' ? prev.hasRenewal : false,
                      }));
                    }}
                    className={inputCls}
                  >
                    <option value="none">{s.targetNone}</option>
                    <option value="entity">{s.targetEntity}</option>
                    <option value="employee">{s.targetEmployee}</option>
                  </select>
                </div>

                {permForm.targetType !== 'none' && (
                  <>
                    <div className="space-y-2 border-t border-indigo-200/70 pt-2.5 dark:border-indigo-900/50">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={permForm.hasRenewal}
                          onChange={(e) =>
                            setPermForm({ ...permForm, hasRenewal: e.target.checked })
                          }
                        />
                        {s.hasRenewalLabel}
                      </label>
                      {permForm.hasRenewal && (
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={permForm.allowDuplicateRenewal}
                            onChange={(e) =>
                              setPermForm({
                                ...permForm,
                                allowDuplicateRenewal: e.target.checked,
                              })
                            }
                          />
                          {s.allowDuplicateRenewalLabel}
                        </label>
                      )}
                      {permForm.targetType === 'entity' && (
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={permForm.linkToEmployee}
                            onChange={(e) =>
                              setPermForm({
                                ...permForm,
                                linkToEmployee: e.target.checked,
                              })
                            }
                          />
                          {s.linkToEmployeeLabel}
                        </label>
                      )}
                    </div>

                    {permForm.hasRenewal && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {s.renewalPeriodMonths}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={120}
                            dir="ltr"
                            value={permForm.renewalPeriodMonths}
                            onChange={(e) =>
                              setPermForm({
                                ...permForm,
                                renewalPeriodMonths: Number(e.target.value) || 12,
                              })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {s.expiryWarningDays}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            dir="ltr"
                            value={permForm.expiryWarningDays}
                            onChange={(e) =>
                              setPermForm({
                                ...permForm,
                                expiryWarningDays: Number(e.target.value) || 30,
                              })
                            }
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}

                    {permForm.targetType === 'entity' && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {s.entityLabelCkb}
                          </label>
                          <input
                            placeholder="دەرمانخانە"
                            value={permForm.entityLabelCkb}
                            onChange={(e) =>
                              setPermForm({ ...permForm, entityLabelCkb: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {s.entityLabelEn}
                          </label>
                          <input
                            dir="ltr"
                            placeholder="Pharmacy"
                            value={permForm.entityLabelEn}
                            onChange={(e) =>
                              setPermForm({ ...permForm, entityLabelEn: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.deptDesc}
                </label>
                <textarea
                  rows={2}
                  value={permForm.description}
                  onChange={(e) => setPermForm({ ...permForm, description: e.target.value })}
                  className={inputCls}
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permForm.isActive}
                  onChange={(e) => setPermForm({ ...permForm, isActive: e.target.checked })}
                />
                {s.active}
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingPerm(undefined)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {s.cancel}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {s.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== USER MODAL ==================== */}
      {editingUser !== undefined && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingUser ? s.editUser : s.addUser}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(undefined)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.username} *
                  </label>
                  <input
                    dir="ltr"
                    required
                    value={userForm.username}
                    onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.fullName}
                  </label>
                  <input
                    value={userForm.fullName}
                    onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              {!editingUser && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.password} *
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={4}
                    value={userForm.password}
                    onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                    className={inputCls}
                  />
                </div>
              )}
              <label className="flex items-start gap-2.5 rounded-xl border border-purple-200 bg-purple-50/60 p-3 text-xs font-bold text-purple-900 dark:border-purple-900/60 dark:bg-purple-950/40 dark:text-purple-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.isSuperAdmin}
                  onChange={(e) =>
                    setUserForm({ ...userForm, isSuperAdmin: e.target.checked })
                  }
                  className="mt-0.5"
                />
                <span>{s.superAdminToggle}</span>
              </label>
              {!userForm.isSuperAdmin && (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {s.assignDepartments}
                  </label>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {departments.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            {d.nameCkb}
                          </div>
                          <div className="text-[11px] text-slate-400">{d.code}</div>
                        </div>
                        <select
                          value={userForm.memberships[d.id] || 'none'}
                          onChange={(e) =>
                            setUserForm((prev) => ({
                              ...prev,
                              memberships: {
                                ...prev.memberships,
                                [d.id]: e.target.value as 'none' | 'dept_admin' | 'staff',
                              },
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="none">— No Access —</option>
                          <option value="dept_admin">{s.roleDeptAdmin}</option>
                          <option value="staff">{s.roleStaff}</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userForm.isActive}
                  onChange={(e) => setUserForm({ ...userForm, isActive: e.target.checked })}
                />
                {s.active}
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingUser(undefined)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {s.cancel}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {s.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {editingGlobalVar !== undefined && (
        <VariableModal
          variable={editingGlobalVar}
          lockScope="global"
          useGlobalApi={true}
          canEditEmployeeScope={false}
          canEditGlobalScope={true}
          lang={lang}
          s={s}
          onSaved={onGlobalVariablesChanged}
          onClose={() => setEditingGlobalVar(undefined)}
        />
      )}
    </div>
  );
}
