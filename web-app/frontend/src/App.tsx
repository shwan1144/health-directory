import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  CalendarClock,
  FilePlus2,
  FlaskConical,
  Globe,
  History,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Mail,
  Moon,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  Users,
} from 'lucide-react';
import { api, setApiDepartmentId } from './api/client';
import { BatchPrintModal, type PrintableItem } from './components/BatchPrintModal';
import { SendContractModal } from './components/SendContractModal';
import { getStrings } from './i18n/strings';
import { getLetterStrings } from './i18n/letterStrings';
import { AuthPage } from './pages/AuthPage';
import { CorrespondencePage } from './pages/CorrespondencePage';
import { DashboardPage } from './pages/DashboardPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { HistoryPage } from './pages/HistoryPage';
import { ModuleRenewalsPage } from './pages/ModuleRenewalsPage';
import { NewContractPage } from './pages/NewContractPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuperAdminPortal, type PortalTabKey } from './pages/SuperAdminPortal';
import type {
  ContractDto,
  CustomFontDto,
  DepartmentDto,
  EmployeeDto,
  LetterCounts,
  ModuleEntityDto,
  ModuleRenewalDto,
  PermissionDefDto,
  TemplateDto,
  UserDto,
  VariableDefDto,
} from './types';

type DeptTabKey =
  | 'dashboard'
  | 'correspondence'
  | 'employees'
  | 'new-contract'
  | 'history'
  | 'settings'
  | `module:${string}`;

