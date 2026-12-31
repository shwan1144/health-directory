import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Check,
  CheckSquare,
  ChevronLeft,
  FileText,
  Layers,
  Printer,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  Send,
  Square,
  Star,
  User,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { DynamicFieldInput } from '../components/DynamicFieldInput';
import type { PrintableItem } from '../components/BatchPrintModal';
import { getLetterStrings } from '../i18n/letterStrings';
import type { AppStrings } from '../i18n/strings';
import type {
  ContractDto,
  EmployeeDto,
  ModuleEntityDto,
  ModuleRenewalDto,
  PermissionDefDto,
  TemplateDto,
  VariableDefDto,
} from '../types';

const ENTITY_TEMPLATE_KEYS = new Set([
  'ناوی_تاقیگە',
  'ناوی_تۆمار',
  'ژمارەی_مۆڵەت',
  'ناوی_خاوەن_تاقیگە',
  'ناوی_خاوەن',
  'بەڕێوەبەری_تاقیگە',
  'بەڕێوەبەری_هونەری',
  'بواری_تاقیگە',
  'بوار',
  'ساڵی_نوێکردنەوە',
  'ژمارەی_نوێکردنەوە',
  'بەرواری_نوێکردنەوە',
  'بەرواری_بەسەرچوون',
]);

const GENERAL_ORDER_TARGET = '__general__';

const GENERAL_ORDER_TEMPLATE_KEYS = new Set([
  'بۆ',
  'ئاڕاستە_بۆ',
  'ئاڕاستە',
  'بابەتی_فەرمان',
  'بابەتی_نووسراو',
  'وێنەیەک_بۆ',
  'کۆپی_بۆ',
  'ژمارەی_فەرمان',
  'بەرواری_فەرمان',
  'ناوەڕۆک',
]);

