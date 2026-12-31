import { useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api/client';
import type { AppStrings } from '../i18n/strings';
import type {
  PermissionDefDto,
  VariableDefDto,
  VariableFieldType,
  VariableScope,
} from '../types';

interface Props {
  variable: VariableDefDto | null;
  prefillKey?: string;
  modules?: PermissionDefDto[];
  defaultModuleKey?: string;
  defaultScope?: VariableScope;
  lockScope?: VariableScope;
  useGlobalApi?: boolean;
  canEditEmployeeScope?: boolean;
  canEditGlobalScope?: boolean;
  lang?: 'ckb' | 'en';
  s: AppStrings;
  onSaved: (variables: VariableDefDto[]) => void;
  onClose: () => void;
}

export function VariableModal({
  variable,
  prefillKey,
  modules = [],
  defaultModuleKey = '',
  defaultScope,
  lockScope,
  useGlobalApi = false,
  canEditEmployeeScope = true,
  canEditGlobalScope = false,
  lang = 'ckb',
  s,
  onSaved,
  onClose,
}: Props) {
  const [varKey, setVarKey] = useState(variable?.varKey ?? prefillKey ?? '');
  const [label, setLabel] = useState(variable?.label ?? prefillKey ?? '');
  const initialModuleKey = variable?.moduleKey ?? defaultModuleKey;
  const [moduleKey, setModuleKey] = useState(initialModuleKey);
  const [scope, setScope] = useState<VariableScope>(() => {
    if (lockScope) return lockScope;
    if (variable?.scope) return variable.scope;
    if (defaultScope && (defaultScope !== 'global' || canEditGlobalScope) && (defaultScope !== 'employee' || canEditEmployeeScope)) {
      return defaultScope;
    }
    return initialModuleKey ? 'entity' : 'contract';
  });
  const [fieldType, setFieldType] = useState<VariableFieldType>(
    variable?.fieldType ?? 'text'
  );
  const [optionsText, setOptionsText] = useState((variable?.options ?? []).join('\n'));
  const [useToday, setUseToday] = useState(
    variable?.fieldType === 'date' &&
      variable.defaultValue.trim().toUpperCase() === '@TODAY'
  );
  const [defaultValue, setDefaultValue] = useState(
    variable?.defaultValue === '@TODAY' ? '' : variable?.defaultValue ?? ''
  );
  const [isRequired, setIsRequired] = useState(variable?.isRequired ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!varKey.trim() || !label.trim()) {
      setError(s.requiredError);
      return;
    }
    if (!canEditGlobalScope && (scope === 'global' || variable?.scope === 'global')) {
      setError(s.globalVarsAdminOnlyHint);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const options =
        fieldType === 'dropdown'
          ? optionsText
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
          : [];
      const finalDefault =
        fieldType === 'date' && useToday ? '@TODAY' : defaultValue.trim();

      const payload = {
        id: variable?.id,
        moduleKey: scope === 'employee' || scope === 'global' ? '' : moduleKey,
        varKey: varKey.trim(),
        label: label.trim(),
        scope,
        fieldType,
        options,
        defaultValue: finalDefault,
        isRequired,
        sortOrder: variable?.sortOrder ?? 100,
        isActive: variable?.isActive ?? true,
      };
      const res = useGlobalApi
        ? await api.saveGlobalVariable(payload)
        : await api.saveVariable(payload);
      onSaved(res.variables);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {variable ? s.editVariable : s.addVariable}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {s.variableKey} *
            </label>
            <input
              type="text"
              value={varKey}
              onChange={(e) => setVarKey(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {s.variableLabel} *
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.scope}
              </label>
              <select
                value={scope}
                disabled={Boolean(lockScope)}
                onChange={(e) => {
                  const next = e.target.value as VariableScope;
                  setScope(next);
                  if (next === 'employee' || next === 'global') setModuleKey('');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400"
              >
                {canEditEmployeeScope && (
                  <option value="employee">{s.scopeEmployee}</option>
                )}
                {moduleKey !== '' && (
                  <option value="entity">{s.scopeEntity}</option>
                )}
                <option value="contract">{s.scopeContract}</option>
                {canEditGlobalScope && (
                  <option value="global">{s.scopeGlobal}</option>
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.fieldType}
              </label>
              <select
                value={fieldType}
                onChange={(e) => setFieldType(e.target.value as VariableFieldType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="text">{s.typeText}</option>
                <option value="date">{s.typeDate}</option>
                <option value="number">{s.typeNumber}</option>
                <option value="multiline">{s.typeMultiline}</option>
                <option value="dropdown">{s.typeDropdown}</option>
                <option value="autoSequence">{s.typeAutoSequence}</option>
              </select>
            </div>
          </div>

          {scope !== 'employee' && scope !== 'global' && modules.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.moduleSelectLabel}
              </label>
              <select
                value={moduleKey}
                onChange={(e) => {
                  const nextMod = e.target.value;
                  setModuleKey(nextMod);
                  if (!nextMod && scope === 'entity') {
                    setScope('contract');
                  }
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">{s.moduleGeneralOption}</option>
                {modules.map((m) => (
                  <option key={m.permKey} value={m.permKey}>
                    {lang === 'ckb' ? m.labelCkb : m.labelEn || m.labelCkb}
                  </option>
                ))}
              </select>
            </div>
          )}

          {fieldType === 'dropdown' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.dropdownOptions}
              </label>
              <textarea
                rows={4}
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          {fieldType === 'date' && (
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useToday}
                onChange={(e) => setUseToday(e.target.checked)}
              />
              {s.useTodayAsDefault}
            </label>
          )}

          {!(fieldType === 'date' && useToday) && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.defaultValue}
              </label>
              <input
                type="text"
                value={defaultValue}
                onChange={(e) => setDefaultValue(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isRequired}
              onChange={(e) => setIsRequired(e.target.checked)}
            />
            {s.requiredField}
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {s.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {s.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