export function App() {
  const [loading, setLoading] = useState(true);
  const [needsFirstSetup, setNeedsFirstSetup] = useState(false);
  const [user, setUser] = useState<UserDto | null>(null);
  const [lang, setLang] = useState<'ckb' | 'en'>('ckb');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('contract_manager_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      const legacy = localStorage.getItem('cm_dark_mode');
      if (legacy === '1') return true;
      if (legacy === '0') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [customFonts, setCustomFonts] = useState<CustomFontDto[]>([]);
  const [dbDialect, setDbDialect] = useState('sqlite');

  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [permissions, setPermissions] = useState<PermissionDefDto[]>([]);
  const permissionsRef = useRef<PermissionDefDto[]>(permissions);
  permissionsRef.current = permissions;
  const didBootRef = useRef(false);
  const [activeDeptId, setActiveDeptId] = useState<number | null>(null);
  const [canManageEmployees, setCanManageEmployees] = useState(false);

  // Super Admin can switch seamlessly between Admin Portal and any Department Workspace
  const [viewMode, setViewMode] = useState<'portal' | 'department'>('department');
  const [portalTab, setPortalTab] = useState<PortalTabKey | 'employees'>('overview');

  const [variables, setVariables] = useState<VariableDefDto[]>([]);
  const [globalVariables, setGlobalVariables] = useState<VariableDefDto[]>([]);
  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [templates, setTemplates] = useState<TemplateDto[]>([]);
  const [contracts, setContracts] = useState<ContractDto[]>([]);
  const [moduleDataMap, setModuleDataMap] = useState<
    Record<string, { entities: ModuleEntityDto[]; renewals: ModuleRenewalDto[] }>
  >({});
  const [users, setUsers] = useState<UserDto[]>([]);
  const [letterCounts, setLetterCounts] = useState<LetterCounts>({
    inbox: 0,
    unread: 0,
    sent: 0,
    drafts: 0,
  });

  const [deptTab, setDeptTab] = useState<DeptTabKey>('dashboard');
  const [preselectedEmpId, setPreselectedEmpId] = useState<number | null>(null);
  const [newOrderResetToken, setNewOrderResetToken] = useState(0);
  const [printPayload, setPrintPayload] = useState<{
    title: string;
    items: PrintableItem[];
    batchId?: string;
  } | null>(null);
  const [sendContractTarget, setSendContractTarget] = useState<ContractDto | null>(null);

  const s = getStrings(lang);

  useEffect(() => {
    document.documentElement.dir = lang === 'ckb' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('contract_manager_theme', darkMode ? 'dark' : 'light');
      localStorage.setItem('cm_dark_mode', darkMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    const styleId = 'custom-uploaded-fonts-style';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = customFonts
      .map(
        (f) => `@font-face {
  font-family: '${f.fontName.replace(/'/g, "\\'")}';
  src: url('${f.urlPath}');
  font-display: swap;
}`
      )
      .join('\n');
  }, [customFonts]);

  const loadSingleModuleData = useCallback(async (moduleKey: string) => {
    try {
      const res = await api.getModuleData(moduleKey);
      setModuleDataMap((prev) => ({
        ...prev,
        [moduleKey]: { entities: res.entities, renewals: res.renewals },
      }));
    } catch {
      setModuleDataMap((prev) => ({
        ...prev,
        [moduleKey]: { entities: [], renewals: [] },
      }));
    }
  }, []);

  const loadDepartmentScopedData = useCallback(
    async (dept: DepartmentDto, allPerms?: PermissionDefDto[]) => {
      setApiDepartmentId(dept.id);
      setActiveDeptId(dept.id);
      const [varRes, empRes, tplRes, conRes] = await Promise.all([
        api.getVariables(),
        api.getEmployees(),
        api.getTemplates(),
        api.getContracts(),
      ]);
      setVariables(varRes.variables);
      setGlobalVariables(varRes.variables.filter((v) => v.scope === 'global'));
      setEmployees(empRes.employees);
      setCanManageEmployees(empRes.canManageEmployees);
      setTemplates(tplRes.templates);
      setContracts(conRes.contracts);

      api
        .getLetterCounts()
        .then(setLetterCounts)
        .catch(() => setLetterCounts({ inbox: 0, unread: 0, sent: 0, drafts: 0 }));

      const permList = allPerms ?? permissionsRef.current;
      const enabledRenewalMods = permList.filter(
        (p) =>
          p.isActive &&
          p.targetType !== 'none' &&
          (dept.permissions.includes(p.permKey) ||
            (p.permKey === 'licenses.private_labs' && dept.hasPrivateLicenses))
      );

      if (enabledRenewalMods.length > 0) {
        const entries = await Promise.all(
          enabledRenewalMods.map(async (m) => {
            try {
              const res = await api.getModuleData(m.permKey);
              return [m.permKey, { entities: res.entities, renewals: res.renewals }] as const;
            } catch {
              return [m.permKey, { entities: [], renewals: [] }] as const;
            }
          })
        );
        setModuleDataMap(Object.fromEntries(entries));
      } else {
        setModuleDataMap({});
      }
    },
    []
  );

  const loadWorkspaceData = useCallback(
    async (authedUser: UserDto, preferredDeptId?: number | null, preserveViewMode = false) => {
      const [setRes, deptRes, permRes] = await Promise.all([
        api.getSettings(),
        api.getDepartments(),
        api.getPermissions(),
      ]);
      setSettings(setRes.settings);
      setCustomFonts(setRes.customFonts);
      setDbDialect(setRes.dbDialect);
      setLang(setRes.settings.language === 'en' ? 'en' : 'ckb');
      setDepartments(deptRes.departments);
      setPermissions(permRes.permissions);

      const activeList = deptRes.departments.filter((d) => d.isActive);
      const picked =
        (preferredDeptId ? activeList.find((d) => d.id === preferredDeptId) : undefined) ||
        activeList[0] ||
        deptRes.departments[0];

      if (picked) {
        await loadDepartmentScopedData(picked, permRes.permissions);
      } else {
        const gRes = await api.getGlobalVariables();
        setGlobalVariables(gRes.variables);
      }

      if (authedUser.isSuperAdmin) {
        const uRes = await api.getUsers();
        setUsers(uRes.users);
        if (!preserveViewMode) {
          setViewMode('portal');
          setPortalTab('overview');
        }
      } else {
        setViewMode('department');
      }
    },
    [loadDepartmentScopedData]
  );

  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;
    (async () => {
      try {
        const status = await api.authStatus();
        setNeedsFirstSetup(status.needsFirstSetup);
        setLang(status.settings?.language === 'en' ? 'en' : 'ckb');
        setCustomFonts(status.customFonts ?? []);
        if (status.user) {
          setUser(status.user);
          await loadWorkspaceData(status.user);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [loadWorkspaceData]);

  const activeDepartment =
    departments.find((d) => d.id === activeDeptId) || departments[0] || null;

  const canIssueOrders = Boolean(
    !activeDepartment || activeDepartment.permissions.includes('documents.orders')
  );

  const activeDepartmentModules = useMemo(() => {
    if (!activeDepartment) return [];
    return permissions.filter(
      (p) =>
        p.isActive &&
        (p.category === 'module' || p.targetType !== 'none') &&
        (activeDepartment.permissions.includes(p.permKey) ||
          (p.permKey === 'licenses.private_labs' && activeDepartment.hasPrivateLicenses))
    );
  }, [activeDepartment, permissions]);

  const activeRenewalModules = useMemo(
    () => activeDepartmentModules.filter((p) => p.targetType !== 'none'),
    [activeDepartmentModules]
  );

  useEffect(() => {
    if (deptTab === 'new-contract' && !canIssueOrders) {
      setDeptTab('dashboard');
      return;
    }
    if (deptTab.startsWith('module:')) {
      const key = deptTab.slice('module:'.length);
      if (!activeRenewalModules.some((m) => m.permKey === key)) {
        setDeptTab('dashboard');
      } else if (!moduleDataMap[key]) {
        void loadSingleModuleData(key);
      }
    }
  }, [deptTab, canIssueOrders, activeRenewalModules, moduleDataMap, loadSingleModuleData]);

  const activeMembership = user?.memberships.find(
    (m) => m.departmentId === activeDepartment?.id
  );
  const isDeptAdmin = Boolean(
    user?.isSuperAdmin || activeMembership?.deptRole === 'dept_admin'
  );

  const toggleLanguage = async () => {
    const next: 'ckb' | 'en' = lang === 'ckb' ? 'en' : 'ckb';
    setLang(next);
    if (user) {
      try {
        await api.setLanguage(next);
      } catch {
        // ignore
      }
    }
  };

  const enterDepartmentWorkspace = async (dept: DepartmentDto) => {
    await loadDepartmentScopedData(dept);
    setViewMode('department');
    setDeptTab('dashboard');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        needsFirstSetup={needsFirstSetup}
        lang={lang}
        darkMode={darkMode}
        onToggleLang={toggleLanguage}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        s={s}
        onAuthenticated={async (u) => {
          setUser(u);
          setNeedsFirstSetup(false);
          await loadWorkspaceData(u);
        }}
      />
    );
  }

  const defaultYear = Number(settings.default_year) || new Date().getFullYear();
  const documentFont = settings.document_font || 'Calibri';
  const inPortal = user.isSuperAdmin && viewMode === 'portal';

  const portalNavItems: Array<{
    key: PortalTabKey | 'employees';
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }> = [
    { key: 'overview', label: s.portalOverview, icon: LayoutGrid },
    { key: 'departments', label: s.tabDepartments, icon: Building2 },
    { key: 'permissions', label: s.tabPermissions, icon: Sliders },
    { key: 'users', label: s.tabUsers, icon: ShieldCheck },
    { key: 'employees', label: s.navEmployees, icon: Users },
    { key: 'global-vars', label: s.tabGlobalVars, icon: Globe },
    { key: 'audit', label: s.tabAuditLogs, icon: Activity },
    { key: 'system', label: s.portalSystem, icon: Server },
  ];

  const ls = getLetterStrings(lang);

  const deptNavItems: Array<{
    key: DeptTabKey;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { key: 'dashboard', label: s.navDashboard, icon: LayoutDashboard },
    {
      key: 'correspondence',
      label: ls.navLetters,
      icon: Mail,
      badge: letterCounts.inbox > 0 ? letterCounts.inbox : undefined,
    },
    { key: 'employees', label: s.navEmployees, icon: Users },
    ...(canIssueOrders
      ? [{ key: 'new-contract' as DeptTabKey, label: s.navNewContract, icon: FilePlus2 }]
      : []),
    { key: 'history', label: s.navHistory, icon: History },
    ...activeRenewalModules.map((m) => ({
      key: `module:${m.permKey}` as DeptTabKey,
      label: lang === 'ckb' ? m.labelCkb : m.labelEn || m.labelCkb,
      icon:
        m.permKey === 'licenses.private_labs'
          ? FlaskConical
          : m.targetType === 'employee'
            ? CalendarClock
            : Building2,
    })),
    ...(isDeptAdmin ? [{ key: 'settings' as DeptTabKey, label: s.navSettings, icon: Settings }] : []),
  ];

  const roleBadgeLabel = user.isSuperAdmin
    ? s.roleSuperAdmin
    : activeMembership?.deptRole === 'dept_admin'
      ? s.roleDeptAdmin
      : s.roleStaff;

  const activeNav = inPortal
    ? portalNavItems.find((item) => item.key === portalTab) || portalNavItems[0]
    : deptNavItems.find((item) => item.key === deptTab) || deptNavItems[0];
  const ActiveNavIcon = activeNav?.icon;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className={`flex min-h-screen ${printPayload ? 'no-print' : ''}`}>
        {/* Sidebar */}
        <aside
          className={`flex w-72 shrink-0 flex-col border-e ${
            inPortal
              ? 'border-slate-800 bg-slate-900 text-slate-100'
              : 'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
          }`}
        >
          {/* Brand Header */}
          <div
            className={`flex items-center gap-3 border-b px-4 py-4 ${
              inPortal ? 'border-slate-800' : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <img
              src="/app_logo.png"
              alt="Logo"
              className="h-10 w-10 rounded-xl border border-slate-200 bg-white object-contain p-1 dark:border-slate-700"
            />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold">{s.appTitle}</h1>
              <p
                className={`text-[11px] font-semibold ${
                  inPortal ? 'text-purple-300' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {inPortal ? s.superAdminPortal : s.onlineBadge}
              </p>
            </div>
          </div>

          {/* Super Admin Mode Switcher (Admin Portal <-> Department Workspace) */}
          {user.isSuperAdmin && (
            <div
              className={`space-y-2 border-b px-3 py-3 ${
                inPortal
                  ? 'border-slate-800 bg-slate-950/60'
                  : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60'
              }`}
            >
              <div
                className={`grid grid-cols-2 gap-1 rounded-xl p-1 text-xs font-bold ${
                  inPortal ? 'bg-slate-800' : 'bg-slate-200/70 dark:bg-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('portal');
                    setPortalTab('overview');
                  }}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 cursor-pointer ${
                    inPortal
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Admin</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('department')}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 cursor-pointer ${
                    !inPortal
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>{s.tabDepartments.split(' ')[0]}</span>
                </button>
              </div>

              {!inPortal && activeDepartment && (
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {s.activeDepartment}
                  </label>
                  <select
                    value={activeDepartment.id}
                    onChange={async (e) => {
                      const nextDept = departments.find(
                        (d) => d.id === Number(e.target.value)
                      );
                      if (nextDept) await loadDepartmentScopedData(nextDept);
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {departments
                      .filter((d) => d.isActive)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {lang === 'ckb' ? d.nameCkb : d.nameEn || d.nameCkb}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Non-Super-Admin Department Switcher (for Heads / Staff) */}
          {!user.isSuperAdmin && activeDepartment && (
            <div className="border-b border-slate-200 bg-slate-50/80 px-3 py-3 dark:border-slate-800 dark:bg-slate-900/60">
              <label className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <Building2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {s.activeDepartment}
              </label>
              {departments.length > 1 ? (
                <select
                  value={activeDepartment.id}
                  onChange={async (e) => {
                    const nextDept = departments.find(
                      (d) => d.id === Number(e.target.value)
                    );
                    if (nextDept) await loadDepartmentScopedData(nextDept);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {departments
                    .filter((d) => d.isActive)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {lang === 'ckb' ? d.nameCkb : d.nameEn || d.nameCkb}
                      </option>
                    ))}
                </select>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {lang === 'ckb'
                    ? activeDepartment.nameCkb
                    : activeDepartment.nameEn || activeDepartment.nameCkb}
                </div>
              )}
            </div>
          )}

          {/* Navigation */}
          <nav className="flex-1 space-y-1 p-3">
            {inPortal
              ? portalNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = portalTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setPortalTab(item.key)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition cursor-pointer ${
                        active
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 text-start">{item.label}</span>
                      {item.badge != null && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[11px] font-extrabold ${
                            active
                              ? 'bg-white/25 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })
              : deptNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = deptTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setDeptTab(item.key);
                        if (item.key === 'new-contract') {
                          setPreselectedEmpId(null);
                          setNewOrderResetToken((t) => t + 1);
                        }
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 text-start">{item.label}</span>
                      {item.badge != null && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[11px] font-extrabold ${
                            active
                              ? 'bg-white/25 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
          </nav>

          {/* Bottom User & Language Bar */}
          <div
            className={`space-y-2 border-t p-3 ${
              inPortal ? 'border-slate-800' : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div
              className={`rounded-xl px-3 py-2 ${
                inPortal ? 'bg-slate-800' : 'bg-slate-50 dark:bg-slate-800/70'
              }`}
            >
              <p className="truncate text-xs font-bold">{user.fullName}</p>
              <p
                className={`truncate text-[11px] font-semibold ${
                  inPortal ? 'text-purple-300' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {roleBadgeLabel}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={toggleLanguage}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-1.5 text-xs font-semibold cursor-pointer ${
                  inPortal
                    ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                {lang === 'ckb' ? 'EN' : 'کوردی'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.logout();
                  setUser(null);
                  setApiDepartmentId(null);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-1.5 text-xs font-semibold cursor-pointer ${
                  inPortal
                    ? 'border-red-900/60 bg-red-950/50 text-red-300 hover:bg-red-900/60'
                    : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-950'
                }`}
              >
                <LogOut className="h-3.5 w-3.5" />
                {s.logout}
              </button>
            </div>
          </div>
        </aside>

        {/* Main Column with Sticky Header + Page Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-6 py-3 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/90">
            <div className="flex min-w-0 items-center gap-2.5">
              {ActiveNavIcon && (
                <ActiveNavIcon
                  className={`h-5 w-5 shrink-0 ${
                    inPortal
                      ? 'text-purple-600 dark:text-purple-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
              )}
              <h2 className="truncate text-base font-extrabold text-slate-900 dark:text-slate-100">
                {activeNav?.label}
              </h2>
              {inPortal ? (
                <span className="hidden rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800 sm:inline-flex dark:bg-purple-950/60 dark:text-purple-300">
                  {s.superAdminPortal}
                </span>
              ) : (
                activeDepartment && (
                  <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 sm:inline-flex dark:bg-slate-800 dark:text-slate-300">
                    {lang === 'ckb'
                      ? activeDepartment.nameCkb
                      : activeDepartment.nameEn || activeDepartment.nameCkb}
                  </span>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? s.lightMode : s.darkMode}
                title={darkMode ? s.lightMode : s.darkMode}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-600" />
                )}
                <span className="hidden sm:inline">
                  {darkMode ? s.lightMode : s.darkMode}
                </span>
              </button>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-7xl">
            {inPortal ? (
              portalTab === 'employees' ? (
                <EmployeesPage
                  employees={employees}
                  variables={variables}
                  contracts={contracts}
                  defaultYear={defaultYear}
                  canManageEmployees={true}
                  s={s}
                  onEmployeesChanged={setEmployees}
                  onCreateContractFor={(empId) => {
                    setPreselectedEmpId(empId);
                    setViewMode('department');
                    setDeptTab('new-contract');
                  }}
                />
              ) : (
                <SuperAdminPortal
                  activeTab={portalTab}
                  lang={lang}
                  departments={departments}
                  permissions={permissions}
                  users={users}
                  globalVariables={globalVariables}
                  currentUser={user}
                  settings={settings}
                  customFonts={customFonts}
                  dbDialect={dbDialect}
                  s={s}
                  onEnterDepartment={enterDepartmentWorkspace}
                  onDepartmentsChanged={async (depts) => {
                    setDepartments(depts);
                    const stillActive = depts.find(
                      (d) => d.id === activeDeptId && d.isActive
                    );
                    if (!stillActive && depts[0]) {
                      await loadDepartmentScopedData(depts[0]);
                    }
                  }}
                  onPermissionsChanged={setPermissions}
                  onUsersChanged={setUsers}
                  onGlobalVariablesChanged={(nextGlobals) => {
                    setGlobalVariables(nextGlobals);
                    setVariables((prev) => [
                      ...prev.filter((v) => v.scope !== 'global'),
                      ...nextGlobals,
                    ]);
                  }}
                  onSettingsChanged={setSettings}
                  onFontsChanged={setCustomFonts}
                  onRefreshAll={() => loadWorkspaceData(user, activeDeptId, true)}
                />
              )
            ) : (
              <>
                {deptTab === 'dashboard' && (
                  <DashboardPage
                    employees={employees}
                    contracts={contracts}
                    templates={templates}
                    defaultYear={defaultYear}
                    s={s}
                    onNavigate={(next) => {
                      if (next === 'new-contract') {
                        setPreselectedEmpId(null);
                        setNewOrderResetToken((t) => t + 1);
                      }
                      setDeptTab(next);
                    }}
                    onPrintContract={(c) =>
                      setPrintPayload({
                        title: c.employeeName,
                        items: [
                          {
                            id: c.id,
                            title: c.employeeName,
                            html: c.renderedHtmlSnapshot,
                            hasDocx: c.hasDocx,
                          },
                        ],
                      })
                    }
                  />
                )}

                {deptTab === 'correspondence' && (
                  <CorrespondencePage
                    lang={lang}
                    appTitle={s.appTitle}
                    activeDepartmentId={activeDepartment?.id ?? null}
                    isHead={isDeptAdmin}
                    onCountsChanged={setLetterCounts}
                    onOpenPrintModal={(title, items) => setPrintPayload({ title, items })}
                    onOpenTemplateComposer={
                      canIssueOrders
                        ? () => {
                            setPreselectedEmpId(null);
                            setNewOrderResetToken((t) => t + 1);
                            setDeptTab('new-contract');
                          }
                        : undefined
                    }
                  />
                )}

                {deptTab === 'employees' && (
                  <EmployeesPage
                    employees={employees}
                    variables={variables}
                    contracts={contracts}
                    defaultYear={defaultYear}
                    canManageEmployees={canManageEmployees}
                    s={s}
                    onEmployeesChanged={setEmployees}
                    onCreateContractFor={(empId) => {
                      setPreselectedEmpId(empId);
                      setDeptTab('new-contract');
                    }}
                  />
                )}

                {deptTab === 'new-contract' && canIssueOrders && (
                  <NewContractPage
                    employees={employees}
                    templates={templates}
                    variables={variables}
                    contracts={contracts}
                    entityModules={activeRenewalModules.filter((m) => m.targetType === 'entity')}
                    moduleDataMap={moduleDataMap}
                    isSuperAdmin={user.isSuperAdmin}
                    lang={lang}
                    defaultYear={defaultYear}
                    departmentId={activeDepartment?.id}
                    resetToken={newOrderResetToken}
                    preselectedEmployeeId={preselectedEmpId}
                    s={s}
                    onClearPreselectedEmployee={() => setPreselectedEmpId(null)}
                    onContractCreated={async () => {
                      const cRes = await api.getContracts();
                      setContracts(cRes.contracts);
                    }}
                    onOpenPrintModal={(title, items, batchId) =>
                      setPrintPayload({ title, items, batchId })
                    }
                    onSendToCorrespondence={(c) => setSendContractTarget(c)}
                  />
                )}

                {deptTab === 'history' && (
                  <HistoryPage
                    contracts={contracts}
                    lang={lang}
                    s={s}
                    onRefresh={async () => {
                      const cRes = await api.getContracts();
                      setContracts(cRes.contracts);
                    }}
                    onOpenPrintModal={(title, items, batchId) =>
                      setPrintPayload({ title, items, batchId })
                    }
                    onSendToCorrespondence={(c) => setSendContractTarget(c)}
                  />
                )}

                {deptTab.startsWith('module:') && (() => {
                  const modKey = deptTab.slice('module:'.length);
                  const mod = activeRenewalModules.find((m) => m.permKey === modKey);
                  if (!mod) return null;
                  const data = moduleDataMap[modKey] ?? { entities: [], renewals: [] };
                  return (
                    <ModuleRenewalsPage
                      module={mod}
                      lang={lang}
                      entities={data.entities}
                      renewals={data.renewals}
                      templates={templates}
                      employees={employees}
                      variables={variables}
                      canManageModule={isDeptAdmin}
                      isSuperAdmin={user.isSuperAdmin}
                      defaultYear={defaultYear}
                      s={s}
                      onRefresh={() => loadSingleModuleData(modKey)}
                      onOpenPrintModal={(title, items) => setPrintPayload({ title, items })}
                    />
                  );
                })()}

                {deptTab === 'settings' && isDeptAdmin && (
                  <SettingsPage
                    settings={settings}
                    customFonts={customFonts}
                    dbDialect={dbDialect}
                    departments={departments}
                    activeDepartment={activeDepartment}
                    variables={variables}
                    templates={templates}
                    modules={activeDepartmentModules}
                    entityModules={activeRenewalModules.filter((m) => m.targetType === 'entity')}
                    lang={lang}
                    users={users}
                    currentUser={user}
                    isDeptAdmin={isDeptAdmin}
                    s={s}
                    onRefreshAll={() => loadWorkspaceData(user, activeDeptId, true)}
                    onDepartmentsChanged={setDepartments}
                    onVariablesChanged={(nextVars) => {
                      setVariables(nextVars);
                      setGlobalVariables(nextVars.filter((v) => v.scope === 'global'));
                    }}
                    onTemplatesChanged={setTemplates}
                    onUsersChanged={setUsers}
                    onSettingsChanged={setSettings}
                    onFontsChanged={setCustomFonts}
                    onOpenPrintModal={(title, items) => setPrintPayload({ title, items })}
                  />
                )}
              </>
            )}
          </div>
        </main>
        </div>
      </div>

      {printPayload && (
        <BatchPrintModal
          title={printPayload.title}
          items={printPayload.items}
          batchId={printPayload.batchId}
          documentFont={documentFont}
          s={s}
          onClose={() => setPrintPayload(null)}
        />
      )}

      {sendContractTarget && (
        <SendContractModal
          contract={sendContractTarget}
          lang={lang}
          activeDepartmentId={activeDepartment?.id ?? null}
          onClose={() => setSendContractTarget(null)}
          onSent={() => {
            setSendContractTarget(null);
            api
              .getLetterCounts()
              .then(setLetterCounts)
              .catch(() => undefined);
            setDeptTab('correspondence');
          }}
        />
      )}
    </div>
  );
}
