import { useEffect, useState } from 'react';
import { FileCheck2, Loader2, Paperclip, Send, X } from 'lucide-react';
import { api } from '../api/client';
import { getLetterStrings } from '../i18n/letterStrings';
import type { ContractDto, RoutableDepartmentDto } from '../types';

interface Props {
  contract: ContractDto;
  lang: 'ckb' | 'en';
  activeDepartmentId: number | null;
  onClose: () => void;
  onSent: () => void;
}

export function SendContractModal({
  contract,
  lang,
  activeDepartmentId,
  onClose,
  onSent,
}: Props) {
  const ls = getLetterStrings(lang);
  const [departments, setDepartments] = useState<RoutableDepartmentDto[]>([]);
  const [signature, setSignature] = useState('');
  const [subject, setSubject] = useState(
    contract.employeeName
      ? `${contract.templateName ? `${contract.templateName} — ` : ''}${contract.employeeName}`
      : contract.templateName || `#${contract.id}`
  );
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [targets, setTargets] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sign, setSign] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      const [d, s] = await Promise.all([api.getLetterDepartments(), api.getMySignature()]);
      setDepartments(d.departments);
      setSignature(s.signatureData);
      setSign(Boolean(s.signatureData));
    })();
  }, []);

  const submit = async () => {
    setError('');
    if (!subject.trim()) {
      setError(ls.errors.subject_required);
      return;
    }
    if (targets.length === 0) {
      setError(ls.selectRecipients);
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('subject', subject.trim());
      fd.append('body', note.trim());
      fd.append('priority', priority);
      fd.append('contractId', String(contract.id));
      fd.append('renderedHtml', contract.renderedHtmlSnapshot || '');
      fd.append('note', note.trim());
      fd.append('send', '1');
      fd.append('sign', sign && signature ? '1' : '0');
      fd.append('targetDepartmentIds', JSON.stringify(targets));
      files.forEach((f) => fd.append('files', f));
      await api.createLetter(fd);
      onSent();
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      setError(ls.errors[code] ?? code);
    } finally {
      setBusy(false);
    }
  };

  const input =
    'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-extrabold">
            <Send className="h-5 w-5 text-emerald-600" />
            {ls.sendDocTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          <FileCheck2 className="h-4 w-4 shrink-0" />
          <span>
            {ls.templateAttached} ({contract.contractNumber || `#${contract.id}`})
          </span>
        </div>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                {ls.subject}
              </label>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} className={input} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                {ls.priority}
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value === 'urgent' ? 'urgent' : 'normal')}
                className={input}
              >
                <option value="normal">{ls.normal}</option>
                <option value="urgent">{ls.urgent}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              {ls.recipients}
            </label>
            <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2 dark:border-slate-700">
              {departments
                .filter((d) => d.id !== activeDepartmentId)
                .map((d) => {
                  const checked = targets.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-semibold ${
                        checked
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setTargets(checked ? targets.filter((x) => x !== d.id) : [...targets, d.id])
                        }
                        className="rounded border-slate-400"
                      />
                      {lang === 'ckb' ? d.nameCkb : d.nameEn || d.nameCkb}
                    </label>
                  );
                })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              {ls.noteLabel}
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={ls.notePlaceholder}
              className={input}
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">
              <Paperclip className="h-3.5 w-3.5" />
              {ls.addAttachments}
            </label>
            <input
              type="file"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              className="block w-full text-sm text-slate-600 file:me-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-bold dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
            />
          </div>

          {signature ? (
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
              <input
                type="checkbox"
                checked={sign}
                onChange={(e) => setSign(e.target.checked)}
                className="rounded border-slate-400"
              />
              <span className="text-sm font-bold">{ls.signHere}</span>
              <img src={signature} alt="" className="ms-auto h-9 rounded bg-white object-contain px-1" />
            </label>
          ) : (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              {ls.noSignatureYet}
            </p>
          )}

          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
            >
              {ls.cancel}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={submit}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {ls.send}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