interface Props {
  employees: EmployeeDto[];
  templates: TemplateDto[];
  variables: VariableDefDto[];
  contracts: ContractDto[];
  entityModules?: PermissionDefDto[];
  moduleDataMap?: Record<string, { entities: ModuleEntityDto[]; renewals: ModuleRenewalDto[] }>;
  isSuperAdmin?: boolean;
  lang?: 'ckb' | 'en';
  defaultYear: number;
  departmentId?: number | null;
  resetToken?: number;
  preselectedEmployeeId: number | null;
  s: AppStrings;
  onClearPreselectedEmployee?: () => void;
  onContractCreated: () => Promise<void>;
  onOpenPrintModal: (title: string, items: PrintableItem[], batchId?: string) => void;
  onSendToCorrespondence?: (contract: ContractDto) => void;
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u200c\u200d\u0640]/g, '')
    .replace(/[يیێى]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[ەهة]/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function todayFormatted(): string {
  const d = new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function NewContractPage({
  employees,
  templates,
  variables,
  contracts,
  entityModules = [],
  moduleDataMap = {},
  isSuperAdmin = false,
  lang = 'ckb',
  defaultYear,
  departmentId,
  resetToken = 0,
  preselectedEmployeeId,
  s,
  onClearPreselectedEmployee,
  onContractCreated,
  onOpenPrintModal,
  onSendToCorrespondence,
}: Props) {
  const ls = getLetterStrings(lang);
  const [batchMode, setBatchMode] = useState(false);
  const [year, setYear] = useState(defaultYear);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | ''>(
    preselectedEmployeeId ?? ''
  );
  // Target mode: '' (employee), '__general__' (general official order), OR an entity module key (e.g. 'licenses.private_labs')
  const [targetModuleKey, setTargetModuleKey] = useState<string>('');
  const [selectedEntityId, setSelectedEntityId] = useState<number | ''>('');
  const [batchEntityIds, setBatchEntityIds] = useState<Set<number>>(new Set());
  const [orderRecipient, setOrderRecipient] = useState('');
  const [orderSubject, setOrderSubject] = useState('');
  const [orderCc, setOrderCc] = useState('');
  // Always start on Step 1 (Order Type selection) before each order
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | ''>('');
  const [lastTemplateId, setLastTemplateId] = useState<number | null>(null);
  const [templateSearch, setTemplateSearch] = useState('');
  const [showAllFields, setShowAllFields] = useState(false);

  const [contractValues, setContractValues] = useState<Record<number, string>>({});
  const [globalOverrides, setGlobalOverrides] = useState<Record<string, string>>({});
  const [showGlobalOverrides, setShowGlobalOverrides] = useState(false);

  // Batch controls & Employee search
  const [empSearch, setEmpSearch] = useState('');
  const [batchEmpIds, setBatchEmpIds] = useState<Set<number>>(new Set());
  const [prefix, setPrefix] = useState(`${defaultYear}-`);
  const [startSeq, setStartSeq] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activeModuleScopeKey = useMemo(() => {
    if (targetModuleKey && targetModuleKey !== GENERAL_ORDER_TARGET) return targetModuleKey;
    const tpl = templates.find((t) => t.id === Number(selectedTemplateId));
    return tpl?.moduleKey ?? '';
  }, [targetModuleKey, templates, selectedTemplateId]);

  const employeeVars = useMemo(
    () =>
      variables
        .filter((v) => v.scope === 'employee' && v.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [variables]
  );
  const contractVars = useMemo(
    () =>
      variables
        .filter(
          (v) =>
            v.scope === 'contract' &&
            v.isActive &&
            (v.moduleKey === '' || (activeModuleScopeKey && v.moduleKey === activeModuleScopeKey))
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [variables, activeModuleScopeKey]
  );
  const globalVars = useMemo(
    () =>
      variables
        .filter(
          (v) =>
            v.scope === 'global' &&
            v.isActive &&
            (v.moduleKey === '' || (activeModuleScopeKey && v.moduleKey === activeModuleScopeKey))
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [variables, activeModuleScopeKey]
  );

  const varLabelByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of variables) {
      map.set(v.varKey.trim(), v.label);
    }
    return map;
  }, [variables]);

  const preferredNameIds = useMemo(() => {
    const ids: number[] = [];
    for (const v of employeeVars) {
      if (v.varKey.includes('ناوی_سیانی') || v.varKey.toLowerCase().includes('name')) {
        ids.push(v.id);
      }
    }
    for (const v of employeeVars) {
      if (!ids.includes(v.id)) ids.push(v.id);
    }
    return ids;
  }, [employeeVars]);

  const empName = (e: EmployeeDto) => {
    for (const id of preferredNameIds) {
      const v = e.values[id]?.trim();
      if (v) return v;
    }
    return e.employeeCode || `#${e.id}`;
  };

  const detectTemplateTargetModule = (tpl: TemplateDto): string => {
    if (tpl.moduleKey) {
      if (entityModules.some((m) => m.permKey === tpl.moduleKey)) {
        return tpl.moduleKey;
      }
      if (tpl.moduleKey === 'documents.orders') {
        return GENERAL_ORDER_TARGET;
      }
    }
    const normTplName = normalizeText(tpl.name);
    const tplTokens = normTplName.split(' ').filter((w) => w.length >= 2);
    const keys = tpl.detectedVars.map((k) => k.trim());
    const empKeySet = new Set(employeeVars.map((v) => v.varKey.trim()));
    const entityHits = keys.filter((k) => ENTITY_TEMPLATE_KEYS.has(k)).length;
    const empHits = keys.filter((k) => empKeySet.has(k)).length;
    const generalHits = keys.filter((k) => GENERAL_ORDER_TEMPLATE_KEYS.has(k)).length;

    if (entityModules.length > 0) {
      // 1) Score each enabled entity module against template name (handles Kurdish/Arabic variants like ك/ک, ه/ە)
      let bestMod: PermissionDefDto | null = null;
      let bestScore = 0;

      for (const mod of entityModules) {
        const candidates = [
          normalizeText(mod.labelCkb),
          normalizeText(mod.labelEn),
          normalizeText(mod.entityLabelCkb),
          normalizeText(mod.entityLabelEn),
          normalizeText(mod.permKey.replace(/[._-]+/g, ' ')),
        ].filter(Boolean);

        let score = 0;
        for (const cand of candidates) {
          if (!cand) continue;
          if (normTplName === cand) {
            score += 100;
          } else if (normTplName.length >= 4 && cand.includes(normTplName)) {
            score += 60;
          } else if (cand.length >= 4 && normTplName.includes(cand)) {
            score += 45;
          } else {
            const candTokens = cand.split(' ').filter((w) => w.length >= 3);
            const overlap = tplTokens.filter((t) => candTokens.includes(t)).length;
            score += overlap * 15;
          }
        }

        // Tie-breaker: prefer a module that already has registered entities
        const entCount = moduleDataMap[mod.permKey]?.entities?.length ?? 0;
        if (score > 0 && entCount > 0) score += 2;

        if (score > bestScore) {
          bestScore = score;
          bestMod = mod;
        }
      }

      // Strong module-name match wins immediately (e.g. "تاقیگه‌ی لاوه‌كی" -> "نوێكردنه‌وه‌ی تاقیگه‌ی لاوه‌كی")
      if (bestMod && bestScore >= 30) {
        return bestMod.permKey;
      }

      const fallbackMod =
        bestMod ||
        entityModules.find((m) => (moduleDataMap[m.permKey]?.entities?.length ?? 0) > 0) ||
        entityModules[0];

      if (entityHits > 0 && entityHits >= empHits) {
        return fallbackMod.permKey;
      }

      const looksLikeEntityTitle =
        /تاقیگ|مولهت|دهرمانخانه|کلینیک|نورینگه|lab|license|pharmacy|clinic/.test(normTplName);
      if (looksLikeEntityTitle) {
        return fallbackMod.permKey;
      }
    }

    // 2) General / Official Departmental Order (no employee or entity placeholders)
    const looksLikeGeneralOrder =
      /فهرمانی گشتی|گشتاندن|لیژنه|نووسراوی فهرمی|فهرمانی کارگیری|general order|official order|circular|memo/.test(
        normTplName
      );
    if ((generalHits > 0 || looksLikeGeneralOrder) && empHits === 0 && entityHits === 0) {
      return GENERAL_ORDER_TARGET;
    }

    return '';
  };

  const isGeneralOrder = targetModuleKey === GENERAL_ORDER_TARGET;

  const activeEntityModule = useMemo(
    () =>
      targetModuleKey && targetModuleKey !== GENERAL_ORDER_TARGET
        ? entityModules.find((m) => m.permKey === targetModuleKey) ?? null
        : null,
    [entityModules, targetModuleKey]
  );

  const entityList = useMemo(() => {
    if (!activeEntityModule) return [];
    return moduleDataMap[activeEntityModule.permKey]?.entities ?? [];
  }, [activeEntityModule, moduleDataMap]);

  const activeEntities = useMemo(
    () => entityList.filter((e) => e.status === 'active'),
    [entityList]
  );

  const entityLabel = activeEntityModule
    ? lang === 'ckb'
      ? activeEntityModule.entityLabelCkb || activeEntityModule.labelCkb
      : activeEntityModule.entityLabelEn || activeEntityModule.labelEn || activeEntityModule.labelCkb
    : '';

  // Reset to Step 1 when switching departments or explicitly clicking "New Document"
  useEffect(() => {
    setSelectedTemplateId('');
    setLastTemplateId(null);
    setTemplateSearch('');
    setShowAllFields(false);
    setTargetModuleKey('');
    setSelectedEntityId('');
    setBatchEntityIds(new Set());
    setOrderRecipient('');
    setOrderSubject('');
    setOrderCc('');
    setError('');
    setNotice('');
  }, [departmentId, resetToken]);

  // If the previously selected template was removed, go back to Step 1
  useEffect(() => {
    if (
      selectedTemplateId !== '' &&
      !templates.some((t) => t.id === Number(selectedTemplateId))
    ) {
      setSelectedTemplateId('');
    }
  }, [templates, selectedTemplateId]);

  useEffect(() => {
    if (preselectedEmployeeId) {
      setSelectedEmployeeId(preselectedEmployeeId);
      setBatchMode(false);
      setSelectedTemplateId('');
      setNotice('');
      setError('');
    }
  }, [preselectedEmployeeId]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === Number(selectedTemplateId)) ?? null,
    [templates, selectedTemplateId]
  );

  const lastTemplate = useMemo(
    () => (lastTemplateId ? templates.find((t) => t.id === lastTemplateId) ?? null : null),
    [templates, lastTemplateId]
  );

  const detectedKeySet = useMemo(() => {
    if (!selectedTemplate) return new Set<string>();
    return new Set(selectedTemplate.detectedVars.map((k) => k.trim()));
  }, [selectedTemplate]);

  const matchedContractVars = useMemo(() => {
    if (!selectedTemplate || detectedKeySet.size === 0) return [];
    return contractVars.filter((v) => detectedKeySet.has(v.varKey.trim()));
  }, [selectedTemplate, detectedKeySet, contractVars]);

  const extraContractVars = useMemo(() => {
    if (matchedContractVars.length === 0) return [];
    const matchedIds = new Set(matchedContractVars.map((v) => v.id));
    return contractVars.filter((v) => !matchedIds.has(v.id));
  }, [matchedContractVars, contractVars]);

  const visibleContractVars = useMemo(() => {
    const base =
      matchedContractVars.length > 0 && !showAllFields
        ? matchedContractVars
        : contractVars;
    if (!isGeneralOrder) return base;
    const generalHandledKeys = new Set([
      'بۆ',
      'ئاڕاستە_بۆ',
      'ئاڕاستە',
      'بابەت',
      'بابەتی_فەرمان',
      'بابەتی_نووسراو',
      'وێنەیەک_بۆ',
      'کۆپی_بۆ',
    ]);
    return base.filter((v) => !generalHandledKeys.has(v.varKey.trim()));
  }, [matchedContractVars, contractVars, showAllFields, isGeneralOrder]);

  const visibleGlobalVars = useMemo(() => {
    if (!selectedTemplate || detectedKeySet.size === 0 || showAllFields) {
      return globalVars;
    }
    const matched = globalVars.filter((v) => detectedKeySet.has(v.varKey.trim()));
    return matched.length > 0 ? matched : globalVars;
  }, [selectedTemplate, detectedKeySet, globalVars, showAllFields]);

  const previewEmployeeVars = useMemo(() => {
    if (!selectedTemplate || detectedKeySet.size === 0) return employeeVars;
    const matched = employeeVars.filter((v) => detectedKeySet.has(v.varKey.trim()));
    return matched.length > 0 ? matched : employeeVars;
  }, [selectedTemplate, detectedKeySet, employeeVars]);

  const buildDefaultContractValues = () => {
    const nextVals: Record<number, string> = {};
    for (const v of contractVars) {
      if (v.fieldType === 'date' && v.defaultValue.trim().toUpperCase() === '@TODAY') {
        nextVals[v.id] = todayFormatted();
      } else {
        nextVals[v.id] = v.defaultValue;
      }
    }
    return nextVals;
  };

  const buildDefaultGlobalValues = () => {
    const nextGlobals: Record<string, string> = {};
    for (const v of globalVars) {
      nextGlobals[v.varKey] =
        v.fieldType === 'date' && v.defaultValue.trim().toUpperCase() === '@TODAY'
          ? todayFormatted()
          : v.defaultValue;
    }
    return nextGlobals;
  };

  // Seed default contract & global values
  useEffect(() => {
    setContractValues((prev) => ({ ...buildDefaultContractValues(), ...prev }));
    setGlobalOverrides((prev) => ({ ...buildDefaultGlobalValues(), ...prev }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractVars, globalVars]);

  const refreshSequences = async (targetYear: number) => {
    try {
      const res = await api.getNextSequences(targetYear);
      const entries = Object.entries(res.sequences);
      if (entries.length > 0) {
        setContractValues((prev) => {
          const updated = { ...prev };
          for (const [vid, seq] of entries) {
            updated[Number(vid)] = String(seq);
          }
          return updated;
        });
        setStartSeq(String(entries[0][1]));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshSequences(year);
  }, [year, departmentId]);

  const handleSelectOrderType = async (tpl: TemplateDto) => {
    setSelectedTemplateId(tpl.id);
    const detectedModKey = preselectedEmployeeId ? '' : detectTemplateTargetModule(tpl);
    setTargetModuleKey(detectedModKey);
    if (detectedModKey === GENERAL_ORDER_TARGET) {
      setBatchMode(false);
    }
    setSelectedEntityId('');
    setBatchEntityIds(new Set());
    setOrderRecipient('');
    setOrderSubject('');
    setOrderCc('');
    setEmpSearch('');
    setShowAllFields(false);
    setShowGlobalOverrides(false);
    setError('');
    setNotice('');
    setContractValues(buildDefaultContractValues());
    setGlobalOverrides(buildDefaultGlobalValues());
    await refreshSequences(year);
  };

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    const sorted = [...templates].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    if (!q) return sorted;
    return sorted.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.detectedVars.some((k) => k.toLowerCase().includes(q))
    );
  }, [templates, templateSearch]);

  const renewedInYear = useMemo(
    () =>
      new Set(
        contracts
          .filter((c) => c.contractYear === year && c.employeeId != null)
          .map((c) => c.employeeId as number)
      ),
    [contracts, year]
  );

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.isActive),
    [employees]
  );

  const matchesEmpSearch = (e: EmployeeDto, q: string) => {
    if (!q) return true;
    const lower = q.toLowerCase();
    if (e.employeeCode.toLowerCase().includes(lower)) return true;
    if (e.notes.toLowerCase().includes(lower)) return true;
    return Object.values(e.values).some((val) => val.toLowerCase().includes(lower));
  };

  const filteredSingleEmployees = useMemo(() => {
    const q = empSearch.trim();
    return employees.filter((e) => matchesEmpSearch(e, q));
  }, [employees, empSearch]);

  const filteredBatchEmployees = useMemo(() => {
    const q = empSearch.trim();
    return activeEmployees.filter((e) => matchesEmpSearch(e, q));
  }, [activeEmployees, empSearch]);

  const renewedEntityIdsInYear = useMemo(() => {
    if (!activeEntityModule) return new Set<number>();
    const fromContracts = contracts
      .filter((c) => c.contractYear === year && c.entityId != null && c.moduleKey === activeEntityModule.permKey)
      .map((c) => c.entityId as number);
    const fromRenewals = (moduleDataMap[activeEntityModule.permKey]?.renewals ?? [])
      .filter((r) => r.renewalYear === year && r.targetType === 'entity')
      .map((r) => r.targetId);
    return new Set<number>([...fromContracts, ...fromRenewals]);
  }, [contracts, year, activeEntityModule, moduleDataMap]);

  const matchesEntitySearch = (ent: ModuleEntityDto, q: string) => {
    if (!q) return true;
    const lower = q.toLowerCase();
    return (
      ent.name.toLowerCase().includes(lower) ||
      ent.licenseNumber.toLowerCase().includes(lower) ||
      ent.ownerName.toLowerCase().includes(lower) ||
      ent.directorName.toLowerCase().includes(lower) ||
      ent.specialty.toLowerCase().includes(lower) ||
      ent.address.toLowerCase().includes(lower) ||
      ent.phone.toLowerCase().includes(lower) ||
      Object.values(ent.values ?? {}).some((val) => val.toLowerCase().includes(lower))
    );
  };

  const filteredSingleEntities = useMemo(() => {
    const q = empSearch.trim();
    return entityList.filter((e) => matchesEntitySearch(e, q));
  }, [entityList, empSearch]);

  const filteredBatchEntities = useMemo(() => {
    const q = empSearch.trim();
    return activeEntities.filter((e) => matchesEntitySearch(e, q));
  }, [activeEntities, empSearch]);

  const handleGenerateSingle = async (mode: 'save' | 'print' | 'send') => {
    const openPrint = mode === 'print';
    const isEntity = Boolean(activeEntityModule);
    if (
      !selectedTemplateId ||
      (!isGeneralOrder && (isEntity ? !selectedEntityId : !selectedEmployeeId))
    ) {
      setError(`${isEntity ? entityLabel : s.selectEmployee} & ${s.selectTemplate}`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const usedTemplateId = Number(selectedTemplateId);
      const res = await api.generateSingleContract({
        targetMode: isGeneralOrder ? 'general' : isEntity ? 'entity' : 'employee',
        employeeId: isGeneralOrder || isEntity ? null : Number(selectedEmployeeId),
        moduleKey: isEntity ? activeEntityModule!.permKey : '',
        entityId: isEntity ? Number(selectedEntityId) : null,
        orderRecipient: isGeneralOrder ? orderRecipient.trim() : undefined,
        orderSubject: isGeneralOrder ? orderSubject.trim() : undefined,
        orderCc: isGeneralOrder ? orderCc.trim() : undefined,
        templateId: usedTemplateId,
        year,
        contractValues,
        globalOverrides,
      });
      await onContractCreated();
      await refreshSequences(year);
      setLastTemplateId(usedTemplateId);
      setSelectedEmployeeId('');
      setSelectedEntityId('');
      setOrderRecipient('');
      setOrderSubject('');
      setOrderCc('');
      setEmpSearch('');
      onClearPreselectedEmployee?.();
      setSelectedTemplateId('');
      setNotice(`${s.savedOk} — ${res.contract.employeeName}`);
      if (mode === 'send' && onSendToCorrespondence) {
        onSendToCorrespondence(res.contract);
      } else if (openPrint && res.contract.renderedHtmlSnapshot) {
        onOpenPrintModal(res.contract.employeeName, [
          {
            id: res.contract.id,
            title: res.contract.employeeName,
            html: res.contract.renderedHtmlSnapshot,
            hasDocx: res.contract.hasDocx,
          },
        ]);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateBatch = async (openPrint: boolean) => {
    const isEntity = Boolean(activeEntityModule);
    const chosenCount = isEntity ? batchEntityIds.size : batchEmpIds.size;
    if (chosenCount === 0 || !selectedTemplateId) {
      setError(`${isEntity ? entityLabel : s.selectEmployee} & ${s.selectTemplate}`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const usedTemplateId = Number(selectedTemplateId);
      const res = await api.generateBatchContracts({
        employeeIds: isEntity ? [] : Array.from(batchEmpIds),
        moduleKey: isEntity ? activeEntityModule!.permKey : '',
        entityIds: isEntity ? Array.from(batchEntityIds) : [],
        templateId: usedTemplateId,
        year,
        prefix,
        startSequence: Number(startSeq) || 1,
        contractValues,
        globalOverrides,
      });
      await onContractCreated();
      await refreshSequences(year);
      setLastTemplateId(usedTemplateId);
      setBatchEmpIds(new Set());
      setBatchEntityIds(new Set());
      setEmpSearch('');
      setSelectedTemplateId('');
      setNotice(`${s.savedOk} (${res.count})`);
      if (openPrint) {
        onOpenPrintModal(
          `${s.batchMode} (${res.count})`,
          res.contracts
            .filter((c) => c.renderedHtmlSnapshot)
            .map((c) => ({
              id: c.id,
              title: c.employeeName,
              html: c.renderedHtmlSnapshot,
              hasDocx: c.hasDocx,
            })),
          res.batchId
        );
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (templates.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
        {s.noTemplateWarning}
      </div>
    );
  }

  const preselectedEmployee = selectedEmployeeId
    ? employees.find((e) => e.id === Number(selectedEmployeeId)) ?? null
    : null;

  return (
    <div className="space-y-5">
      {/* 2-Step Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setSelectedTemplateId('');
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 transition cursor-pointer ${
              !selectedTemplate
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60'
            }`}
          >
            {selectedTemplate && <Check className="h-3.5 w-3.5" />}
            <span>{s.orderTypeStep}</span>
          </button>
          <ChevronLeft className="h-4 w-4 text-slate-400 rtl:rotate-0 ltr:rotate-180" />
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 ${
              selectedTemplate
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <span>{s.orderDetailsStep}</span>
          </span>
        </div>

        {selectedTemplate && (
          <button
            type="button"
            onClick={() => {
              setSelectedTemplateId('');
              setError('');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {s.changeOrderType}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <span>{notice}</span>
          {!selectedTemplate && lastTemplate && (
            <button
              type="button"
              onClick={() => handleSelectOrderType(lastTemplate)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {s.reuseLastOrderType}: {lastTemplate.name}
            </button>
          )}
        </div>
      )}

      {/* ==================== STEP 1: SELECT ORDER TYPE (TEMPLATE) ==================== */}
      {!selectedTemplate ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {s.selectOrderTypeTitle}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {s.selectOrderTypeSubtitle}
              </p>
            </div>

            {templates.length > 4 && (
              <div className="relative min-w-[220px]">
                <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder={s.search}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 ps-9 pe-8 text-sm text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                />
                {templateSearch && (
                  <button
                    type="button"
                    onClick={() => setTemplateSearch('')}
                    className="absolute top-2 end-2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {preselectedEmployee && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {s.preselectedEmployeeBanner}:{' '}
                  <strong className="font-extrabold">{empName(preselectedEmployee)}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedEmployeeId('');
                  onClearPreselectedEmployee?.();
                }}
                className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/60 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredTemplates.map((tpl) => {
              const tplDocVars = tpl.detectedVars.filter((k) =>
                variables.some(
                  (v) =>
                    v.scope === 'contract' &&
                    v.isActive &&
                    v.varKey.trim() === k.trim() &&
                    (v.moduleKey === '' || v.moduleKey === tpl.moduleKey)
                )
              );
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectOrderType(tpl)}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-start shadow-xs transition hover:border-emerald-500 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-500 cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 transition group-hover:bg-emerald-600 group-hover:text-white dark:bg-emerald-950/60 dark:text-emerald-400 dark:group-hover:bg-emerald-600 dark:group-hover:text-white">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-extrabold text-slate-900 group-hover:text-emerald-700 dark:text-slate-100 dark:group-hover:text-emerald-400">
                            {tpl.name}
                          </h3>
                          <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {tpl.detectedVars.length > 0
                              ? `${tpl.detectedVars.length} ${s.templateFieldsCount}`
                              : s.htmlReadyBadge}
                          </p>
                        </div>
                      </div>

                      {tpl.isDefault && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                          <Star className="h-3 w-3" />
                          {s.isDefaultBadge}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(() => {
                        const modKey = detectTemplateTargetModule(tpl);
                        if (modKey === GENERAL_ORDER_TARGET) {
                          return (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                              <ScrollText className="h-3 w-3" />
                              {lang === 'ckb' ? 'فەرمانی گشتی' : 'General Order'}
                            </span>
                          );
                        }
                        const mod = entityModules.find((m) => m.permKey === modKey);
                        if (mod) {
                          const badgeLabel =
                            entityModules.length > 1
                              ? lang === 'ckb'
                                ? mod.labelCkb
                                : mod.labelEn || mod.labelCkb
                              : lang === 'ckb'
                                ? mod.entityLabelCkb || mod.labelCkb
                                : mod.entityLabelEn || mod.labelEn;
                          return (
                            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                              <Building2 className="h-3 w-3" />
                              {badgeLabel}
                            </span>
                          );
                        }
                        return null;
                      })()}
                      {tpl.htmlBody && (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                          A4
                        </span>
                      )}
                      {tpl.hasDocx && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          Word (.docx)
                        </span>
                      )}
                      {tplDocVars.slice(0, 3).map((k) => (
                        <span
                          key={k}
                          className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {varLabelByKey.get(k.trim()) || k}
                        </span>
                      ))}
                      {tplDocVars.length > 3 && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          +{tplDocVars.length - 3}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-bold text-emerald-700 dark:border-slate-800 dark:text-emerald-400">
                    <span>{s.selectAndContinue}</span>
                    <ChevronLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* ==================== STEP 2: FILL ORDER DETAILS FOR SELECTED TEMPLATE ==================== */
        <>
          {/* Mode Switcher + Selected Order Type + Year */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 dark:border-emerald-800/60 dark:bg-emerald-950/40">
                <FileText className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div className="text-xs">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {s.orderTypeLabel}:{' '}
                  </span>
                  <strong className="font-extrabold text-slate-900 dark:text-slate-100">
                    {selectedTemplate.name}
                  </strong>
                </div>
              </div>

              {!isGeneralOrder && (
                <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setBatchMode(false)}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 cursor-pointer ${
                      !batchMode
                        ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <User className="h-4 w-4" />
                    {s.singleMode}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchMode(true)}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 cursor-pointer ${
                      batchMode
                        ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Layers className="h-4 w-4" />
                    {s.batchMode}
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {s.contractYear}:
              </label>
              <input
                type="number"
                dir="ltr"
                value={year}
                onChange={(e) => {
                  const y = Number(e.target.value) || defaultYear;
                  setYear(y);
                  setPrefix(`${y}-`);
                }}
                className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Smart Target Picker: Switch seamlessly between Lab/Entity, Employee, OR General Official Order */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
                {entityModules.map((mod) => {
                  const isActive = targetModuleKey === mod.permKey;
                  const count = moduleDataMap[mod.permKey]?.entities?.length ?? 0;
                  const lbl =
                    entityModules.length > 1
                      ? lang === 'ckb'
                        ? mod.labelCkb
                        : mod.labelEn || mod.labelCkb
                      : lang === 'ckb'
                        ? mod.entityLabelCkb || mod.labelCkb
                        : mod.entityLabelEn || mod.labelEn || mod.labelCkb;
                  return (
                    <button
                      key={mod.permKey}
                      type="button"
                      onClick={() => {
                        setTargetModuleKey(mod.permKey);
                        setSelectedEntityId('');
                        setBatchEntityIds(new Set());
                        setEmpSearch('');
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 cursor-pointer ${
                        isActive
                          ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{lbl}</span>
                      <span className="rounded-full bg-slate-200/80 px-1.5 py-0.2 text-[10px] text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        {count}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setTargetModuleKey('');
                    setEmpSearch('');
                  }}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 cursor-pointer ${
                    !targetModuleKey
                      ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  <span>{s.scopeEmployee}</span>
                  <span className="rounded-full bg-slate-200/80 px-1.5 py-0.2 text-[10px] text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                    {employees.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetModuleKey(GENERAL_ORDER_TARGET);
                    setBatchMode(false);
                    setEmpSearch('');
                  }}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 cursor-pointer ${
                    isGeneralOrder
                      ? 'bg-white text-amber-700 shadow-xs dark:bg-slate-900 dark:text-amber-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <ScrollText className="h-3.5 w-3.5 shrink-0" />
                  <span>{lang === 'ckb' ? 'فەرمانی گشتی' : 'General Order'}</span>
                </button>
              </div>

              {isGeneralOrder ? (
                /* ---------- GENERAL / DEPARTMENTAL OFFICIAL ORDER FORM ---------- */
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                    {lang === 'ckb'
                      ? 'فەرمان یان نووسراوی فەرمی گشتی بەش (پێویستی بە هەڵبژاردنی کارمەند یان تاقیگە نییە).'
                      : 'General departmental order or official letter (no employee or facility selection required).'}
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>{lang === 'ckb' ? 'ئاڕاستە بۆ / بۆ' : 'Addressed To (To)'}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        «بۆ»
                      </span>
                    </label>
                    <input
                      type="text"
                      value={orderRecipient}
                      onChange={(e) => setOrderRecipient(e.target.value)}
                      placeholder={
                        lang === 'ckb'
                          ? 'بۆ نموونە: گشت بنکە و نەخۆشخانەکان / بەڕێوەبەرایەتی گشتی'
                          : 'e.g., All Health Centers / General Directorate'
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>{lang === 'ckb' ? 'بابەت' : 'Subject'}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        «بابەت»
                      </span>
                    </label>
                    <input
                      type="text"
                      value={orderSubject}
                      onChange={(e) => setOrderSubject(e.target.value)}
                      placeholder={
                        lang === 'ckb'
                          ? 'بۆ نموونە: فەرمانی کارگێڕی / پێکهێنانی لیژنە'
                          : 'e.g., Administrative Order / Committee Formation'
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>{lang === 'ckb' ? 'وێنەیەک بۆ (کۆپی)' : 'Copies To (CC)'}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        «وێنەیەک_بۆ»
                      </span>
                    </label>
                    <textarea
                      rows={3}
                      value={orderCc}
                      onChange={(e) => setOrderCc(e.target.value)}
                      placeholder={
                        lang === 'ckb'
                          ? '• بەڕێوەبەری گشتی\n• بەشی کارگێڕی\n• دۆسیە'
                          : '• Director General\n• Administration\n• Archive File'
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              ) : activeEntityModule ? (
                /* ---------- ENTITY / LAB PICKER (Single & Batch) ---------- */
                !batchMode ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        {lang === 'ckb' ? `هەڵبژاردنی ${entityLabel}` : `Select ${entityLabel}`}
                      </h3>
                      {empSearch.trim() && (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {filteredSingleEntities.length} / {entityList.length}
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder={s.search}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 ps-9 pe-8 text-sm text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                      />
                      {empSearch && (
                        <button
                          type="button"
                          onClick={() => setEmpSearch('')}
                          className="absolute top-2 end-2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <select
                      value={selectedEntityId}
                      onChange={(e) => setSelectedEntityId(Number(e.target.value) || '')}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="">
                        — {lang === 'ckb' ? `هەڵبژاردنی ${entityLabel}` : `Select ${entityLabel}`} —
                      </option>
                      {filteredSingleEntities.map((ent) => (
                        <option key={ent.id} value={ent.id}>
                          {ent.name} {ent.licenseNumber ? `(${ent.licenseNumber})` : ''}
                        </option>
                      ))}
                    </select>

                    {entityList.length === 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                        {lang === 'ckb'
                          ? `هیچ ${entityLabel} تۆمار نەکراوە — سەرەتا لە بەشی ${activeEntityModule.labelCkb} تۆماری بکە.`
                          : `No ${entityLabel} registered yet — register one in ${activeEntityModule.labelEn || activeEntityModule.labelCkb} first.`}
                      </div>
                    )}

                    {empSearch.trim() && filteredSingleEntities.length > 0 && (
                      <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                        {filteredSingleEntities.slice(0, 20).map((ent) => {
                          const isPicked = Number(selectedEntityId) === ent.id;
                          return (
                            <button
                              key={ent.id}
                              type="button"
                              onClick={() => {
                                setSelectedEntityId(ent.id);
                                setEmpSearch('');
                              }}
                              className={`flex w-full items-center justify-between px-3 py-2 text-start text-sm cursor-pointer ${
                                isPicked
                                  ? 'bg-emerald-50 font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span>{ent.name}</span>
                              {ent.licenseNumber && (
                                <span className="text-xs text-slate-400" dir="ltr">
                                  {ent.licenseNumber}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {selectedEntityId && (() => {
                      const ent = entityList.find((e) => e.id === Number(selectedEntityId));
                      if (!ent) return null;
                      const rows: Array<[string, string]> = [
                        [s.labName, ent.name],
                        [s.licenseNumber, ent.licenseNumber],
                        [s.ownerName, ent.ownerName],
                        [s.directorName, ent.directorName],
                        [s.labSpecialty, ent.specialty],
                        [s.labAddress, ent.address],
                        [s.labPhone, ent.phone],
                        [s.expiryDate, ent.expiryDate],
                      ];
                      return (
                        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
                          <p className="font-bold text-slate-700 dark:text-slate-200">
                            {s.previewValues}:
                          </p>
                          {rows.map(([lbl, val]) => (
                            <div key={lbl} className="flex justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400">{lbl}:</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {val || '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        {lang === 'ckb' ? `هەڵبژاردنی ${entityLabel}` : `Select ${entityLabel}`} ({batchEntityIds.size} {s.selectedCount})
                      </h3>
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setBatchEntityIds(
                              new Set(
                                activeEntities
                                  .filter((e) => !renewedEntityIdsInYear.has(e.id))
                                  .map((e) => e.id)
                              )
                            )
                          }
                          className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 cursor-pointer"
                        >
                          {s.selectAllUnrenewed}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBatchEntityIds(new Set(activeEntities.map((e) => e.id)))
                          }
                          className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                        >
                          {s.selectAllActive}
                        </button>
                        <button
                          type="button"
                          onClick={() => setBatchEntityIds(new Set())}
                          className="rounded-lg px-2 py-1 font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 cursor-pointer"
                        >
                          {s.clearSelection}
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder={s.search}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 ps-9 pe-8 text-sm text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                      />
                    </div>

                    <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                      {filteredBatchEntities.map((ent) => {
                        const checked = batchEntityIds.has(ent.id);
                        const isRenewed = renewedEntityIdsInYear.has(ent.id);
                        return (
                          <button
                            key={ent.id}
                            type="button"
                            onClick={() => {
                              setBatchEntityIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(ent.id)) next.delete(ent.id);
                                else next.add(ent.id);
                                return next;
                              });
                            }}
                            className={`flex w-full items-center justify-between px-3.5 py-2.5 text-start text-sm cursor-pointer ${
                              checked
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/40'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              {checked ? (
                                <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Square className="h-4 w-4 text-slate-400" />
                              )}
                              <div>
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {ent.name}
                                </div>
                                {ent.licenseNumber && (
                                  <div className="text-[11px] text-slate-400" dir="ltr">
                                    {ent.licenseNumber}
                                  </div>
                                )}
                              </div>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                isRenewed
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                                  : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                              }`}
                            >
                              {isRenewed ? s.renewed : s.needsRenewal}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )
              ) : !batchMode ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                      {s.selectEmployee}
                    </h3>
                    {empSearch.trim() && (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {filteredSingleEmployees.length} / {employees.length}
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={empSearch}
                      onChange={(e) => setEmpSearch(e.target.value)}
                      placeholder={s.search}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 ps-9 pe-8 text-sm text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                    />
                    {empSearch && (
                      <button
                        type="button"
                        onClick={() => setEmpSearch('')}
                        className="absolute top-2 end-2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(Number(e.target.value) || '')}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">— {s.selectEmployee} —</option>
                    {filteredSingleEmployees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {empName(e)} {e.employeeCode ? `(${e.employeeCode})` : ''}
                      </option>
                    ))}
                  </select>

                  {empSearch.trim() && filteredSingleEmployees.length > 0 && (
                    <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                      {filteredSingleEmployees.slice(0, 20).map((e) => {
                        const isPicked = Number(selectedEmployeeId) === e.id;
                        return (
                          <button
                            key={e.id}
                            type="button"
                            onClick={() => {
                              setSelectedEmployeeId(e.id);
                              setEmpSearch('');
                            }}
                            className={`flex w-full items-center justify-between px-3 py-2 text-start text-sm cursor-pointer ${
                              isPicked
                                ? 'bg-emerald-50 font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span>{empName(e)}</span>
                            {e.employeeCode && (
                              <span className="text-xs text-slate-400" dir="ltr">
                                {e.employeeCode}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedEmployeeId && (
                    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
                      <p className="font-bold text-slate-700 dark:text-slate-200">
                        {s.previewValues}:
                      </p>
                      {(() => {
                        const emp = employees.find((e) => e.id === Number(selectedEmployeeId));
                        if (!emp) return null;
                        return previewEmployeeVars.map((v) => (
                          <div key={v.id} className="flex justify-between gap-2">
                            <span className="text-slate-500 dark:text-slate-400">{v.label}:</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {emp.values[v.id] || '—'}
                            </span>
                          </div>
                        ));
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                      {s.selectEmployee} ({batchEmpIds.size} {s.selectedCount})
                    </h3>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setBatchEmpIds(
                            new Set(
                              activeEmployees
                                .filter((e) => !renewedInYear.has(e.id))
                                .map((e) => e.id)
                            )
                          )
                        }
                        className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60 cursor-pointer"
                      >
                        {s.selectAllUnrenewed}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBatchEmpIds(new Set(activeEmployees.map((e) => e.id)))
                        }
                        className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        {s.selectAllActive}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBatchEmpIds(new Set())}
                        className="rounded-lg px-2 py-1 font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {s.clearSelection}
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={empSearch}
                      onChange={(e) => setEmpSearch(e.target.value)}
                      placeholder={s.search}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 ps-9 pe-8 text-sm text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                    />
                    {empSearch && (
                      <button
                        type="button"
                        onClick={() => setEmpSearch('')}
                        className="absolute top-2 end-2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                    {filteredBatchEmployees.map((emp) => {
                      const checked = batchEmpIds.has(emp.id);
                      const isRenewed = renewedInYear.has(emp.id);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => {
                            setBatchEmpIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(emp.id)) next.delete(emp.id);
                              else next.add(emp.id);
                              return next;
                            });
                          }}
                          className={`flex w-full items-center justify-between px-3.5 py-2.5 text-start text-sm cursor-pointer ${
                            checked
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            {checked ? (
                              <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-400" />
                            )}
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {empName(emp)}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isRenewed
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                            }`}
                          >
                            {isRenewed ? s.renewed : s.needsRenewal}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Order Fields (adapted to selected template) + Actions */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              {batchMode && (
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:grid-cols-2 dark:border-emerald-800/60 dark:bg-emerald-950/30">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {s.numberPrefix}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={prefix}
                      onChange={(e) => setPrefix(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {s.startSequence}
                    </label>
                    <input
                      type="number"
                      dir="ltr"
                      value={startSeq}
                      readOnly={contractVars.some((v) => v.fieldType === 'autoSequence')}
                      disabled={contractVars.some((v) => v.fieldType === 'autoSequence')}
                      onChange={(e) => setStartSeq(e.target.value)}
                      className={`w-full rounded-lg border px-3 py-2 text-sm font-bold ${
                        contractVars.some((v) => v.fieldType === 'autoSequence')
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400'
                          : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                      }`}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {visibleContractVars.map((v) => (
                  <div
                    key={v.id}
                    className={v.fieldType === 'multiline' ? 'sm:col-span-2' : ''}
                  >
                    <DynamicFieldInput
                      variable={v}
                      value={contractValues[v.id] ?? ''}
                      onChange={(val) =>
                        setContractValues((prev) => ({ ...prev, [v.id]: val }))
                      }
                      s={s}
                    />
                  </div>
                ))}
              </div>

              {matchedContractVars.length > 0 && extraContractVars.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllFields((v) => !v)}
                  className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  {showAllFields
                    ? s.hideExtraDeptFields
                    : `${s.showAllDeptFields} (+${extraContractVars.length})`}
                </button>
              )}

              {/* Collapsible Global Overrides */}
              {visibleGlobalVars.length > 0 && (
                <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowGlobalOverrides(!showGlobalOverrides)}
                    className="text-xs font-bold text-slate-600 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
                  >
                    {showGlobalOverrides ? '▾' : '▸'} {s.globalOverrides}
                  </button>
                  {showGlobalOverrides && (
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {visibleGlobalVars.map((v) => (
                        <DynamicFieldInput
                          key={v.id}
                          variable={v}
                          disabled={!isSuperAdmin}
                          value={globalOverrides[v.varKey] ?? ''}
                          onChange={(val) =>
                            isSuperAdmin &&
                            setGlobalOverrides((prev) => ({ ...prev, [v.varKey]: val }))
                          }
                          s={s}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                {!batchMode ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleGenerateSingle('save')}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Save className="h-4 w-4" />
                      {s.generateOnly}
                    </button>
                    {onSendToCorrespondence && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleGenerateSingle('send')}
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="h-4 w-4" />
                        {ls.generateAndSend}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleGenerateSingle('print')}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Printer className="h-4 w-4" />
                      {s.generateAndPrint}
                    </button>
                  </>
                ) : (
                  (() => {
                    const batchCount = activeEntityModule ? batchEntityIds.size : batchEmpIds.size;
                    return (
                      <>
                        <button
                          type="button"
                          disabled={busy || batchCount === 0}
                          onClick={() => handleGenerateBatch(false)}
                          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <Save className="h-4 w-4" />
                          {s.generateOnly} ({batchCount})
                        </button>
                        <button
                          type="button"
                          disabled={busy || batchCount === 0}
                          onClick={() => handleGenerateBatch(true)}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                          {s.runBatchAndPrint} ({batchCount})
                        </button>
                      </>
                    );
                  })()
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
