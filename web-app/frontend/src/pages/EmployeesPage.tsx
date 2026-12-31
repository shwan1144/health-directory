import { useMemo, useState } from 'react';
import { FilePlus2, Lock, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { EmployeeModal } from '../components/EmployeeModal';
import type { AppStrings } from '../i18n/strings';
import type { ContractDto, EmployeeDto, VariableDefDto } from '../types';

interface Props {
  employees: EmployeeDto[];
  variables: VariableDefDto[];
  contracts: ContractDto[];
  defaultYear: number;
  canManageEmployees: boolean;
  s: AppStrings;
  onEmployeesChanged: (employees: EmployeeDto[]) => void;
  onCreateContractFor: (employeeId: number) => void;
}

export function EmployeesPage({
  employees,
  variables,
  contracts,
  defaultYear,
  canManageEmployees,
  s,
  onEmployeesChanged,
  onCreateContractFor,
}: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [editing, setEditing] = useState<EmployeeDto | null | undefined>(undefined);

  const employeeVars = useMemo(
    () =>
      variables
        .filter((v) => v.scope === 'employee' && v.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [variables]
  );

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

  const renewedIds = useMemo(
    () =>
      new Set(
        contracts.filter((c) => c.contractYear === defaultYear).map((c) => c.employeeId)
      ),
    [contracts, defaultYear]
  );

  const displayName = (e: EmployeeDto) => {
    for (const id of preferredNameIds) {
      const v = e.values[id]?.trim();
      if (v) return v;
    }
    return e.employeeCode || `#${e.id}`;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter === 'active' && !e.isActive) return false;
      if (statusFilter === 'inactive' && e.isActive) return false;
      if (!q) return true;
      if (e.employeeCode.toLowerCase().includes(q)) return true;
      if (e.notes.toLowerCase().includes(q)) return true;
      return Object.values(e.values).some((val) => val.toLowerCase().includes(q));
    });
  }, [employees, search, statusFilter]);

  const handleDelete = async (emp: EmployeeDto) => {
    if (!window.confirm(`${s.confirmDelete}\n${displayName(emp)}`)) return;
    const res = await api.deleteEmployee(emp.id);
    onEmployeesChanged(res.employees);
  };

  const previewCols = employeeVars.slice(1, 4);

  return (
    <div className="space-y-4">
      {!canManageEmployees && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>{s.sharedEmployeesReadOnly}</span>
        </div>
      )}

      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={s.search}
              className="w-full rounded-xl border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
          </div>

          <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
            {(['all', 'active', 'inactive'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                  statusFilter === f
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {f === 'all' ? s.all : f === 'active' ? s.active : s.inactive}
              </button>
            ))}
          </div>
        </div>

        {canManageEmployees && (
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {s.newEmployee}
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {s.noEmployeesYet}
          </div>
        ) : (
          <table className="w-full text-start text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 text-start">{employeeVars[0]?.label || s.fullName}</th>
                {previewCols.map((c) => (
                  <th key={c.id} className="px-4 py-3 text-start">
                    {c.label}
                  </th>
                ))}
                <th className="px-4 py-3 text-start">{defaultYear}</th>
                <th className="px-4 py-3 text-end"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((emp) => {
                const isRenewed = renewedIds.has(emp.id);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {displayName(emp)}
                      </div>
                      {emp.employeeCode && (
                        <div className="text-xs text-slate-400 dark:text-slate-500" dir="ltr">
                          {emp.employeeCode}
                        </div>
                      )}
                    </td>
                    {previewCols.map((c) => (
                      <td key={c.id} className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {emp.values[c.id] || '—'}
                      </td>
                    ))}
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isRenewed
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                        }`}
                      >
                        {isRenewed ? s.renewed : s.needsRenewal}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onCreateContractFor(emp.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60 cursor-pointer"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          {s.createContract}
                        </button>
                        {canManageEmployees && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditing(emp)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                              title={s.edit}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(emp)}
                              className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                              title={s.delete}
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

      {editing !== undefined && (
        <EmployeeModal
          employee={editing}
          employeeVars={employeeVars}
          s={s}
          onSaved={onEmployeesChanged}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}
