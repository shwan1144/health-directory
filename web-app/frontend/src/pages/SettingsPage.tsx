import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  FileCode2,
  FileUp,
  FlaskConical,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Type,
  Upload,
  Users as UsersIcon,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { PrintableItem } from '../components/BatchPrintModal';
import { TemplateEditorModal } from '../components/TemplateEditorModal';
import { VariableModal } from '../components/VariableModal';
import type { AppStrings } from '../i18n/strings';
import type {
  AuditLogDto,
  CustomFontDto,
  DepartmentDto,
  MigrationSummary,
  PermissionDefDto,
  TemplateDto,
  UserDto,
  VariableDefDto,
  VariableScope,
} from '../types';

interface Props {
  settings: Record<string, string>;
  customFonts: CustomFontDto[];
  dbDialect: string;
  departments: DepartmentDto[];
  activeDepartment: DepartmentDto | null;
  variables: VariableDefDto[];
  templates: TemplateDto[];
  modules?: PermissionDefDto[];
  entityModules?: PermissionDefDto[];
  lang?: 'ckb' | 'en';
  users: UserDto[];
  currentUser: UserDto;
  isDeptAdmin: boolean;
  s: AppStrings;
  onRefreshAll: () => Promise<void>;
  onDepartmentsChanged: (depts: DepartmentDto[]) => void;
  onVariablesChanged: (vars: VariableDefDto[]) => void;
  onTemplatesChanged: (tpls: TemplateDto[]) => void;
  onUsersChanged: (users: UserDto[]) => void;
  onSettingsChanged: (settings: Record<string, string>) => void;
  onFontsChanged: (fonts: CustomFontDto[]) => void;
  onOpenPrintModal: (title: string, items: PrintableItem[]) => void;
}

type SettingsTabKey =
  | 'templates'
  | 'global'
  | 'variables'
  | 'departments'
  | 'users'
  | 'audit'
  | 'general';

