import { useState } from 'react';
import { Printer, Download, X, FileArchive } from 'lucide-react';
import { getApiDepartmentId } from '../api/client';
import type { AppStrings } from '../i18n/strings';

export interface PrintableItem {
  id?: number;
  title: string;
  html: string;
  hasDocx?: boolean;
}

interface Props {
  title: string;
  items: PrintableItem[];
  batchId?: string;
  documentFont?: string;
  s: AppStrings;
  onClose: () => void;
}

export function BatchPrintModal({
  title,
  items,
  batchId,
  documentFont = 'Calibri',
  s,
  onClose,
}: Props) {
  const [duplexPad, setDuplexPad] = useState(false);

  // Extract the shared footer HTML once at top-level so Chrome's @media print
  // repeats it reliably at the exact bottom of EVERY page (Page 1, 2, 3, 4...).
  const sharedFooterHtml = (() => {
    for (const item of items) {
      const m = item.html.match(
        /<div class="contract-footer-pinned"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*$/i
      );
      if (m?.[1]) return m[1];
    }
    return '';
  })();

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="print-modal-shell fixed inset-0 z-50 flex flex-col bg-slate-900/75 backdrop-blur-xs">
      {/* Toolbar — hidden during actual printing */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 bg-slate-900 px-5 py-3 text-white">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-bold">{title}</h3>
          <span className="rounded-full bg-emerald-600/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
            {items.length} A4
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {items.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={duplexPad}
                onChange={(e) => setDuplexPad(e.target.checked)}
                className="rounded border-slate-500"
              />
              {s.duplexBlankPage}
            </label>
          )}

          {batchId && items.some((i) => i.hasDocx) && (
            <a
              href={`/api/contracts/batch/${encodeURIComponent(batchId)}/zip${getApiDepartmentId() ? `?departmentId=${getApiDepartmentId()}` : ''}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-600"
            >
              <FileArchive className="h-4 w-4" />
              {s.downloadBatchZip}
            </a>
          )}

          {items.length === 1 && items[0].id && items[0].hasDocx && (
            <a
              href={`/api/contracts/${items[0].id}/docx${getApiDepartmentId() ? `?departmentId=${getApiDepartmentId()}` : ''}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-600"
            >
              <Download className="h-4 w-4" />
              {s.downloadDocx}
            </a>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow hover:bg-emerald-500 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            {s.print}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Scrollable Preview Area (becomes full-bleed print area during @media print) */}
      <div className="print-only-root flex-1 overflow-y-auto bg-slate-200 p-6 dark:bg-slate-800">
        {sharedFooterHtml && (
          <div
            className="batch-print-global-footer"
            dir="rtl"
            style={{
              fontFamily: `'${documentFont}', 'Carlito', 'Noto Sans Arabic', sans-serif`,
            }}
            dangerouslySetInnerHTML={{ __html: sharedFooterHtml }}
          />
        )}
        {items.map((item, idx) => (
          <div key={item.id ?? idx} className="print-contract-container">
            <div
              className="a4-preview-page print-contract-item"
              style={{
                fontFamily: `'${documentFont}', 'Carlito', 'Noto Sans Arabic', sans-serif`,
              }}
              dangerouslySetInnerHTML={{ __html: item.html }}
            />
            {duplexPad && idx < items.length - 1 && (
              <div className="duplex-blank-page" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
