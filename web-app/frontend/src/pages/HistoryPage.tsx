import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  Printer,
  Search,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { api, getApiDepartmentId } from '../api/client';
import type { PrintableItem } from '../components/BatchPrintModal';
import { getLetterStrings } from '../i18n/letterStrings';
import type { AppStrings } from '../i18n/strings';
import type { ContractDto } from '../types';

interface Props {
  contracts: ContractDto[];
  lang?: 'ckb' | 'en';
  s: AppStrings;
  onRefresh: () => Promise<void>;
  onOpenPrintModal: (title: string, items: PrintableItem[], batchId?: string) => void;
  onSendToCorrespondence?: (contract: ContractDto) => void;
}

export function HistoryPage({
  contracts,
  lang = 'ckb',
  s,
  onRefresh,
  onOpenPrintModal,
  onSendToCorrespondence,
}: Props) {
  const ls = getLetterStrings(lang);
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const years = useMemo(() => {
    const set = new Set(contracts.map((c) => c.contractYear));
    return Array.from(set).sort((a, b) => b - a);
  }, [contracts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      if (yearFilter !== 'all' && String(c.contractYear) !== yearFilter) return false;
      if (!q) return true;
      return (
        c.employeeName.toLowerCase().includes(q) ||
        c.contractNumber.toLowerCase().includes(q) ||
        c.contractDate.toLowerCase().includes(q) ||
        c.templateName.toLowerCase().includes(q)
      );
    });
  }, [contracts, search, yearFilter]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchReprint = () => {
    const chosen = filtered.filter(
      (c) => selectedIds.has(c.id) && c.renderedHtmlSnapshot
    );
    if (chosen.length === 0) return;
    onOpenPrintModal(
      `${s.reprintBatch} (${chosen.length})`,
      chosen.map((c) => ({
        id: c.id,
        title: c.employeeName,
        html: c.renderedHtmlSnapshot,
        hasDocx: c.hasDocx,
      }))
    );
  };

  const handleDelete = async (c: ContractDto) => {
    if (!window.confirm(`${s.confirmDelete}\n${c.employeeName} (${c.contractNumber})`)) {
      return;
    }
    await api.deleteContract(c.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(c.id);
      return next;
    });
    await onRefresh();
  };

  return (
    <div className="space-y-4">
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

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">{s.all}</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>

        {selectedIds.size > 0 && (
          <button
            type="button"
            onClick={handleBatchReprint}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-xs hover:bg-emerald-700 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            {s.reprintBatch} ({selectedIds.size})
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {s.noContractsYet}
          </div>
        ) : (
          <table className="w-full text-start text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="w-10 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => {
                      const printableIds = filtered
                        .filter((c) => c.renderedHtmlSnapshot)
                        .map((c) => c.id);
                      if (selectedIds.size === printableIds.length && printableIds.length > 0) {
                        setSelectedIds(new Set());
                      } else {
                        setSelectedIds(new Set(printableIds));
                      }
                    }}
                    className="text-slate-500 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
                  >
                    {selectedIds.size > 0 ? (
                      <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                </th>
                <th className="px-4 py-3 text-start">{s.fullName}</th>
                <th className="px-4 py-3 text-start">#</th>
                <th className="px-4 py-3 text-start">{s.contractYear}</th>
                <th className="px-4 py-3 text-start">{s.selectTemplate}</th>
                <th className="px-4 py-3 text-end"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((c) => {
                const checked = selectedIds.has(c.id);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      {c.renderedHtmlSnapshot && (
                        <button
                          type="button"
                          onClick={() => toggleSelect(c.id)}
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
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100">
                      {c.employeeName}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300" dir="ltr">
                      {c.contractNumber || `#${c.id}`}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {c.contractYear}
                      {c.contractDate ? ` (${c.contractDate})` : ''}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {c.templateName || '—'}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        {onSendToCorrespondence && c.renderedHtmlSnapshot && (
                          <button
                            type="button"
                            onClick={() => onSendToCorrespondence(c)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" />
                            {ls.sendToDepartment}
                          </button>
                        )}
                        {c.renderedHtmlSnapshot && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenPrintModal(c.employeeName, [
                                {
                                  id: c.id,
                                  title: c.employeeName,
                                  html: c.renderedHtmlSnapshot,
                                  hasDocx: c.hasDocx,
                                },
                              ])
                            }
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
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60 cursor-pointer"
                          title={s.delete}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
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
  );
}
