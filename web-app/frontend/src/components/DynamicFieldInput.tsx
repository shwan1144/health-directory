import { Lock } from 'lucide-react';
import type { VariableDefDto } from '../types';
import type { AppStrings } from '../i18n/strings';

interface Props {
  variable: VariableDefDto;
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  s: AppStrings;
}

export function DynamicFieldInput({ variable, value, onChange, disabled = false, s }: Props) {
  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400';

  const setToday = () => {
    const d = new Date();
    const str = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
    onChange(str);
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <label className="text-sm font-semibold text-slate-700 leading-snug dark:text-slate-300">
          {variable.label}
          {variable.isRequired && <span className="text-red-500 ms-1">*</span>}
        </label>
        <span
          className="text-xs text-slate-400 bg-slate-100 rounded px-1.5 py-0.5 max-w-full truncate dark:bg-slate-800 dark:text-slate-400"
          dir="auto"
        >
          «{variable.varKey}»
        </span>
      </div>

      {variable.fieldType === 'multiline' ? (
        <textarea
          rows={3}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={variable.isRequired}
          className={inputClass}
        />
      ) : variable.fieldType === 'dropdown' ? (
        <select
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={variable.isRequired}
          className={inputClass}
        >
          <option value="">—</option>
          {variable.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      ) : variable.fieldType === 'date' ? (
        <div className="flex gap-2">
          <input
            type="text"
            dir="ltr"
            disabled={disabled}
            placeholder="YYYY/MM/DD"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required={variable.isRequired}
            className={inputClass}
          />
          {!disabled && (
            <button
              type="button"
              onClick={setToday}
              className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              {s.todayLabel}
            </button>
          )}
        </div>
      ) : variable.fieldType === 'autoSequence' ? (
        <div className="space-y-1">
          <div className="relative">
            <input
              type="text"
              dir="ltr"
              value={value}
              readOnly
              disabled
              tabIndex={-1}
              className="w-full cursor-not-allowed select-none rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 pe-9 text-sm font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400"
            />
            <Lock className="pointer-events-none absolute top-2.5 end-3 h-4 w-4 text-slate-400" />
          </div>
          <p className="text-xs text-emerald-700 dark:text-emerald-400">{s.autoSequenceHint}</p>
        </div>
      ) : (
        <input
          type={variable.fieldType === 'number' ? 'text' : 'text'}
          inputMode={variable.fieldType === 'number' ? 'numeric' : 'text'}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={variable.isRequired}
          className={inputClass}
        />
      )}
    </div>
  );
}
