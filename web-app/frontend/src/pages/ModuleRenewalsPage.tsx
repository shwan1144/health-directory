import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  Lock,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, getApiDepartmentId } from '../api/client';
import type { PrintableItem } from '../components/BatchPrintModal';
import { DynamicFieldInput } from '../components/DynamicFieldInput';
import type { AppStrings } from '../i18n/strings';
import type {
  EmployeeDto,
  ModuleEntityDto,
  ModuleRenewalDto,
  PermissionDefDto,
  TemplateDto,
  VariableDefDto,
} from '../types';

interface Props {
  module: PermissionDefDto;
  lang: 'ckb' | 'en';
  entities: ModuleEntityDto[];
  renewals: ModuleRenewalDto[];
  templates: TemplateDto[];
  employees: EmployeeDto[];
  variables: VariableDefDto[];
  canManageModule: boolean;
  isSuperAdmin?: boolean;
  defaultYear: number;
  s: AppStrings;
  onRefresh: () => Promise<void>;
  onOpenPrintModal: (title: string, items: PrintableItem[]) => void;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

function parseDateSafe(raw: string): Date | null {
  const clean = raw.trim().replace(/-/g, '/');
  const m = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function addMonthsToDateStr(startStr: string, months: number): string {
  const clean = startStr.trim().replace(/-/g, '/');
  const m = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return `${new Date().getFullYear()}/12/31`;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  if (mo === 1 && da === 1 && months === 12) {
    return `${y}/12/31`;
  }
  const dt = new Date(y, mo - 1 + months, da - 1);
  return `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')}`;
}

function defaultPeriodForYear(year: number, periodMonths: number): { from: string; until: string } {
  const from = `${year}/01/01`;
  const until = addMonthsToDateStr(from, periodMonths || 12);
  return { from, until };
}

type HealthState = 'active' | 'expiring' | 'expired' | 'unrenewed' | 'suspended' | 'closed';

interface ExpiryInfo {
  expiryDate: string;
  diffDays: number | null;
  health: HealthState;
}

export function ModuleRenewalsPage({
  module,
  lang,
  entities,
  renewals,
  templates,
  employees,
  variables,
  canManageModule,
  isSuperAdmin = false,
  defaultYear,
  s,
  onRefresh,
  onOpenPrintModal,
}: Props) {
  const isEmployeeMode = module.targetType === 'employee';
  const hasRenewal = module.hasRenewal !== false;
  const enforceUniqueYear = hasRenewal && !module.allowDuplicateRenewal;
  const linkToEmployee = Boolean(module.linkToEmployee);
  const periodMonths = module.renewalPeriodMonths || 12;
  const warningDays = module.expiryWarningDays || 30;
  const moduleTitle = lang === 'ckb' ? module.labelCkb : module.labelEn || module.labelCkb;
  const entitySingular =
    lang === 'ckb'
      ? module.entityLabelCkb || s.recordName
      : module.entityLabelEn || module.entityLabelCkb || s.recordName;

  const entityVars = useMemo(
    () =>
      variables
        .filter(
          (v) => v.isActive && v.scope === 'entity' && v.moduleKey === module.permKey
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [variables, module.permKey]
  );

  const moduleContractVars = useMemo(
    () =>
      variables
        .filter(
          (v) =>
            v.isActive &&
            v.scope === 'contract' &&
            v.moduleKey === module.permKey &&
            v.fieldType !== 'autoSequence'
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [variables, module.permKey]
  );

  const moduleGlobalVars = useMemo(
    () =>
      variables
        .filter(
          (v) =>
            v.isActive &&
            v.scope === 'global' &&
            (v.moduleKey === '' || v.moduleKey === module.permKey)
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [variables, module.permKey]
  );

  const moduleTemplates = useMemo(() => {
    const exact = templates.filter((t) => t.moduleKey === module.permKey);
    if (exact.length > 0) {
      const untagged = templates.filter((t) => t.moduleKey === '');
      return [...exact, ...untagged];
    }
    return templates;
  }, [templates, module.permKey]);

  const [subTab, setSubTab] = useState<'records' | 'history'>('records');
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [historyYearFilter, setHistoryYearFilter] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'unrenewed' | 'active' | 'expiring' | 'expired'
  >('all');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Add/Edit Entity modal (only used when targetType === 'entity')
  const [editingEntity, setEditingEntity] = useState<ModuleEntityDto | null | undefined>(undefined);
  const [formState, setFormState] = useState({
    licenseNumber: '',
    name: '',
    employeeId: '' as string,
    issueDate: todayStr(),
    expiryDate: defaultPeriodForYear(defaultYear, periodMonths).until,
    status: 'active' as ModuleEntityDto['status'],
    notes: '',
  });
  const [entityFieldValues, setEntityFieldValues] = useState<Record<number, string>>({});

  // Renew / Issue modal
  const [renewTargetIds, setRenewTargetIds] = useState<number[] | null>(null);
  const [renewalYear, setRenewalYear] = useState(defaultYear);
  const [renewalDate, setRenewalDate] = useState(todayStr());
  const [validFrom, setValidFrom] = useState(defaultPeriodForYear(defaultYear, periodMonths).from);
  const [validUntil, setValidUntil] = useState(
    defaultPeriodForYear(defaultYear, periodMonths).until
  );
  const [feeAmount, setFeeAmount] = useState('');
  const [renewNotes, setRenewNotes] = useState('');
  const [renewContractValues, setRenewContractValues] = useState<Record<number, string>>({});
  const [renewGlobalOverrides, setRenewGlobalOverrides] = useState<Record<string, string>>({});
  const [templateId, setTemplateId] = useState<number | ''>(
    moduleTemplates.find((t) => t.isDefault)?.id ?? moduleTemplates[0]?.id ?? ''
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Reset UI selection when switching modules
  useEffect(() => {
    setSelectedIds(new Set());
    setSearch('');
    setStatusFilter('all');
    setSubTab('records');
    setError('');
    setEditingEntity(undefined);
    setRenewTargetIds(null);
  }, [module.permKey]);

  const empNameVarIds = useMemo(() => {
    const empVars = variables.filter((v) => v.scope === 'employee');
    const ids = empVars
      .filter((v) => v.label.includes('ناوی سیانی') || v.varKey.includes('ناوی'))
      .map((v) => v.id);
    return ids.length > 0 ? ids : empVars.map((v) => v.id);
  }, [variables]);

  const empWorkplaceVarId = useMemo(() => {
    const v = variables.find(
      (x) =>
        x.scope === 'employee' &&
        (x.varKey.includes('شوێنی_کار') || x.label.includes('شوێنی کار'))
    );
    return v?.id ?? null;
  }, [variables]);

  const empPhoneVarId = useMemo(() => {
    const v = variables.find(
      (x) =>
        x.scope === 'employee' &&
        (x.varKey.includes('مۆبایل') || x.label.includes('مۆبایل'))
    );
    return v?.id ?? null;
  }, [variables]);

  const getEmpName = (e: EmployeeDto) => {
    for (const id of empNameVarIds) {
      if (e.values[id]?.trim()) return e.values[id].trim();
    }
    return e.employeeCode || `#${e.id}`;
  };

  // Map: targetId -> renewal for the currently selectedYear (for STRICT duplicate blocking!)
  const renewalForSelectedYear = useMemo(() => {
    const map = new Map<number, ModuleRenewalDto>();
    for (const r of renewals) {
      if (r.renewalYear === selectedYear && !map.has(r.targetId)) {
        map.set(r.targetId, r);
      }
    }
    return map;
  }, [renewals, selectedYear]);

  // Map: targetId -> latest renewal across all years (for expiry countdown)
  const latestRenewalByTarget = useMemo(() => {
    const map = new Map<number, ModuleRenewalDto>();
    for (const r of renewals) {
      const existing = map.get(r.targetId);
      if (
        !existing ||
        r.renewalYear > existing.renewalYear ||
        (r.renewalYear === existing.renewalYear && r.id > existing.id)
      ) {
        map.set(r.targetId, r);
      }
    }
    return map;
  }, [renewals]);

  // Available years for year selector
  const availableYears = useMemo(() => {
    const set = new Set<number>([defaultYear - 1, defaultYear, defaultYear + 1]);
    for (const r of renewals) set.add(r.renewalYear);
    return Array.from(set).sort((a, b) => b - a);
  }, [defaultYear, renewals]);

  const computeExpiryInfo = (
    rawExpiryDate: string,
    explicitStatus?: ModuleEntityDto['status']
  ): ExpiryInfo => {
    if (explicitStatus === 'suspended' || explicitStatus === 'closed') {
      return { expiryDate: rawExpiryDate, diffDays: null, health: explicitStatus };
    }
    const exp = parseDateSafe(rawExpiryDate);
    if (!exp) {
      return { expiryDate: rawExpiryDate, diffDays: null, health: 'unrenewed' };
    }
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.ceil(
      (exp.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays < 0) return { expiryDate: rawExpiryDate, diffDays, health: 'expired' };
    if (diffDays <= warningDays)
      return { expiryDate: rawExpiryDate, diffDays, health: 'expiring' };
    return { expiryDate: rawExpiryDate, diffDays, health: 'active' };
  };

  // Unified list of rows (works identically for Entities and Shared Employees!)
  const rows = useMemo(() => {
    if (isEmployeeMode) {
      return employees
        .filter((e) => e.isActive)
        .map((emp) => {
          const yearRenewal = renewalForSelectedYear.get(emp.id) ?? null;
          const latest = latestRenewalByTarget.get(emp.id) ?? null;
          const expiry = computeExpiryInfo(latest?.validUntil ?? '');
          return {
            id: emp.id,
            title: getEmpName(emp),
            subtitle: empWorkplaceVarId ? emp.values[empWorkplaceVarId] || '' : '',
            code: emp.employeeCode || `#${emp.id}`,
            secondaryA: empWorkplaceVarId ? emp.values[empWorkplaceVarId] || '—' : '—',
            secondaryB: empPhoneVarId ? emp.values[empPhoneVarId] || '' : '',
            address: '',
            phone: empPhoneVarId ? emp.values[empPhoneVarId] || '' : '',
            expiry,
            yearRenewal,
            latestRenewal: latest,
            canRenewInYear: !yearRenewal,
            rawEntity: null as ModuleEntityDto | null,
          };
        });
    }

    return entities.map((ent) => {
      const yearRenewal = renewalForSelectedYear.get(ent.id) ?? null;
      const latest = latestRenewalByTarget.get(ent.id) ?? null;
      const expiry = computeExpiryInfo(ent.expiryDate || latest?.validUntil || '', ent.status);
      return {
        id: ent.id,
        title: ent.name,
        subtitle: entityVars[0]
          ? ent.values?.[entityVars[0].id] || ''
          : ent.specialty,
        code: ent.licenseNumber || `#${ent.id}`,
        secondaryA: entityVars[0]
          ? ent.values?.[entityVars[0].id] || '—'
          : ent.ownerName || '—',
        secondaryB: entityVars[1]
          ? ent.values?.[entityVars[1].id] || ''
          : ent.directorName && ent.directorName !== ent.ownerName
            ? ent.directorName
            : '',
        address: ent.address,
        phone: ent.phone,
        expiry,
        yearRenewal,
        latestRenewal: latest,
        canRenewInYear:
          (!enforceUniqueYear || !yearRenewal) &&
          ent.status !== 'suspended' &&
          ent.status !== 'closed',
        rawEntity: ent,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isEmployeeMode,
    employees,
    entities,
    renewalForSelectedYear,
    latestRenewalByTarget,
    empNameVarIds,
    empWorkplaceVarId,
    empPhoneVarId,
    warningDays,
  ]);

  // Clear selections that are already locked when switching selectedYear
  useEffect(() => {
    if (!enforceUniqueYear) return;
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<number>();
      for (const id of prev) {
        if (!renewalForSelectedYear.has(id)) next.add(id);
      }
      return next;
    });
  }, [selectedYear, renewalForSelectedYear, enforceUniqueYear]);

  const stats = useMemo(() => {
    let renewedThisYear = 0;
    let expiring = 0;
    let expiredOrNeeds = 0;
    for (const r of rows) {
      if (r.yearRenewal) renewedThisYear++;
      if (r.expiry.health === 'expiring') expiring++;
      if (
        r.expiry.health === 'expired' ||
        r.expiry.health === 'unrenewed' ||
        !r.yearRenewal
      ) {
        expiredOrNeeds++;
      }
    }
    return {
      total: rows.length,
      renewedThisYear,
      expiring,
      expiredOrNeeds,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'unrenewed' && r.yearRenewal) return false;
      if (statusFilter === 'active' && r.expiry.health !== 'active') return false;
      if (statusFilter === 'expiring' && r.expiry.health !== 'expiring') return false;
      if (
        statusFilter === 'expired' &&
        r.expiry.health !== 'expired' &&
        r.expiry.health !== 'unrenewed'
      ) {
        return false;
      }
      if (!q) return true;
      const dynamicHit = r.rawEntity
        ? Object.values(r.rawEntity.values ?? {}).some((v) =>
            v.toLowerCase().includes(q)
          )
        : false;
      return (
        dynamicHit ||
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.secondaryA.toLowerCase().includes(q) ||
        r.secondaryB.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const filteredHistory = useMemo(() => {
    if (historyYearFilter === 'all') return renewals;
    return renewals.filter((r) => r.renewalYear === historyYearFilter);
  }, [renewals, historyYearFilter]);

  const openNewEntity = () => {
    setError('');
    const issue = todayStr();
    setFormState({
      licenseNumber: '',
      name: '',
      employeeId: '',
      issueDate: issue,
      expiryDate: hasRenewal ? addMonthsToDateStr(issue, periodMonths) : '',
      status: 'active',
      notes: '',
    });
    const initVals: Record<number, string> = {};
    for (const v of entityVars) {
      initVals[v.id] =
        v.fieldType === 'date' && v.defaultValue.trim().toUpperCase() === '@TODAY'
          ? issue
          : v.defaultValue;
    }
    setEntityFieldValues(initVals);
    setEditingEntity(null);
  };

  const openEditEntity = (ent: ModuleEntityDto) => {
    setError('');
    setFormState({
      licenseNumber: ent.licenseNumber,
      name: ent.name,
      employeeId: ent.employeeId ? String(ent.employeeId) : '',
      issueDate: ent.issueDate,
      expiryDate: ent.expiryDate,
      status: ent.status,
      notes: ent.notes,
    });
    const initVals: Record<number, string> = {};
    for (const v of entityVars) {
      initVals[v.id] = ent.values?.[v.id] ?? v.defaultValue;
    }
    setEntityFieldValues(initVals);
    setEditingEntity(ent);
  };

  const handleSaveEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.saveModuleEntity(module.permKey, {
        id: editingEntity?.id,
        ...formState,
        employeeId: formState.employeeId ? Number(formState.employeeId) : null,
        values: entityFieldValues,
      });
      await onRefresh();
      setEditingEntity(undefined);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const openRenewModal = (ids: number[]) => {
    // Strictly exclude any target already renewed in selectedYear when module enforces yearly lock
    const eligible = enforceUniqueYear
      ? ids.filter((id) => !renewalForSelectedYear.has(id))
      : ids;
    if (eligible.length === 0) {
      setError(s.strictNoDuplicateHint);
      return;
    }
    setError('');
    const today = todayStr();
    const period = defaultPeriodForYear(selectedYear, periodMonths);
    setRenewalYear(selectedYear);
    setRenewalDate(today);
    setValidFrom(hasRenewal ? period.from : '');
    setValidUntil(hasRenewal ? period.until : '');
    setFeeAmount('');
    setRenewNotes('');
    const cVals: Record<number, string> = {};
    for (const v of moduleContractVars) {
      cVals[v.id] =
        v.fieldType === 'date' && v.defaultValue.trim().toUpperCase() === '@TODAY'
          ? today
          : v.defaultValue;
    }
    setRenewContractValues(cVals);
    const gVals: Record<string, string> = {};
    for (const v of moduleGlobalVars) {
      gVals[v.varKey] = v.defaultValue;
    }
    setRenewGlobalOverrides(gVals);
    setTemplateId(
      moduleTemplates.find((t) => t.isDefault)?.id ?? moduleTemplates[0]?.id ?? ''
    );
    setRenewTargetIds(eligible);
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTargetIds || renewTargetIds.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.renewModuleTargets(module.permKey, {
        targetIds: renewTargetIds,
        renewalYear,
        renewalDate,
        validFrom: hasRenewal ? validFrom : '',
        validUntil: hasRenewal ? validUntil : '',
        feeAmount,
        notes: renewNotes,
        templateId: templateId ? Number(templateId) : null,
        contractValues: renewContractValues,
        globalOverrides: renewGlobalOverrides,
      });
      await onRefresh();
      setSelectedIds(new Set());
      setRenewTargetIds(null);
      const printable = res.renewals.filter((r) => r.renderedHtmlSnapshot);
      if (printable.length > 0) {
        onOpenPrintModal(
          `${moduleTitle} (${printable.length})`,
          printable.map((r) => ({
            id: r.id,
            title: r.targetName,
            html: r.renderedHtmlSnapshot,
          }))
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const deptQs = getApiDepartmentId() ? `?departmentId=${getApiDepartmentId()}` : '';
  const inputCls =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

  const renderTimeBadge = (expiry: ExpiryInfo) => {
    if (expiry.health === 'suspended') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
          {s.statusSuspended}
        </span>
      );
    }
    if (expiry.health === 'closed') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
          {s.statusClosed}
        </span>
      );
    }
    if (expiry.health === 'unrenewed' || expiry.diffDays === null) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
          <Clock className="h-3 w-3" />
          {s.notRenewedYet}
        </span>
      );
    }
    if (expiry.health === 'expired') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 dark:bg-red-950/60 dark:text-red-400">
          <AlertTriangle className="h-3 w-3" />
          {s.expiredAgo} ({Math.abs(expiry.diffDays)} {s.daysUnit})
        </span>
      );
    }
    if (expiry.health === 'expiring') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          <Clock className="h-3 w-3" />
          {expiry.diffDays} {s.daysLeft}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        {expiry.diffDays} {s.daysLeft}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Module Header Banner with Renewal Period & Year Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400">
            {isEmployeeMode ? (
              <Users className="h-5 w-5" />
            ) : (
              <CalendarClock className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {moduleTitle}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              {hasRenewal ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <Clock className="h-3 w-3" />
                    {periodMonths} {s.monthsUnit}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    {warningDays} {s.daysUnit}
                  </span>
                  {enforceUniqueYear && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                      <Lock className="h-3 w-3" />
                      {s.lockedYearlyBadge}
                    </span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {s.registryOnlyBadge}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {s.renewalYearLabel}:
          </label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            dir="ltr"
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-extrabold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: s.totalRecords,
            val: stats.total,
            icon: isEmployeeMode ? Users : Building2,
            color: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400',
          },
          {
            label: `${s.renewedForYear} ${selectedYear}`,
            val: stats.renewedThisYear,
            icon: CheckCircle2,
            color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400',
          },
          {
            label: s.statusExpiringSoon,
            val: stats.expiring,
            icon: AlertTriangle,
            color: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
          },
          {
            label: `${s.needsRenewal} (${selectedYear})`,
            val: Math.max(0, stats.total - stats.renewedThisYear),
            icon: Clock,
            color: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400',
          },
        ].map((st) => {
          const Icon = st.icon;
          return (
            <div
              key={st.label}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {st.label}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                  {st.val}
                </p>
              </div>
              <div className={`rounded-xl p-3 ${st.color}`}>
                <Icon className="h-6 w-6" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Sub-Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('records')}
            className={`rounded-lg px-3.5 py-1.5 cursor-pointer ${
              subTab === 'records'
                ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {isEmployeeMode ? s.navEmployees : entitySingular} ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`rounded-lg px-3.5 py-1.5 cursor-pointer ${
              subTab === 'history'
                ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {s.labRenewalHistoryTab} ({renewals.length})
          </button>
        </div>

        {canManageModule && subTab === 'records' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const eligible = filteredRows
                  .filter((r) => r.canRenewInYear)
                  .map((r) => r.id);
                setSelectedIds(new Set(eligible));
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              {s.selectAllUnrenewed}
            </button>
            {selectedIds.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {s.clearSelection}
                </button>
                <button
                  type="button"
                  onClick={() => openRenewModal(Array.from(selectedIds))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  {s.batchRenewLicenses} ({selectedIds.size})
                </button>
              </>
            )}
            {!isEmployeeMode && (
              <button
                type="button"
                onClick={openNewEntity}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {s.registerNewRecord} ({entitySingular})
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* ---------------- RECORDS TAB (ENTITIES OR EMPLOYEES) ---------------- */}
      {subTab === 'records' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="relative min-w-[220px] max-w-md flex-1">
              <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={s.search}
                className="w-full rounded-xl border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(['all', 'unrenewed', 'active', 'expiring', 'expired'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                    statusFilter === f
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {f === 'all'
                    ? s.all
                    : f === 'unrenewed'
                      ? `${s.needsRenewal} (${selectedYear})`
                      : f === 'active'
                        ? s.statusActive
                        : f === 'expiring'
                          ? s.statusExpiringSoon
                          : s.statusExpired}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            {filteredRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {s.noRecordsYet}
              </div>
            ) : (
              <table className="w-full text-start text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    {canManageModule && <th className="w-10 px-4 py-3"></th>}
                    <th className="px-4 py-3 text-start">{entitySingular}</th>
                    <th className="px-4 py-3 text-start">
                      {isEmployeeMode ? s.employeeCode : s.recordCodeLabel}
                    </th>
                    {!isEmployeeMode && (
                      <th className="px-4 py-3 text-start">
                        {entityVars[0]?.label || s.ownerName}
                      </th>
                    )}
                    {hasRenewal && (
                      <>
                        <th className="px-4 py-3 text-start">{s.expiryDate}</th>
                        <th className="px-4 py-3 text-start">{s.timeRemaining}</th>
                        <th className="px-4 py-3 text-start">
                          {s.yearStatus} ({selectedYear})
                        </th>
                      </>
                    )}
                    <th className="px-4 py-3 text-end"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRows.map((row) => {
                    const checked = selectedIds.has(row.id);
                    const locked = !row.canRenewInYear;
                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                      >
                        {canManageModule && (
                          <td className="px-4 py-3">
                            {enforceUniqueYear && row.yearRenewal ? (
                              <span
                                title={`${s.renewedForYear} ${selectedYear} — ${s.lockedYearlyBadge}`}
                                className="inline-flex text-emerald-600 dark:text-emerald-400"
                              >
                                <Lock className="h-4 w-4" />
                              </span>
                            ) : locked ? (
                              <span className="inline-flex text-slate-300 dark:text-slate-600">
                                <Square className="h-4 w-4" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(row.id)) next.delete(row.id);
                                    else next.add(row.id);
                                    return next;
                                  })
                                }
                                className="text-slate-500 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
                              >
                                {checked ? (
                                  <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Square className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-slate-100">
                            {row.title}
                          </div>
                          {row.subtitle && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {row.subtitle}
                            </div>
                          )}
                        </td>
                        <td
                          className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300"
                          dir="ltr"
                        >
                          {row.code}
                        </td>
                        {!isEmployeeMode && (
                          <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                            <div>{row.secondaryA}</div>
                            {row.secondaryB && (
                              <div className="text-xs text-slate-400 dark:text-slate-500">
                                {row.secondaryB}
                              </div>
                            )}
                          </td>
                        )}
                        {hasRenewal && (
                          <>
                            <td
                              className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300"
                              dir="ltr"
                            >
                              {row.expiry.expiryDate || '—'}
                            </td>
                            <td className="px-4 py-3">{renderTimeBadge(row.expiry)}</td>
                            <td className="px-4 py-3">
                              {row.yearRenewal ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  {enforceUniqueYear && <Lock className="h-3 w-3" />}
                                  {s.renewed} ({row.yearRenewal.renewalNumber})
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                  {s.needsRenewal}
                                </span>
                              )}
                            </td>
                          </>
                        )}
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-1.5">
                            {row.yearRenewal && row.yearRenewal.renderedHtmlSnapshot && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenPrintModal(row.title, [
                                    {
                                      id: row.yearRenewal!.id,
                                      title: row.title,
                                      html: row.yearRenewal!.renderedHtmlSnapshot,
                                    },
                                  ])
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                <Printer className="h-3.5 w-3.5" />
                                {s.print}
                              </button>
                            )}
                            {canManageModule &&
                              row.canRenewInYear &&
                              (!enforceUniqueYear || !row.yearRenewal) && (
                                <button
                                  type="button"
                                  onClick={() => openRenewModal([row.id])}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60 cursor-pointer"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                  {hasRenewal ? s.renewLicense : s.issueDocument}
                                </button>
                              )}
                            {canManageModule && row.rawEntity && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditEntity(row.rawEntity!)}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!window.confirm(`${s.confirmDelete}\n${row.title}`)) return;
                                    await api.deleteModuleEntity(module.permKey, row.id);
                                    await onRefresh();
                                  }}
                                  className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ---------------- RENEWAL HISTORY TAB ---------------- */}
      {subTab === 'history' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">{s.strictNoDuplicateHint}</p>
            <select
              value={historyYearFilter}
              onChange={(e) =>
                setHistoryYearFilter(
                  e.target.value === 'all' ? 'all' : Number(e.target.value)
                )
              }
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">{s.allYears}</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            {filteredHistory.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {s.noContractsYet}
              </div>
            ) : (
              <table className="w-full text-start text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 text-start">{entitySingular}</th>
                    <th className="px-4 py-3 text-start">#</th>
                    <th className="px-4 py-3 text-start">
                      {s.validFrom} → {s.validUntil}
                    </th>
                    <th className="px-4 py-3 text-start">{s.feeAmount}</th>
                    <th className="px-4 py-3 text-end"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHistory.map((r) => (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {r.targetName}
                        </div>
                        {r.targetCode && (
                          <div className="text-xs text-slate-400 dark:text-slate-500">
                            {r.targetCode}
                          </div>
                        )}
                      </td>
                      <td
                        className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300"
                        dir="ltr"
                      >
                        {r.renewalNumber} ({r.renewalYear})
                      </td>
                      <td
                        className="px-4 py-3 text-slate-600 dark:text-slate-300"
                        dir="ltr"
                      >
                        {r.validFrom} → {r.validUntil}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {r.feeAmount || '—'}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          {r.renderedHtmlSnapshot && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenPrintModal(r.targetName, [
                                  {
                                    id: r.id,
                                    title: r.targetName,
                                    html: r.renderedHtmlSnapshot,
                                  },
                                ])
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60 cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {s.print}
                            </button>
                          )}
                          {r.hasDocx && (
                            <a
                              href={`/api/modules/${encodeURIComponent(module.permKey)}/renewals/${r.id}/docx${deptQs}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                            >
                              <Download className="h-3.5 w-3.5" />
                              .docx
                            </a>
                          )}
                          {canManageModule && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(s.confirmDelete)) return;
                                await api.deleteModuleRenewal(module.permKey, r.id);
                                await onRefresh();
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
            )}
          </div>
        </div>
      )}

      {/* ---------------- REGISTER / EDIT ENTITY MODAL ---------------- */}
      {!isEmployeeMode && editingEntity !== undefined && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingEntity ? `${s.editRecord} (${entitySingular})` : `${s.registerNewRecord} (${entitySingular})`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingEntity(undefined)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEntity} className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {entitySingular} *
                  </label>
                  <input
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.recordCodeLabel}
                  </label>
                  <input
                    dir="ltr"
                    value={formState.licenseNumber}
                    onChange={(e) => setFormState({ ...formState, licenseNumber: e.target.value })}
                    className={inputCls}
                  />
                </div>

                {linkToEmployee && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {s.linkedEmployeeLabel}
                    </label>
                    <select
                      value={formState.employeeId}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, employeeId: e.target.value }))
                      }
                      className={inputCls}
                    >
                      <option value="">—</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {getEmpName(emp)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {entityVars.map((v) => (
                  <DynamicFieldInput
                    key={v.id}
                    variable={v}
                    value={entityFieldValues[v.id] ?? ''}
                    onChange={(val) =>
                      setEntityFieldValues((prev) => ({ ...prev, [v.id]: val }))
                    }
                    s={s}
                  />
                ))}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.issueDate}
                  </label>
                  <input
                    dir="ltr"
                    value={formState.issueDate}
                    onChange={(e) => {
                      const nextIssue = e.target.value;
                      setFormState((prev) => ({
                        ...prev,
                        issueDate: nextIssue,
                        expiryDate:
                          hasRenewal && !editingEntity && parseDateSafe(nextIssue)
                            ? addMonthsToDateStr(nextIssue, periodMonths)
                            : prev.expiryDate,
                      }));
                    }}
                    className={inputCls}
                  />
                </div>
                {hasRenewal && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {s.expiryDate}
                    </label>
                    <input
                      dir="ltr"
                      value={formState.expiryDate}
                      onChange={(e) => setFormState({ ...formState, expiryDate: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Status
                  </label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        status: e.target.value as ModuleEntityDto['status'],
                      })
                    }
                    className={inputCls}
                  >
                    <option value="active">{s.statusActive}</option>
                    {hasRenewal && <option value="expired">{s.statusExpired}</option>}
                    <option value="suspended">{s.statusSuspended}</option>
                    <option value="closed">{s.statusClosed}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.notes}
                </label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingEntity(undefined)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {s.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {s.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- RENEW / ISSUE MODAL (SINGLE OR BATCH) ---------------- */}
      {renewTargetIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {hasRenewal ? s.renewLicense : s.issueDocument} ({renewTargetIds.length})
              </h3>
              <button
                type="button"
                onClick={() => setRenewTargetIds(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmRenew} className="flex-1 space-y-4 overflow-y-auto p-5">
              {enforceUniqueYear && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{s.strictNoDuplicateHint}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.renewalYearLabel}
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    required
                    value={renewalYear}
                    onChange={(e) => {
                      const y = Number(e.target.value) || defaultYear;
                      setRenewalYear(y);
                      if (hasRenewal) {
                        const p = defaultPeriodForYear(y, periodMonths);
                        setValidFrom(p.from);
                        setValidUntil(p.until);
                      }
                    }}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.issueDate}
                  </label>
                  <input
                    dir="ltr"
                    value={renewalDate}
                    onChange={(e) => setRenewalDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
                {hasRenewal && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {s.validFrom}
                      </label>
                      <input
                        dir="ltr"
                        required
                        value={validFrom}
                        onChange={(e) => {
                          const v = e.target.value;
                          setValidFrom(v);
                          if (parseDateSafe(v)) {
                            setValidUntil(addMonthsToDateStr(v, periodMonths));
                          }
                        }}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {s.validUntil} ({periodMonths} {s.monthsUnit})
                      </label>
                      <input
                        dir="ltr"
                        required
                        value={validUntil}
                        onChange={(e) => setValidUntil(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {s.feeAmount}
                      </label>
                      <input
                        value={feeAmount}
                        onChange={(e) => setFeeAmount(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {s.selectTemplate}
                  </label>
                  <select
                    value={templateId}
                    onChange={(e) =>
                      setTemplateId(e.target.value ? Number(e.target.value) : '')
                    }
                    className={inputCls}
                  >
                    <option value="">—</option>
                    {moduleTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                {moduleContractVars.map((v) => (
                  <DynamicFieldInput
                    key={v.id}
                    variable={v}
                    value={renewContractValues[v.id] ?? ''}
                    onChange={(val) =>
                      setRenewContractValues((prev) => ({ ...prev, [v.id]: val }))
                    }
                    s={s}
                  />
                ))}
              </div>

              {moduleGlobalVars.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {s.tabGlobalVars}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {moduleGlobalVars.map((v) => (
                      <div key={v.id}>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          {v.label}
                        </label>
                        <input
                          disabled={!isSuperAdmin}
                          value={renewGlobalOverrides[v.varKey] ?? v.defaultValue}
                          onChange={(e) =>
                            isSuperAdmin &&
                            setRenewGlobalOverrides((prev) => ({
                              ...prev,
                              [v.varKey]: e.target.value,
                            }))
                          }
                          className={`${inputCls} disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {s.notes}
                </label>
                <textarea
                  rows={2}
                  value={renewNotes}
                  onChange={(e) => setRenewNotes(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRenewTargetIds(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {s.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  {hasRenewal ? s.renewAndPrint : s.generateAndPrint}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
