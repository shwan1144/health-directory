import { useRef, useState } from 'react';
import { Eraser, PenLine, Trash2, Upload, X } from 'lucide-react';
import { api } from '../api/client';
import type { LetterStrings } from '../i18n/letterStrings';

interface Props {
  ls: LetterStrings;
  current: string;
  onClose: () => void;
  onSaved: (signatureData: string) => void;
}

/** Draw (canvas) or upload an electronic signature image, stored per user. */
export function SignatureModal({ ls, current, onClose, onSaved }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [uploaded, setUploaded] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * c.width) / rect.width,
      y: ((e.clientY - rect.top) * c.height) / rect.height,
    };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0b2a6b';
    canvasRef.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    setUploaded('');
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasInk(true);
  };

  const onUp = () => {
    drawing.current = false;
  };

  const clear = () => {
    const c = canvasRef.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setHasInk(false);
    setUploaded('');
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      // Downscale to keep the stored data URL small
      const img = new Image();
      img.onload = () => {
        const maxW = 600;
        const scale = Math.min(1, maxW / img.width);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
        clear();
        setUploaded(cv.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setError('');
    let data = uploaded;
    if (!data) {
      if (!hasInk || !canvasRef.current) {
        setError(ls.sigEmpty);
        return;
      }
      data = canvasRef.current.toDataURL('image/png');
    }
    setBusy(true);
    try {
      const res = await api.saveMySignature(data);
      onSaved(res.signatureData);
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      setError(ls.errors[code] ?? code);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.deleteMySignature();
      onSaved('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-slate-100">
            <PenLine className="h-5 w-5 text-emerald-600" />
            {ls.sigTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {current && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
            <div>
              <p className="mb-1 text-xs font-bold text-slate-500">{ls.sigCurrent}</p>
              <img src={current} alt="signature" className="h-16 rounded bg-white object-contain p-1" />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={remove}
              className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-400 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {ls.sigRemove}
            </button>
          </div>
        )}

        <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">{ls.sigDrawHint}</p>
        <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-white dark:border-slate-600">
          {uploaded ? (
            <img src={uploaded} alt="uploaded signature" className="mx-auto h-[180px] object-contain p-2" />
          ) : (
            <canvas
              ref={canvasRef}
              width={600}
              height={220}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerLeave={onUp}
              className="h-[180px] w-full touch-none cursor-crosshair"
            />
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={clear}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
          >
            <Eraser className="h-3.5 w-3.5" />
            {ls.sigClear}
          </button>
          <label className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            {ls.sigUpload}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>
        </div>

        {error && <p className="mt-3 text-sm font-semibold text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            {ls.cancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={save}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
          >
            {ls.save}
          </button>
        </div>
      </div>
    </div>
  );
}