export function SettingsPage({
  settings,
  customFonts,
  dbDialect,
  departments,
  activeDepartment,
  variables,
  templates,
  modules = [],
  entityModules = [],
  lang = 'ckb',
  users,
  currentUser,
  isDeptAdmin,
  s,
  onRefreshAll,
  onDepartmentsChanged,
  onVariablesChanged,
  onTemplatesChanged,
  onUsersChanged,
  onSettingsChanged,
  onFontsChanged,
  onOpenPrintModal,
}: Props) {
  const isSuperAdmin = currentUser.isSuperAdmin;
  const canManageDept = isSuperAdmin || isDeptAdmin;

  const [tab, setTab] = useState<SettingsTabKey>('templates');
  const [varScopeFilter, setVarScopeFilter] = useState<VariableScope | 'all'>('all');
  const [varModuleFilter, setVarModuleFilter] = useState<string>('all');
  const [editingVar, setEditingVar] = useState<VariableDefDto | null | undefined>(undefined);
  const [prefillVarKey, setPrefillVarKey] = useState<string | undefined>(undefined);
  const [defaultVarScope, setDefaultVarScope] = useState<VariableScope | undefined>(undefined);
  const [editingTemplate, setEditingTemplate] = useState<TemplateDto | null | undefined>(
    undefined
  );

  const moduleLabel = (modKey: string) => {
    if (!modKey) return s.moduleGeneralOption;
    const found = modules.find((m) => m.permKey === modKey);
    if (!found) return modKey;
    return lang === 'ckb' ? found.labelCkb : found.labelEn || found.labelCkb;
  };

  // Global variable inline drafts
  const [globalDrafts, setGlobalDrafts] = useState<Record<number, string>>({});
  useEffect(() => {
    const m: Record<number, string> = {};
    for (const v of variables.filter((x) => x.scope === 'global')) {
      m[v.id] = v.defaultValue;
    }
    setGlobalDrafts(m);
  }, [variables]);

  // Departments modal state (Super Admin)
  const [editingDept, setEditingDept] = useState<DepartmentDto | null | undefined>(undefined);
  const [deptForm, setDeptForm] = useState({
    code: '',
    nameCkb: '',
    nameEn: '',
    description: '',
    canManageEmployees: false,
    hasPrivateLicenses: false,
    isActive: true,
  });

  // Users modal / add state (Super Admin — Head of Dept & Staff + password!)
  const [editingUser, setEditingUser] = useState<UserDto | null | undefined>(undefined);
  const [userForm, setUserForm] = useState({
    username: '',
    fullName: '',
    password: '',
    isSuperAdmin: false,
    isActive: true,
    memberships: {} as Record<number, 'none' | 'dept_admin' | 'staff'>,
  });

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [auditAllDepts, setAuditAllDepts] = useState(false);

  // General & Migration
  const [includeArchive, setIncludeArchive] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationSummary, setMigrationSummary] = useState<MigrationSummary | null>(null);
  const [fontNameInput, setFontNameInput] = useState('');
  const [busyMsg, setBusyMsg] = useState('');
  const [error, setError] = useState('');

  const importDocxRef = useRef<HTMLInputElement>(null);
  const attachDocxTargetId = useRef<number | null>(null);
  const attachDocxRef = useRef<HTMLInputElement>(null);
  const migrateFileRef = useRef<HTMLInputElement>(null);
  const fontFileRef = useRef<HTMLInputElement>(null);

  const documentFont = settings.document_font || 'Calibri';
  const knownKeys = new Set([
    ...variables.map((v) => v.varKey),
    'بۆ',
    'ئاڕاستە_بۆ',
    'ئاڕاستە',
    'بابەت',
    'بابەتی_فەرمان',
    'بابەتی_نووسراو',
    'وێنەیەک_بۆ',
    'کۆپی_بۆ',
    'ژمارەی_فەرمان',
    'بەرواری_فەرمان',
    'ناوی_بەش',
    'ساڵ',
    ...(entityModules.length > 0
      ? [
          'ناوی_تاقیگە',
          'ناوی_تۆمار',
          'ژمارەی_مۆڵەت',
          'ناوی_خاوەن_تاقیگە',
          'ناوی_خاوەن',
          'بەڕێوەبەری_تاقیگە',
          'بەڕێوەبەری_هونەری',
          'بواری_تاقیگە',
          'بوار',
          'ناونیشان',
          'ژمارەی_مۆبایل',
          'بەرواری_دەرچوون',
          'بەرواری_دەستپێکردن',
          'بەرواری_بەسەرچوون',
          'ساڵی_نوێکردنەوە',
          'ژمارەی_نوێکردنەوە',
          'بەرواری_نوێکردنەوە',
          'تێبینی',
        ]
      : []),
  ]);

  useEffect(() => {
    if (tab === 'audit' && canManageDept) {
      api
        .getAuditLogs(isSuperAdmin && auditAllDepts)
        .then((res) => setAuditLogs(res.logs))
        .catch(() => undefined);
    }
  }, [tab, canManageDept, isSuperAdmin, auditAllDepts, activeDepartment?.id]);

  const updateSetting = async (key: string, value: string) => {
    setError('');
    try {
      const res = await api.updateSettings({ [key]: value });
      onSettingsChanged(res.settings);
    } catch (e) {
      setError(String(e));
    }
  };

  const handleImportDocx = async (file: File) => {
    const defaultName = file.name.replace(/\.docx$/i, '');
    const chosenName = window.prompt(s.templateName, defaultName);
    if (!chosenName) return;
    setBusyMsg('Importing .docx...');
    setError('');
    try {
      const res = await api.importDocxTemplate(file, chosenName);
      onTemplatesChanged(res.templates);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusyMsg('');
    }
  };

  const handleAttachDocx = async (file: File) => {
    const id = attachDocxTargetId.current;
    if (!id) return;
    const overwrite = window.confirm(
      'Also regenerate the visual A4 HTML from this .docx?\n(Cancel = keep your current A4 HTML design and only attach the .docx for Word downloads)'
    );
    setBusyMsg('Attaching .docx...');
    setError('');
    try {
      const res = await api.attachDocxToTemplate(id, file, overwrite);
      onTemplatesChanged(res.templates);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusyMsg('');
    }
  };

  const handlePreviewTemplate = async (tpl: TemplateDto) => {
    try {
      const res = await api.previewTemplate(tpl.id);
      onOpenPrintModal(`${s.testGenerate}: ${tpl.name}`, [
        { title: tpl.name, html: res.html },
      ]);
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
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === 'desktop_already_migrated' ? s.migrateAlreadyDoneError : msg);
    } finally {
      setMigrating(false);
    }
  };

  const handleUploadFont = async (file: File) => {
    setError('');
    try {
      const res = await api.uploadFont(file, fontNameInput);
      onFontsChanged(res.customFonts);
      setFontNameInput('');
    } catch (e) {
      setError(String(e));
    }
  };

  const handleSaveGlobalVars = async () => {
    setBusyMsg(s.save);
    setError('');
    try {
      let latest = variables;
      for (const v of variables.filter((x) => x.scope === 'global')) {
        const nextVal = globalDrafts[v.id] ?? v.defaultValue;
        if (nextVal !== v.defaultValue) {
          const res = await api.saveVariable({ ...v, defaultValue: nextVal });
          latest = res.variables;
        }
      }
      onVariablesChanged(latest);
      setBusyMsg(s.savedOk);
      setTimeout(() => setBusyMsg(''), 1500);
    } catch (e) {
      setError(String(e));
      setBusyMsg('');
    }
  };

  // Department CRUD helpers
  const openCreateDept = () => {
    setError('');
    setDeptForm({
      code: '',
      nameCkb: '',
      nameEn: '',
      description: '',
      canManageEmployees: false,
      hasPrivateLicenses: false,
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
      canManageEmployees: d.canManageEmployees,
      hasPrivateLicenses: d.hasPrivateLicenses,
      isActive: d.isActive,
    });
    setEditingDept(d);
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
    } catch (err) {
      setError(String(err));
    }
  };

  // User CRUD helpers (Super Admin adds Head of Dept / Staff with password & dept memberships)
  const openCreateUser = () => {
    setError('');
    const initialMem: Record<number, 'none' | 'dept_admin' | 'staff'> = {};
    for (const d of departments) {
      initialMem[d.id] = activeDepartment?.id === d.id ? 'staff' : 'none';
    }
    setUserForm({
      username: '',
      fullName: '',
      password: '',
      isSuperAdmin: false,
      isActive: true,
      memberships: initialMem,
    });
    setEditingUser(null);
  };

  const openEditUser = (u: UserDto) => {
    setError('');
    const initialMem: Record<number, 'none' | 'dept_admin' | 'staff'> = {};
    for (const d of departments) initialMem[d.id] = 'none';
    for (const m of u.memberships) {
      initialMem[m.departmentId] = m.deptRole;
    }
    setUserForm({
      username: u.username,
      fullName: u.fullName,
      password: '',
      isSuperAdmin: u.isSuperAdmin,
      isActive: u.isActive,
      memberships: initialMem,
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

  const visibleVars = variables
    .filter((v) => {
      if (varScopeFilter !== 'all' && v.scope !== varScopeFilter) return false;
      if (varModuleFilter !== 'all') {
        if (v.scope === 'employee') return varModuleFilter === '';
        if (v.moduleKey !== varModuleFilter) return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        a.moduleKey.localeCompare(b.moduleKey) ||
        a.scope.localeCompare(b.scope) ||
        a.sortOrder - b.sortOrder
    );

  const tabItems: Array<[SettingsTabKey, string]> = [
    ['templates', s.tabTemplates],
    ['global', s.tabGlobalVars],
    ['variables', s.tabVariables],
    ...(canManageDept ? ([['audit', s.tabAuditLogs]] as Array<[SettingsTabKey, string]>) : []),
  ];

  const inputCls =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

  return (
    <div className="space-y-4">
      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {tabItems.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-xl px-4 py-2 text-sm font-bold cursor-pointer ${
              tab === key
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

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

      {/* ---------------- TEMPLATES TAB ---------------- */}
      {tab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {s.tabTemplates} — {activeDepartment?.nameCkb}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Zero-server-load A4 HTML/CSS print + optional lightweight .docx export
              </p>
            </div>

            {canManageDept && (
              <div className="flex flex-wrap gap-2">
                <input
                  ref={importDocxRef}
                  type="file"
                  accept=".docx"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportDocx(f);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={attachDocxRef}
                  type="file"
                  accept=".docx"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleAttachDocx(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => importDocxRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <FileUp className="h-4 w-4" />
                  {s.importDocxTemplate}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTemplate(null)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  {s.newVisualTemplate}
                </button>
              </div>
            )}
          </div>

          {templates.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              {s.noTemplatesYet}
            </div>
          ) : (
            <div className="space-y-3">
              {templates.map((tpl) => {
                const matched = tpl.detectedVars.filter((k) => knownKeys.has(k));
                const missing = tpl.detectedVars.filter((k) => !knownKeys.has(k));

                return (
                  <div
                    key={tpl.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {tpl.name}
                        </h4>
                        {tpl.moduleKey && (
                          <span className="rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                            {moduleLabel(tpl.moduleKey)}
                          </span>
                        )}
                        {tpl.isDefault && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Star className="h-3 w-3" />
                            {s.isDefaultBadge}
                          </span>
                        )}
                        {tpl.htmlBody && (
                          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            {s.htmlReadyBadge}
                          </span>
                        )}
                        {tpl.hasDocx && (
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {s.docxAttachedBadge}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePreviewTemplate(tpl)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {s.testGenerate}
                        </button>
                        {canManageDept && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditingTemplate(tpl)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <FileCode2 className="h-3.5 w-3.5" />
                              {s.editVisualTemplate}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                attachDocxTargetId.current = tpl.id;
                                attachDocxRef.current?.click();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              .docx
                            </button>
                            {!tpl.isDefault && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await api.setDefaultTemplate(tpl.id);
                                  onTemplatesChanged(res.templates);
                                }}
                                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                {s.setDefault}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await api.rescanTemplate(tpl.id);
                                onTemplatesChanged(res.templates);
                              }}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                              title={s.rescan}
                            >
                              <RefreshCw className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`${s.confirmDelete}\n${tpl.name}`)) return;
                                const res = await api.deleteTemplate(tpl.id);
                                onTemplatesChanged(res.templates);
                              }}
                              className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                              title={s.delete}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {s.matchedVars} ({matched.length}):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {matched.length === 0 ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          matched.map((k) => (
                            <span
                              key={k}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            >
                              <Check className="h-3 w-3" />
                              «{k}»
                            </span>
                          ))
                        )}
                      </div>

                      {missing.length > 0 && (
                        <>
                          <div className="pt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                            {s.missingVars} ({missing.length}):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {missing.map((k) => (
                              <button
                                key={k}
                                type="button"
                                disabled={!canManageDept}
                                onClick={() => {
                                  setPrefillVarKey(k);
                                  setEditingVar(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/50 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                «{k}» • {s.createMissingVar}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- GLOBAL VARIABLES TAB ---------------- */}
      {tab === 'global' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {s.tabGlobalVars} — {s.allDepartmentsShared}
            </h3>
            {isSuperAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPrefillVarKey(undefined);
                    setDefaultVarScope('global');
                    setEditingVar(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-400 dark:hover:bg-emerald-950/50 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  {s.addVariable}
                </button>
                <button
                  type="button"
                  onClick={handleSaveGlobalVars}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {s.save}
                </button>
              </div>
            )}
          </div>
          {!isSuperAdmin && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              {s.globalVarsAdminOnlyHint}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {variables
              .filter((v) => v.scope === 'global')
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((v) => (
                <div key={v.id} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {v.label}
                      {v.moduleKey && (
                        <span className="ms-1.5 rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                          {moduleLabel(v.moduleKey)}
                        </span>
                      )}
                    </label>
                    <span className="text-[11px] text-slate-400" dir="auto">
                      «{v.varKey}»
                    </span>
                  </div>
                  <input
                    type="text"
                    disabled={!isSuperAdmin}
                    value={globalDrafts[v.id] ?? v.defaultValue}
                    onChange={(e) =>
                      setGlobalDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-800/50 dark:disabled:text-slate-400"
                  />
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ---------------- DYNAMIC VARIABLES TAB ---------------- */}
      {tab === 'variables' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2">
              {modules.length > 0 && (
                <select
                  value={varModuleFilter}
                  onChange={(e) => setVarModuleFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="all">{s.moduleSelectLabel}: {s.all}</option>
                  <option value="">{s.moduleGeneralOption}</option>
                  {modules.map((m) => (
                    <option key={m.permKey} value={m.permKey}>
                      {lang === 'ckb' ? m.labelCkb : m.labelEn || m.labelCkb}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
                {(['all', 'entity', 'contract', 'global', 'employee'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setVarScopeFilter(sc)}
                    className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                      varScopeFilter === sc
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {sc === 'all'
                      ? s.all
                      : sc === 'entity'
                        ? s.scopeEntity
                        : sc === 'employee'
                          ? `${s.scopeEmployee} (${s.all})`
                          : sc === 'contract'
                            ? s.scopeContract
                            : s.scopeGlobal}
                  </button>
                ))}
              </div>
            </div>
            {canManageDept && (isSuperAdmin || varScopeFilter !== 'global') && (
              <button
                type="button"
                onClick={() => {
                  setPrefillVarKey(undefined);
                  setDefaultVarScope(
                    varScopeFilter === 'global' && isSuperAdmin ? 'global' : undefined
                  );
                  setEditingVar(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {s.addVariable}
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 text-start">{s.variableLabel}</th>
                  <th className="px-4 py-3 text-start">{s.tag}</th>
                  <th className="px-4 py-3 text-start">{s.moduleSelectLabel}</th>
                  <th className="px-4 py-3 text-start">{s.scope}</th>
                  <th className="px-4 py-3 text-start">{s.fieldType}</th>
                  <th className="px-4 py-3 text-end"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleVars.map((v, idx) => {
                  const canEditThisVar =
                    isSuperAdmin ||
                    (canManageDept &&
                      v.scope !== 'global' &&
                      (v.scope !== 'employee' || Boolean(activeDepartment?.canManageEmployees)));
                  return (
                    <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {v.label}
                        {v.isRequired && <span className="text-red-500 ms-1">*</span>}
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
                      <td className="px-4 py-2.5 text-xs font-semibold text-purple-700 dark:text-purple-300">
                        {v.scope === 'employee'
                          ? `${s.scopeEmployee} (Shared)`
                          : v.scope === 'global'
                            ? s.allDepartmentsShared
                            : moduleLabel(v.moduleKey)}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {v.scope === 'employee'
                          ? s.scopeEmployee
                          : v.scope === 'entity'
                            ? s.scopeEntity
                            : v.scope === 'contract'
                              ? s.scopeContract
                              : s.scopeGlobal}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                        {v.fieldType}
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        {canEditThisVar && (
                          <div className="inline-flex items-center gap-1">
                            {idx > 0 &&
                              visibleVars[idx - 1].scope === v.scope &&
                              visibleVars[idx - 1].moduleKey === v.moduleKey && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await api.swapVariables(v.id, visibleVars[idx - 1].id);
                                  onVariablesChanged(res.variables);
                                }}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {idx < visibleVars.length - 1 &&
                              visibleVars[idx + 1].scope === v.scope &&
                              visibleVars[idx + 1].moduleKey === v.moduleKey && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await api.swapVariables(
                                      v.id,
                                      visibleVars[idx + 1].id
                                    );
                                    onVariablesChanged(res.variables);
                                  }}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => {
                                setPrefillVarKey(undefined);
                                setDefaultVarScope(undefined);
                                setEditingVar(v);
                              }}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`${s.confirmDelete}\n${v.label}`)) return;
                                const res = await api.deleteVariable(v.id);
                                onVariablesChanged(res.variables);
                              }}
                              className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- DEPARTMENTS TAB (SUPER ADMIN) ---------------- */}
      {tab === 'departments' && isSuperAdmin && (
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
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      d.canManageEmployees
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <UsersIcon className="h-3 w-3" />
                    {d.canManageEmployees ? s.empManageAllowedBadge : s.empReadOnlyBadge}
                  </span>
                  {d.hasPrivateLicenses && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                      <FlaskConical className="h-3 w-3" />
                      {s.privateLicensesBadge}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- USERS TAB (SUPER ADMIN — HEAD & STAFF + PASSWORDS) ---------------- */}
      {tab === 'users' && isSuperAdmin && (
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
                  <th className="px-4 py-3 text-start">{s.role} / {s.tabDepartments}</th>
                  <th className="px-4 py-3 text-end"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{u.fullName}</div>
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

      {/* ---------------- AUDIT LOGS TAB ---------------- */}
      {tab === 'audit' && canManageDept && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {s.tabAuditLogs}
              </h3>
            </div>
            {isSuperAdmin && (
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={auditAllDepts}
                  onChange={(e) => setAuditAllDepts(e.target.checked)}
                />
                {s.all} ({s.tabDepartments})
              </label>
            )}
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
                      {log.departmentName || '—'}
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

      {/* ---------------- GENERAL, FONTS, MIGRATION & BACKUP TAB (SUPER ADMIN) ---------------- */}
      {tab === 'general' && isSuperAdmin && (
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
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadFont(f);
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
                  onChange={(e) =>
                    updateSetting('kurdish_digits', e.target.checked ? '1' : '0')
                  }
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
                    <div className="rounded-xl border border-emerald-200 bg-white p-4 text-xs space-y-1.5 dark:border-emerald-900/50 dark:bg-slate-900">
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

      {/* ---------------- DEPARTMENT CREATE/EDIT MODAL ---------------- */}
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
                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deptForm.canManageEmployees}
                    onChange={(e) =>
                      setDeptForm({ ...deptForm, canManageEmployees: e.target.checked })
                    }
                    className="mt-0.5"
                  />
                  <span>{s.canManageEmployeesLabel}</span>
                </label>
                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deptForm.hasPrivateLicenses}
                    onChange={(e) =>
                      setDeptForm({ ...deptForm, hasPrivateLicenses: e.target.checked })
                    }
                    className="mt-0.5"
                  />
                  <span>{s.hasPrivateLicensesLabel}</span>
                </label>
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

      {/* ---------------- USER CREATE/EDIT MODAL (HEAD OF DEPT & STAFF + PASSWORD) ---------------- */}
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

      {/* Variable & Template Modals */}
      {editingVar !== undefined && (
        <VariableModal
          variable={editingVar}
          prefillKey={prefillVarKey}
          modules={modules}
          defaultModuleKey={varModuleFilter !== 'all' ? varModuleFilter : ''}
          defaultScope={defaultVarScope}
          canEditEmployeeScope={
            isSuperAdmin || Boolean(activeDepartment?.canManageEmployees)
          }
          canEditGlobalScope={isSuperAdmin}
          lang={lang}
          s={s}
          onSaved={async (vars) => {
            onVariablesChanged(vars);
            if (prefillVarKey) {
              const tRes = await api.getTemplates();
              onTemplatesChanged(tRes.templates);
            }
          }}
          onClose={() => {
            setEditingVar(undefined);
            setPrefillVarKey(undefined);
            setDefaultVarScope(undefined);
          }}
        />
      )}

      {editingTemplate !== undefined && (
        <TemplateEditorModal
          template={editingTemplate}
          variables={variables}
          modules={modules}
          hasEntityModules={entityModules.length > 0 || modules.length > 0}
          lang={lang}
          documentFont={documentFont}
          s={s}
          onSaved={onTemplatesChanged}
          onClose={() => setEditingTemplate(undefined)}
        />
      )}
    </div>
  );
}
