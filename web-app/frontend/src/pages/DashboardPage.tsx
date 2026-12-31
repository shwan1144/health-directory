import {
  FilePlus2,
  FileText,
  Printer,
  Users,
  CheckCircle2,
  Download,
  Layers,
} from 'lucide-react';
import { getApiDepartmentId } from '../api/client';
import type { AppStrings } from '../i18n/strings';
import type { ContractDto, EmployeeDto, TemplateDto } from '../types';

interface Props {
  employees: EmployeeDto[];
  contracts: ContractDto[];
  templates: TemplateDto[];
  defaultYear: number;
  s: AppStrings;
  onNavigate: (tab: 'employees' | 'new-contract' | 'history' | 'settings') => void;
  onPrintContract: (contract: ContractDto) => void;
}

export function DashboardPage({
  employees,
  contracts,
  templates,
  defaultYear,
  s,
  onNavigate,
  onPrintContract,
}: Props) {
  const activeEmps = employees.filter((e) => e.isActive);
  const yearContracts = contracts.filter((c) => c.contractYear === defaultYear);
  const renewedEmpIds = new Set(yearContracts.map((c) => c.employeeId));
  const renewedActiveCount = activeEmps.filter((e) => renewedEmpIds.has(e.id)).length;
  const pct =
    activeEmps.length > 0 ? Math.round((renewedActiveCount / activeEmps.length) * 100) : 0;

  const stats = [
    {
      label: s.totalEmployees,
      value: employees.length,
      icon: Users,
      color: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400',
    },
    {
      label: s.activeEmployees,
      value: activeEmps.length,
      icon: CheckCircle2,
      color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400',
    },
    {
      label: `${s.contractsThisYear} (${defaultYear})`,
      value: yearContracts.length,
      icon: FileText,
      color: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400',
    },
    {
      label: s.templatesCount,
      value: templates.length,
      icon: Layers,
      color: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((st) => {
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
                  {st.value}
                </p>
              </div>
              <div className={`rounded-xl p-3 ${st.color}`}>
                <Icon className="h-6 w-6" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Renewal Progress + Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {s.renewalProgress} ({defaultYear})
            </h3>
            <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
              {renewedActiveCount} / {activeEmps.length} ({pct}%)
            </span>
          </div>
          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {s.renewed}:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {renewedActiveCount}
              </strong>
            </span>
            <span>
              {s.needsRenewal}:{' '}
              <strong className="text-amber-700 dark:text-amber-400">
                {Math.max(0, activeEmps.length - renewedActiveCount)}
              </strong>
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-200">
            {s.quickActions}
          </h3>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigate('new-contract')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <FilePlus2 className="h-4 w-4" />
              {s.navNewContract}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('employees')}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Users className="h-4 w-4" />
              {s.navEmployees}
            </button>
          </div>
        </div>
      </div>

      {/* Recent Contracts */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            {s.recentContracts}
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
          >
            {s.navHistory}
          </button>
        </div>

        {contracts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {s.noContractsYet}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {contracts.slice(0, 8).map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {c.employeeName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {c.contractNumber || `#${c.id}`} • {c.contractYear}
                    {c.contractDate ? ` • ${c.contractDate}` : ''}
                    {c.templateName ? ` • ${c.templateName}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {c.renderedHtmlSnapshot && (
                    <button
                      type="button"
                      onClick={() => onPrintContract(c)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      {s.print}
                    </button>
                  )}
                  {c.hasDocx && (
                    <a
                      href={`/api/contracts/${c.id}/docx${getApiDepartmentId() ? `?departmentId=${getApiDepartmentId()}` : ''}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      .docx
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
