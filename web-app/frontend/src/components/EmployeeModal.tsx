import { useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api/client';
import type { AppStrings } from '../i18n/strings';
import type { EmployeeDto, VariableDefDto } from '../types';
import { DynamicFieldInput } from './DynamicFieldInput';

interface Props {
  employee: EmployeeDto | null;
  employeeVars: VariableDefDto[];
  s: AppStrings;
  onSaved: (employees: EmployeeDto[]) => void;
  onClose: () => void;
}

export function EmployeeModal({
  employee,
  employeeVars,
  s,
  onSaved,
  onClose,
}: Props) {
  const [employeeCode, setEmployeeCode] = useState(employee?.employeeCode ?? '');
  const [isActive, setIsActive] = useState(employee?.isActive ?? true);
  const [notes, setNotes] = useState(employee?.notes ?? '');
  const [values, setValues] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {};
    for (const v of employeeVars) {
      initial[v.id] = employee?.values[v.id] ?? v.defaultValue ?? '';
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.saveEmployee({
        id: employee?.id,
        employeeCode,
        isActive,
        notes,
        values,
      });
      onSaved(res.employees);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 dark:bg-slate-950/80">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {employee ? s.editEmployee : s.newEmployee}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.employeeCode}
              </label>
              <input
                type="text"
                dir="ltr"
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                {s.active}
              </label>
            </div>
          </div>

          {employeeVars.length === 0 ? (
            <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              {s.noEmployeeVars}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {employeeVars.map((v) => (
                <div
                  key={v.id}
                  className={v.fieldType === 'multiline' ? 'sm:col-span-2' : ''}
                >
                  <DynamicFieldInput
                    variable={v}
                    value={values[v.id] ?? ''}
                    onChange={(val) => setValues((prev) => ({ ...prev, [v.id]: val }))}
                    s={s}
                  />
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {s.notes}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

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
