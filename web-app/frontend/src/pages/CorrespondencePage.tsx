import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CornerUpLeft,
  Download,
  FileEdit,
  Forward,
  Inbox,
  Loader2,
  MessageSquare,
  Paperclip,
  PenLine,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api, getApiDepartmentId } from '../api/client';
import type { PrintableItem } from '../components/BatchPrintModal';
import { SignatureModal } from '../components/SignatureModal';
import { getLetterStrings, type LetterStrings } from '../i18n/letterStrings';
import type {
  LetterAction,
  LetterBox,
  LetterCounts,
  LetterDetailDto,
  LetterRouteStatus,
  LetterStatus,
  LetterSummaryDto,
  RoutableDepartmentDto,
} from '../types';

interface Props {
  lang: 'ckb' | 'en';
  appTitle: string;
  activeDepartmentId: number | null;
  isHead: boolean;
  onCountsChanged: (counts: LetterCounts) => void;
  onOpenPrintModal: (title: string, items: PrintableItem[]) => void;
  onOpenTemplateComposer?: () => void;
}

const OVERDUE_DAYS = 3;

// ------------------------------------------------------------------ helpers
function errText(ls: LetterStrings, err: unknown): string {
  const code = err instanceof Error ? err.message : String(err);
  return ls.errors[code] ?? code;
}

function fmtDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtDay(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

function daysSince(iso: string): number {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function letterStatusLabel(ls: LetterStrings, s: LetterStatus) {
  return { draft: ls.stDraft, open: ls.stOpen, completed: ls.stCompleted, rejected: ls.stRejected }[s];
}

function routeStatusLabel(ls: LetterStrings, s: LetterRouteStatus) {
  return {
    pending: ls.rsPending,
    forwarded: ls.rsForwarded,
    completed: ls.rsCompleted,
    returned: ls.rsReturned,
    rejected: ls.rsRejected,
    closed: ls.rsClosed,
  }[s];
}

function actionLabel(ls: LetterStrings, a: LetterAction) {
  return {
    create: ls.acCreate,
    send: ls.acSend,
    forward: ls.acForward,
    approve: ls.acApprove,
    return: ls.acReturn,
    complete: ls.acComplete,
    reject: ls.acReject,
    comment: ls.acComment,
  }[a];
}

const statusChip: Record<LetterStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  open: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  completed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
};

const actionChip: Record<LetterAction, string> = {
  create: 'bg-slate-400',
  send: 'bg-sky-500',
  forward: 'bg-indigo-500',
  approve: 'bg-emerald-600',
  return: 'bg-amber-500',
  complete: 'bg-emerald-500',
  reject: 'bg-red-600',
  comment: 'bg-slate-500',
};

export function buildLetterPrintHtml(
  letter: LetterDetailDto,
  ls: LetterStrings,
  appTitle: string
): string {
  const firstSend = letter.actions.find((a) => a.action === 'send');
  const signed = letter.actions.filter((a) => a.signatureData);
  const minutes = letter.actions.filter((a) => a.note && a.action !== 'create');

  const sigHtml = signed
    .map(
      (a) => `
      <div style="flex:1 1 30%;min-width:150px;text-align:center;padding:6px;">
        <img src="${a.signatureData}" style="height:64px;max-width:100%;object-fit:contain;" />
        <div style="font-weight:700;font-size:13px;">${escapeHtml(a.userName)}</div>
        <div style="font-size:11.5px;color:#334155;">${escapeHtml(a.departmentName)}</div>
        <div style="font-size:11px;color:#64748b;">${escapeHtml(actionLabel(ls, a.action))} — ${fmtDay(a.createdAt)}</div>
      </div>`
    )
    .join('');

  const minutesHtml = minutes
    .map(
      (a) => `
      <li style="margin-bottom:4px;">
        <b>${escapeHtml(a.departmentName)}</b> (${escapeHtml(a.userName)}، ${fmtDay(a.createdAt)}):
        ${escapeHtml(actionLabel(ls, a.action))}${a.targetDepartmentNames ? ` ← ${escapeHtml(a.targetDepartmentNames)}` : ''} —
        ${escapeHtml(a.note)}
      </li>`
    )
    .join('');

  if (letter.renderedHtml) {
    const renderSigCards = (list: typeof signed) =>
      list
        .map(
          (a) => `
          <div style="flex:1 1 30%;min-width:140px;text-align:center;padding:4px;break-inside:avoid;">
            <img src="${a.signatureData}" style="height:58px;max-width:100%;object-fit:contain;display:inline-block;" />
            <div style="font-weight:700;font-size:12.5px;">${escapeHtml(a.userName)}</div>
            <div style="font-size:11px;color:#334155;">${escapeHtml(a.departmentName)}</div>
            <div style="font-size:10.5px;color:#64748b;">${escapeHtml(actionLabel(ls, a.action))} — ${fmtDay(a.createdAt)}</div>
          </div>`
        )
        .join('');

    let html = letter.renderedHtml;
    let placedSigInSlot = false;
    html = html.replace(/<span class="sig-slot" data-sig="(all|send|approve)"><\/span>/g, (_m, kind) => {
      placedSigInSlot = true;
      const subset =
        kind === 'send'
          ? signed.filter((a) => a.action === 'send')
          : kind === 'approve'
            ? signed.filter((a) => a.action === 'approve')
            : signed;
      if (subset.length === 0) return '';
      return `<div dir="rtl" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:8px 0;">${renderSigCards(subset)}</div>`;
    });

    const showSigsAtEnd = !placedSigInSlot && signed.length > 0;
    const extras =
      showSigsAtEnd || minutes.length > 0
        ? `<div dir="rtl" style="margin-top:20px;padding-top:12px;border-top:1.5px solid #cbd5e1;color:#0f172a;break-inside:avoid;page-break-inside:avoid;">
            ${
              showSigsAtEnd
                ? `<div style="font-weight:800;margin-bottom:6px;font-size:13px;">${escapeHtml(ls.signatures)}</div>
                   <div style="display:flex;flex-wrap:wrap;gap:8px;">${sigHtml}</div>`
                : ''
            }
            ${
              minutes.length
                ? `<div style="margin-top:10px;font-size:12.5px;"><div style="font-weight:800;margin-bottom:4px;">${escapeHtml(ls.noteLabel)}</div>
                   <ul style="padding-inline-start:18px;margin:0;">${minutesHtml}</ul></div>`
                : ''
            }
          </div>`
        : '';

    if (extras) {
      if (html.includes('</td></tr></tbody>')) {
        html = html.replace('</td></tr></tbody>', `${extras}</td></tr></tbody>`);
      } else {
        html = `${html}${extras}`;
      }
    }
    return html;
  }

  return `
  <div dir="rtl" style="padding:28px 34px;font-size:15px;line-height:1.9;color:#0f172a;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:16px;">
      <div style="font-size:13px;">
        <div><b>${escapeHtml(ls.refNo)}:</b> ${escapeHtml(letter.refNo || '—')}</div>
        <div><b>${escapeHtml(ls.date)}:</b> ${fmtDay(letter.sentAt || letter.createdAt)}</div>
      </div>
      <div style="text-align:center;">
        <div style="font-size:18px;font-weight:800;">${escapeHtml(appTitle)}</div>
        <div style="font-size:14px;font-weight:700;">${escapeHtml(letter.fromDepartmentName)}</div>
      </div>
      <div style="font-size:13px;text-align:left;">${
        letter.priority === 'urgent'
          ? `<span style="border:1.5px solid #b91c1c;color:#b91c1c;padding:2px 10px;border-radius:6px;font-weight:800;">${escapeHtml(ls.urgent)}</span>`
          : ''
      }</div>
    </div>
    ${
      firstSend?.targetDepartmentNames
        ? `<div style="margin-bottom:6px;"><b>${escapeHtml(ls.to)}/</b> ${escapeHtml(firstSend.targetDepartmentNames)}</div>`
        : ''
    }
    <div style="margin-bottom:14px;"><b>${escapeHtml(ls.subject)}/</b> ${escapeHtml(letter.subject)}</div>
    <div style="white-space:pre-wrap;min-height:220px;">${escapeHtml(letter.body)}</div>
    ${
      signed.length
        ? `<div style="margin-top:24px;"><div style="font-weight:800;border-bottom:1px solid #cbd5e1;margin-bottom:6px;">${escapeHtml(ls.signatures)}</div>
           <div style="display:flex;flex-wrap:wrap;gap:6px;">${sigHtml}</div></div>`
        : ''
    }
    ${
      minutes.length
        ? `<div style="margin-top:18px;font-size:13px;"><div style="font-weight:800;border-bottom:1px solid #cbd5e1;margin-bottom:6px;">${escapeHtml(ls.noteLabel)}</div>
           <ul style="padding-inline-start:18px;margin:0;">${minutesHtml}</ul></div>`
        : ''
    }
    ${
      letter.attachments.length
        ? `<div style="margin-top:14px;font-size:12px;color:#475569;"><b>${escapeHtml(ls.attachments)}:</b> ${letter.attachments
            .map((a) => escapeHtml(a.fileName))
            .join('، ')}</div>`
        : ''
    }
  </div>`;
}

// ------------------------------------------------------------------ department picker
function DeptPicker({
  departments,
  excludeId,
  selected,
  onChange,
  lang,
}: {
  departments: RoutableDepartmentDto[];
  excludeId: number | null;
  selected: number[];
  onChange: (ids: number[]) => void;
  lang: 'ckb' | 'en';
}) {
  return (
    <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2 dark:border-slate-700">
      {departments
        .filter((d) => d.id !== excludeId)
        .map((d) => {
          const checked = selected.includes(d.id);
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
                  onChange(checked ? selected.filter((x) => x !== d.id) : [...selected, d.id])
                }
                className="rounded border-slate-400"
              />
              {lang === 'ckb' ? d.nameCkb : d.nameEn || d.nameCkb}
            </label>
          );
        })}
    </div>
  );
}

// ------------------------------------------------------------------ compose modal
function ComposeModal({
  ls,
  lang,
  departments,
  activeDepartmentId,
  signature,
  draft,
  onClose,
  onDone,
}: {
  ls: LetterStrings;
  lang: 'ckb' | 'en';
  departments: RoutableDepartmentDto[];
  activeDepartmentId: number | null;
  signature: string;
  draft: LetterDetailDto | null;
  onClose: () => void;
  onDone: (letterId: number, sent: boolean) => void;
}) {
  const [subject, setSubject] = useState(draft?.subject ?? '');
  const [body, setBody] = useState(draft?.body ?? '');
  const [priority, setPriority] = useState<'normal' | 'urgent'>(draft?.priority ?? 'normal');
  const [targets, setTargets] = useState<number[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [sign, setSign] = useState(Boolean(signature));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (send: boolean) => {
    setError('');
    if (!subject.trim()) {
      setError(ls.errors.subject_required);
      return;
    }
    if (send && targets.length === 0) {
      setError(ls.selectRecipients);
      return;
    }
    setBusy(true);
    try {
      if (draft) {
        await api.updateLetterDraft(draft.id, { subject, body, priority });
        if (files.length > 0) {
          const fd = new FormData();
          files.forEach((f) => fd.append('files', f));
          await api.uploadLetterAttachments(draft.id, fd);
        }
        if (send) {
          await api.letterAction(draft.id, {
            action: 'send',
            note,
            targetDepartmentIds: targets,
            sign: sign && Boolean(signature),
          });
        }
        onDone(draft.id, send);
      } else {
        const fd = new FormData();
        fd.append('subject', subject);
        fd.append('body', body);
        fd.append('priority', priority);
        fd.append('note', note);
        fd.append('send', send ? '1' : '0');
        fd.append('sign', sign && signature ? '1' : '0');
        fd.append('targetDepartmentIds', JSON.stringify(targets));
        files.forEach((f) => fd.append('files', f));
        const res = await api.createLetter(fd);
        onDone(res.id, send);
      }
    } catch (err) {
      setError(errText(ls, err));
    } finally {
      setBusy(false);
    }
  };

  const input =
    'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="my-6 w-full max-w-3xl rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-extrabold">
            <FileEdit className="h-5 w-5 text-emerald-600" />
            {draft ? `${ls.edit} — ${ls.stDraft}` : ls.newLetter}
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">{ls.subject}</label>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} className={input} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">{ls.priority}</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value === 'urgent' ? 'urgent' : 'normal')} className={input}>
                <option value="normal">{ls.normal}</option>
                <option value="urgent">{ls.urgent}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">{ls.body}</label>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} className={`${input} leading-7`} />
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
            {draft && draft.attachments.length > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                {ls.attachments}: {draft.attachments.map((a) => a.fileName).join('، ')}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">{ls.recipients}</label>
            <DeptPicker
              departments={departments}
              excludeId={activeDepartmentId}
              selected={targets}
              onChange={setTargets}
              lang={lang}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">{ls.noteLabel}</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={ls.notePlaceholder} className={input} />
          </div>

          <SignToggle ls={ls} signature={signature} sign={sign} onChange={setSign} />

          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer">
              {ls.cancel}
            </button>
            <button type="button" disabled={busy} onClick={() => submit(false)} className="rounded-xl bg-slate-200 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-300 disabled:opacity-60 dark:bg-slate-700 dark:text-slate-100 cursor-pointer">
              {ls.saveDraft}
            </button>
            <button type="button" disabled={busy} onClick={() => submit(true)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {ls.send}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SignToggle({
  ls,
  signature,
  sign,
  onChange,
}: {
  ls: LetterStrings;
  signature: string;
  sign: boolean;
  onChange: (v: boolean) => void;
}) {
  if (!signature) {
    return <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{ls.noSignatureYet}</p>;
  }
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
      <input type="checkbox" checked={sign} onChange={(e) => onChange(e.target.checked)} className="rounded border-slate-400" />
      <span className="text-sm font-bold">{ls.signHere}</span>
      <img src={signature} alt="" className="ms-auto h-9 rounded bg-white object-contain px-1" />
    </label>
  );
}

// ------------------------------------------------------------------ detail modal
function LetterDetailModal({
  ls,
  lang,
  letterId,
  departments,
  activeDepartmentId,
  isHead,
  signature,
  appTitle,
  onClose,
  onChanged,
  onEditDraft,
  onPrint,
}: {
  ls: LetterStrings;
  lang: 'ckb' | 'en';
  letterId: number;
  departments: RoutableDepartmentDto[];
  activeDepartmentId: number | null;
  isHead: boolean;
  signature: string;
  appTitle: string;
  onClose: () => void;
  onChanged: () => void;
  onEditDraft: (letter: LetterDetailDto) => void;
  onPrint: (title: string, items: PrintableItem[]) => void;
}) {
  const [letter, setLetter] = useState<LetterDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const [targets, setTargets] = useState<number[]>([]);
  const [sign, setSign] = useState(Boolean(signature));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getLetter(letterId);
      setLetter(res.letter);
      onChanged();
    } catch (err) {
      setError(errText(ls, err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letterId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (action: LetterAction) => {
    if (!letter) return;
    setError('');
    if (action === 'reject' && !window.confirm(ls.confirmReject)) return;
    if ((action === 'forward' || action === 'send') && targets.length === 0) {
      setError(ls.selectRecipients);
      return;
    }
    setBusy(true);
    try {
      const res = await api.letterAction(letter.id, {
        action,
        note,
        targetDepartmentIds: action === 'forward' || action === 'approve' || action === 'send' ? targets : [],
        sign: sign && Boolean(signature) && action !== 'comment',
      });
      setLetter(res.letter);
      setNote('');
      setTargets([]);
      onChanged();
    } catch (err) {
      setError(errText(ls, err));
    } finally {
      setBusy(false);
    }
  };

  const deleteDraft = async () => {
    if (!letter || !window.confirm(ls.confirmDelete)) return;
    await api.deleteLetterDraft(letter.id);
    onChanged();
    onClose();
  };

  const uploadMore = async (files: FileList | null) => {
    if (!letter || !files || files.length === 0) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    try {
      const res = await api.uploadLetterAttachments(letter.id, fd);
      setLetter(res.letter);
    } catch (err) {
      setError(errText(ls, err));
    }
  };

  const deptParam = getApiDepartmentId() ? `departmentId=${getApiDepartmentId()}` : '';

  const pendingHere = letter?.status === 'open' && letter.myRoute?.status === 'pending';
  const isDraft = letter?.status === 'draft' && letter.fromDepartmentId === activeDepartmentId;
  const canComment = letter && letter.status !== 'draft';

  const btn =
    'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold text-white disabled:opacity-60 cursor-pointer';

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="my-6 w-full max-w-5xl rounded-2xl bg-white shadow-xl dark:bg-slate-900">
        {/* header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {letter && (
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusChip[letter.status]}`}>
                  {letterStatusLabel(ls, letter.status)}
                </span>
              )}
              {letter?.priority === 'urgent' && (
                <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">{ls.urgent}</span>
              )}
              <span className="text-xs font-bold text-slate-500" dir="ltr">
                {letter?.refNo || (letter ? `#${letter.id}` : '')}
              </span>
            </div>
            <h3 className="mt-1 truncate text-lg font-extrabold">{letter?.subject ?? '...'}</h3>
          </div>
          <div className="flex items-center gap-2">
            {letter && (
              <button
                type="button"
                onClick={() =>
                  onPrint(letter.subject, [
                    { id: letter.id, title: letter.subject, html: buildLetterPrintHtml(letter, ls, appTitle) },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                {ls.print}
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {loading && !letter ? (
          <div className="flex justify-center p-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        ) : letter ? (
          <div className="grid gap-5 p-5 lg:grid-cols-[1fr_340px]">
            {/* left: letter + actions */}
            <div className="min-w-0 space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-4 dark:bg-slate-800/60">
                <Info label={ls.from} value={letter.fromDepartmentName} />
                <Info label={ls.createdBy} value={letter.createdByName} />
                <Info label={ls.date} value={fmtDate(letter.sentAt || letter.createdAt)} />
                <Info
                  label={ls.currentlyAt}
                  value={letter.currentLocations.map((l) => l.departmentName).join('، ') || '—'}
                />
              </div>

              {letter.renderedHtml ? (
                <div className="space-y-2">
                  <div
                    className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 text-slate-900 shadow-inner"
                    dangerouslySetInnerHTML={{ __html: letter.renderedHtml }}
                  />
                  {letter.body && (
                    <div className="whitespace-pre-wrap rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
                      {letter.body}
                    </div>
                  )}
                </div>
              ) : (
                <div className="whitespace-pre-wrap rounded-xl border border-slate-200 p-4 text-[15px] leading-8 dark:border-slate-700">
                  {letter.body || '—'}
                </div>
              )}

              {/* attachments */}
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sm font-bold">
                    <Paperclip className="h-4 w-4" />
                    {ls.attachments} ({letter.attachments.length})
                  </span>
                  {(letter.status === 'open' || isDraft) && (
                    <label className="cursor-pointer rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700">
                      + {ls.addAttachments}
                      <input type="file" multiple className="hidden" onChange={(e) => uploadMore(e.target.files)} />
                    </label>
                  )}
                </div>
                {letter.attachments.length === 0 ? (
                  <p className="text-xs text-slate-500">{ls.noAttachments}</p>
                ) : (
                  <ul className="space-y-1">
                    {letter.attachments.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                        <a
                          href={`/api/correspondence/attachments/${a.id}/download?inline=1${deptParam ? `&${deptParam}` : ''}`}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          {a.fileName}
                        </a>
                        <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                          {(a.sizeBytes / 1024).toFixed(0)} KB
                          <a href={`/api/correspondence/attachments/${a.id}/download${deptParam ? `?${deptParam}` : ''}`} className="hover:text-emerald-600">
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          {isDraft && (
                            <button
                              type="button"
                              onClick={async () => {
                                await api.deleteLetterAttachment(a.id);
                                await load();
                              }}
                              className="text-red-500 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* action panel */}
              {(pendingHere || isDraft || canComment) && (
                <div className="space-y-3 rounded-xl border-2 border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                  <h4 className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">{ls.actionPanel}</h4>
                  {!pendingHere && !isDraft && (
                    <p className="text-xs font-semibold text-slate-500">{ls.notInYourHands}</p>
                  )}

                  {(pendingHere || isDraft) && (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">{ls.recipients}</label>
                      <DeptPicker
                        departments={departments}
                        excludeId={activeDepartmentId}
                        selected={targets}
                        onChange={setTargets}
                        lang={lang}
                      />
                      {pendingHere && isHead && <p className="mt-1 text-[11px] text-slate-500">{ls.approveHint}</p>}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">{ls.noteLabel}</label>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={2}
                      placeholder={ls.notePlaceholder}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  {(pendingHere || isDraft) && (
                    <SignToggle ls={ls} signature={signature} sign={sign} onChange={setSign} />
                  )}

                  {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

                  <div className="flex flex-wrap gap-2">
                    {isDraft && (
                      <>
                        <button type="button" disabled={busy} onClick={() => act('send')} className={`${btn} bg-emerald-600 hover:bg-emerald-700`}>
                          <Send className="h-4 w-4" /> {ls.send}
                        </button>
                        <button type="button" onClick={() => onEditDraft(letter)} className={`${btn} bg-slate-600 hover:bg-slate-700`}>
                          <FileEdit className="h-4 w-4" /> {ls.edit}
                        </button>
                        <button type="button" onClick={deleteDraft} className={`${btn} bg-red-600 hover:bg-red-700`}>
                          <Trash2 className="h-4 w-4" /> {ls.delete}
                        </button>
                      </>
                    )}
                    {pendingHere && (
                      <>
                        {isHead && (
                          <button type="button" disabled={busy} onClick={() => act('approve')} className={`${btn} bg-emerald-600 hover:bg-emerald-700`}>
                            <ShieldCheck className="h-4 w-4" /> {ls.doApprove}
                          </button>
                        )}
                        <button type="button" disabled={busy} onClick={() => act('forward')} className={`${btn} bg-indigo-600 hover:bg-indigo-700`}>
                          <Forward className="h-4 w-4" /> {ls.doForward}
                        </button>
                        <button type="button" disabled={busy} onClick={() => act('complete')} className={`${btn} bg-teal-600 hover:bg-teal-700`}>
                          <CheckCircle2 className="h-4 w-4" /> {ls.doComplete}
                        </button>
                        <button type="button" disabled={busy} onClick={() => act('return')} className={`${btn} bg-amber-500 hover:bg-amber-600`}>
                          <CornerUpLeft className="h-4 w-4" /> {ls.doReturn}
                        </button>
                        {isHead && (
                          <button type="button" disabled={busy} onClick={() => act('reject')} className={`${btn} bg-red-600 hover:bg-red-700`}>
                            <XCircle className="h-4 w-4" /> {ls.doReject}
                          </button>
                        )}
                      </>
                    )}
                    {canComment && (
                      <button type="button" disabled={busy || !note.trim()} onClick={() => act('comment')} className={`${btn} bg-slate-500 hover:bg-slate-600`}>
                        <MessageSquare className="h-4 w-4" /> {ls.doComment}
                      </button>
                    )}
                  </div>
                  {pendingHere && !isHead && <p className="text-[11px] text-slate-500">{ls.headOnlyHint}</p>}
                </div>
              )}
            </div>

            {/* right: routing + timeline */}
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <h4 className="mb-2 text-sm font-extrabold">{ls.route}</h4>
                {letter.routes.length === 0 ? (
                  <p className="text-xs text-slate-500">—</p>
                ) : (
                  <ul className="space-y-1.5">
                    {letter.routes.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold">
                          {r.fromDepartmentName} ← <b>{r.departmentName}</b>
                          {r.kind === 'return' && <span className="ms-1 text-amber-600">({ls.returnedBadge})</span>}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-bold ${
                            r.status === 'pending'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : r.status === 'rejected' || r.status === 'closed'
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {routeStatusLabel(ls, r.status)}
                          {r.status === 'pending' && ` · ${daysSince(r.receivedAt)} ${ls.days}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <h4 className="mb-3 text-sm font-extrabold">{ls.timeline}</h4>
                <ol className="relative space-y-4 border-s-2 border-slate-200 ps-4 dark:border-slate-700">
                  {letter.actions.map((a) => (
                    <li key={a.id} className="relative">
                      <span className={`absolute -start-[23px] top-1 h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 ${actionChip[a.action]}`} />
                      <div className="text-xs font-bold">
                        {actionLabel(ls, a.action)}
                        {a.targetDepartmentNames && <span className="font-semibold text-slate-500"> ← {a.targetDepartmentNames}</span>}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {a.departmentName} · {a.userName} · {fmtDate(a.createdAt)}
                      </div>
                      {a.note && (
                        <div className="mt-1 rounded-lg bg-slate-50 px-2 py-1 text-xs dark:bg-slate-800">{a.note}</div>
                      )}
                      {a.signatureData && (
                        <img src={a.signatureData} alt="signature" className="mt-1 h-10 rounded bg-white object-contain px-1" />
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-red-600">{error}</p>
        )}
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-bold text-slate-500">{label}</div>
      <div className="truncate font-semibold">{value || '—'}</div>
    </div>
  );
}

// ------------------------------------------------------------------ page
export function CorrespondencePage({
  lang,
  appTitle,
  activeDepartmentId,
  isHead,
  onCountsChanged,
  onOpenPrintModal,
  onOpenTemplateComposer,
}: Props) {
  const ls = getLetterStrings(lang);
  const [box, setBox] = useState<LetterBox>('inbox');
  const [letters, setLetters] = useState<LetterSummaryDto[]>([]);
  const [counts, setCounts] = useState<LetterCounts>({ inbox: 0, unread: 0, sent: 0, drafts: 0 });
  const [departments, setDepartments] = useState<RoutableDepartmentDto[]>([]);
  const [signature, setSignature] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [composeDraft, setComposeDraft] = useState<LetterDetailDto | null | undefined>(undefined);
  const [showSig, setShowSig] = useState(false);

  const refreshCounts = useCallback(async () => {
    try {
      const c = await api.getLetterCounts();
      setCounts(c);
      onCountsChanged(c);
    } catch {
      // ignore
    }
  }, [onCountsChanged]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getLetters(box);
      setLetters(res.letters);
    } finally {
      setLoading(false);
    }
    void refreshCounts();
  }, [box, refreshCounts]);

  useEffect(() => {
    void loadList();
  }, [loadList, activeDepartmentId]);

  useEffect(() => {
    void (async () => {
      const [d, s] = await Promise.all([api.getLetterDepartments(), api.getMySignature()]);
      setDepartments(d.departments);
      setSignature(s.signatureData);
    })();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return letters;
    return letters.filter(
      (l) =>
        l.subject.toLowerCase().includes(q) ||
        l.refNo.toLowerCase().includes(q) ||
        l.fromDepartmentName.toLowerCase().includes(q) ||
        l.currentLocations.some((c) => c.departmentName.toLowerCase().includes(q))
    );
  }, [letters, search]);

  const boxes: Array<{ key: LetterBox; label: string; count?: number; tone: string }> = [
    { key: 'inbox', label: ls.boxInbox, count: counts.inbox, tone: 'bg-amber-500' },
    { key: 'sent', label: ls.boxSent, count: counts.sent, tone: 'bg-indigo-500' },
    { key: 'closed', label: ls.boxClosed, tone: 'bg-emerald-600' },
    { key: 'drafts', label: ls.boxDrafts, count: counts.drafts, tone: 'bg-slate-500' },
    { key: 'all', label: ls.boxAll, tone: 'bg-slate-500' },
  ];

  return (
    <div className="space-y-4">
      {/* summary cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard icon={Inbox} label={ls.boxInbox} value={counts.inbox} sub={counts.unread ? `${counts.unread} ${ls.unread}` : ''} tone="amber" onClick={() => setBox('inbox')} />
        <SummaryCard icon={Send} label={ls.boxSent} value={counts.sent} tone="indigo" onClick={() => setBox('sent')} />
        <SummaryCard icon={FileEdit} label={ls.boxDrafts} value={counts.drafts} tone="slate" onClick={() => setBox('drafts')} />
        <button
          type="button"
          onClick={() => setShowSig(true)}
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-start shadow-xs hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
        >
          <PenLine className="h-6 w-6 text-emerald-600" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">{ls.mySignature}</div>
            {signature ? (
              <img src={signature} alt="" className="mt-1 h-8 rounded bg-white object-contain" />
            ) : (
              <div className="text-xs font-semibold text-amber-600">{ls.noSignatureYet}</div>
            )}
          </div>
        </button>
      </div>

      {/* toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-1.5">
          {boxes.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setBox(b.key)}
              className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-bold cursor-pointer ${
                box === b.key
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {b.label}
              {b.count ? (
                <span className={`rounded-full px-1.5 text-[11px] text-white ${box === b.key ? 'bg-white/25' : b.tone}`}>
                  {b.count}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="flex flex-1 items-center justify-end gap-2">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={ls.search}
              className="w-full rounded-xl border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <button type="button" onClick={() => void loadList()} className="rounded-xl border border-slate-300 p-2 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer" title="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onOpenTemplateComposer && (
            <button
              type="button"
              onClick={onOpenTemplateComposer}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-3.5 py-2 text-sm font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
            >
              <FileEdit className="h-4 w-4" />
              {ls.fromTemplate}
            </button>
          )}
          <button
            type="button"
            onClick={() => setComposeDraft(null)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {ls.newLetter}
          </button>
        </div>
      </div>

      {/* list */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">{loading ? '...' : ls.empty}</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 text-start">{ls.refNo}</th>
                <th className="px-4 py-3 text-start">{ls.subject}</th>
                <th className="px-4 py-3 text-start">{ls.from}</th>
                <th className="px-4 py-3 text-start">{ls.currentlyAt}</th>
                <th className="px-4 py-3 text-start">{ls.date}</th>
                <th className="px-4 py-3 text-start">{ls.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((l) => {
                const unread = l.myRoute?.status === 'pending' && !l.myRoute.isRead;
                const waitingDays = l.myRoute?.status === 'pending' ? daysSince(l.myRoute.receivedAt) : 0;
                const overdue = l.myRoute?.status === 'pending' && waitingDays >= OVERDUE_DAYS;
                return (
                  <tr
                    key={l.id}
                    onClick={() => setOpenId(l.id)}
                    className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                      overdue ? 'bg-red-50/60 dark:bg-red-950/20' : unread ? 'bg-amber-50/60 dark:bg-amber-950/10' : ''
                    }`}
                  >
                    <td className="px-4 py-3 text-xs font-bold text-slate-600 dark:text-slate-300" dir="ltr">
                      {l.refNo || `#${l.id}`}
                    </td>
                    <td className="px-4 py-3">
                      <div className={`flex items-center gap-2 ${unread ? 'font-extrabold' : 'font-semibold'}`}>
                        {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
                        {l.priority === 'urgent' && <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />}
                        <span className="truncate">{l.subject}</span>
                        {l.attachmentCount > 0 && <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                        {l.myRoute?.status === 'pending' && l.myRoute.kind === 'return' && (
                          <span className="rounded-full bg-amber-100 px-2 text-[11px] font-bold text-amber-800">{ls.returnedBadge}</span>
                        )}
                      </div>
                      {l.myRoute?.status === 'pending' && l.myRoute.fromDepartmentName && (
                        <div className="text-[11px] text-slate-500">
                          {ls.from}: {l.myRoute.fromDepartmentName}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{l.fromDepartmentName}</td>
                    <td className="px-4 py-3 text-xs">
                      {l.currentLocations.length === 0
                        ? '—'
                        : l.currentLocations.map((c) => (
                            <div key={c.departmentId} className="whitespace-nowrap">
                              <b>{c.departmentName}</b>{' '}
                              <span className={daysSince(c.since) >= OVERDUE_DAYS ? 'font-bold text-red-600' : 'text-slate-500'}>
                                ({daysSince(c.since) === 0 ? ls.today : `${daysSince(c.since)} ${ls.days}`})
                              </span>
                            </div>
                          ))}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{fmtDate(l.sentAt || l.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusChip[l.status]}`}>
                        {letterStatusLabel(ls, l.status)}
                      </span>
                      {overdue && <div className="mt-1 text-[11px] font-bold text-red-600">{ls.overdue}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {openId != null && (
        <LetterDetailModal
          key={openId}
          ls={ls}
          lang={lang}
          letterId={openId}
          departments={departments}
          activeDepartmentId={activeDepartmentId}
          isHead={isHead}
          signature={signature}
          appTitle={appTitle}
          onClose={() => {
            setOpenId(null);
            void loadList();
          }}
          onChanged={() => void refreshCounts()}
          onEditDraft={(l) => {
            setOpenId(null);
            setComposeDraft(l);
          }}
          onPrint={onOpenPrintModal}
        />
      )}

      {composeDraft !== undefined && (
        <ComposeModal
          ls={ls}
          lang={lang}
          departments={departments}
          activeDepartmentId={activeDepartmentId}
          signature={signature}
          draft={composeDraft}
          onClose={() => setComposeDraft(undefined)}
          onDone={(_id, sent) => {
            setComposeDraft(undefined);
            setBox(sent ? 'sent' : 'drafts');
            void loadList();
          }}
        />
      )}

      {showSig && (
        <SignatureModal
          ls={ls}
          current={signature}
          onClose={() => setShowSig(false)}
          onSaved={(data) => {
            setSignature(data);
            setShowSig(false);
          }}
        />
      )}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
  onClick,
}: {
  icon: typeof Inbox;
  label: string;
  value: number;
  sub?: string;
  tone: 'amber' | 'indigo' | 'slate';
  onClick: () => void;
}) {
  const tones = {
    amber: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
    indigo: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
    slate: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-start shadow-xs hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
    >
      <span className={`rounded-xl p-2.5 ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <div className="text-xs font-bold text-slate-500">{label}</div>
        <div className="text-2xl font-extrabold">{value}</div>
        {sub && <div className="text-[11px] font-bold text-amber-600">{sub}</div>}
      </div>
    </button>
  );
}
