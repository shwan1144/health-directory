import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Eye,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Save,
  Underline,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { AppStrings } from '../i18n/strings';
import type { PermissionDefDto, TemplateDto, VariableDefDto } from '../types';

interface Props {
  template: TemplateDto | null;
  variables: VariableDefDto[];
  modules?: PermissionDefDto[];
  hasEntityModules?: boolean;
  lang?: 'ckb' | 'en';
  documentFont: string;
  s: AppStrings;
  onSaved: (templates: TemplateDto[]) => void;
  onClose: () => void;
}

const ORDER_INSERT_TAGS: Array<{ key: string; label: string }> = [
  { key: 'بۆ', label: 'ئاڕاستە بۆ / بۆ' },
  { key: 'بابەت', label: 'بابەتی فەرمان / نووسراو' },
  { key: 'وێنەیەک_بۆ', label: 'وێنەیەک بۆ (کۆپی)' },
  { key: 'ژمارەی_فەرمان', label: 'ژمارەی فەرمان' },
  { key: 'بەرواری_فەرمان', label: 'بەرواری فەرمان' },
  { key: 'ناوی_بەش', label: 'ناوی بەش' },
  { key: 'ساڵ', label: 'ساڵ' },
];

const ENTITY_INSERT_TAGS: Array<{ key: string; label: string }> = [
  { key: 'ناوی_تۆمار', label: 'ناوی تۆمار / شوێن' },
  { key: 'ژمارەی_تۆمار', label: 'کۆد / ژمارەی تۆمار' },
  { key: 'بەرواری_دەرچوون', label: 'بەرواری دەرچوون' },
  { key: 'بەرواری_دەستپێکردن', label: 'بەرواری دەستپێکردن' },
  { key: 'بەرواری_بەسەرچوون', label: 'بەرواری بەسەرچوون' },
  { key: 'ساڵی_نوێکردنەوە', label: 'ساڵی نوێکردنەوە' },
  { key: 'ژمارەی_نوێکردنەوە', label: 'ژمارەی نوێکردنەوە' },
  { key: 'بەرواری_نوێکردنەوە', label: 'بەرواری نوێکردنەوە' },
  { key: 'بڕی_ڕسومات', label: 'بڕی ڕسومات' },
];

export function TemplateEditorModal({
  template,
  variables,
  modules = [],
  hasEntityModules = false,
  lang = 'ckb',
  documentFont,
  s,
  onSaved,
  onClose,
}: Props) {
  const [name, setName] = useState(template?.name ?? '');
  const [moduleKey, setModuleKey] = useState(template?.moduleKey ?? '');
  const [headerHtml, setHeaderHtml] = useState(template?.headerHtml ?? '');
  const [htmlBody, setHtmlBody] = useState(
    template?.htmlBody ||
      `<p dir="rtl" style="text-align: center;"><strong><span style="font-size: 16pt;">نووسراوی فەرمی</span></strong></p>
<p dir="rtl">ژمارە: «Variable 1» &emsp;&emsp; بەروار: «Variable 2»</p>
<p dir="rtl">ناوی سیانی: «ناوی_سیانی»</p>
<p dir="rtl">بەرواری دەستپێکردن: «بەرواری_دەستپێکردن» تا «بەرواری_کۆتایی»</p>`
  );
  const [footerHtml, setFooterHtml] = useState(template?.footerHtml ?? '');
  const [pageCss, setPageCss] = useState(template?.pageCss ?? '');
  const [activeSection, setActiveSection] = useState<'body' | 'header' | 'footer'>('body');
  const [sourceMode, setSourceMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [error, setError] = useState('');

  const editorRef = useRef<HTMLDivElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  const currentHtml =
    activeSection === 'body'
      ? htmlBody
      : activeSection === 'header'
        ? headerHtml
        : footerHtml;

  const setCurrentHtml = (val: string) => {
    if (activeSection === 'body') setHtmlBody(val);
    else if (activeSection === 'header') setHeaderHtml(val);
    else setFooterHtml(val);
  };

  useEffect(() => {
    if (!sourceMode && editorRef.current) {
      editorRef.current.innerHTML = currentHtml;
    }
    // Only re-sync editor innerHTML when switching section or leaving source mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, sourceMode]);

  const syncFromEditor = () => {
    if (editorRef.current) {
      setCurrentHtml(editorRef.current.innerHTML);
    }
  };

  const exec = (cmd: string, value?: string) => {
    if (sourceMode) return;
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    syncFromEditor();
  };

  const insertTag = (varKey: string) => {
    const tagText = `«${varKey}»`;
    if (sourceMode) {
      setCurrentHtml(currentHtml + tagText);
      return;
    }
    editorRef.current?.focus();
    document.execCommand('insertText', false, tagText);
    syncFromEditor();
  };

  const handleImageUpload = async (file: File) => {
    setUploadingImg(true);
    setError('');
    try {
      const res = await api.uploadTemplateAsset(file);
      const imgTag = `<img src="${res.urlPath}" alt="template asset" style="max-width: 100%; height: auto;" />`;
      if (sourceMode) {
        setCurrentHtml(currentHtml + imgTag);
      } else {
        editorRef.current?.focus();
        document.execCommand('insertHTML', false, imgTag);
        syncFromEditor();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setError(s.requiredError);
      return;
    }
    const latestBody =
      !sourceMode && activeSection === 'body' && editorRef.current
        ? editorRef.current.innerHTML
        : htmlBody;
    const latestHeader =
      !sourceMode && activeSection === 'header' && editorRef.current
        ? editorRef.current.innerHTML
        : headerHtml;
    const latestFooter =
      !sourceMode && activeSection === 'footer' && editorRef.current
        ? editorRef.current.innerHTML
        : footerHtml;

    setSaving(true);
    setError('');
    try {
      const res = await api.saveTemplate({
        id: template?.id,
        moduleKey,
        name: name.trim(),
        htmlBody: latestBody,
        headerHtml: latestHeader,
        footerHtml: latestFooter,
        pageCss,
        isDefault: template?.isDefault,
      });
      onSaved(res.templates);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/70 backdrop-blur-xs">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={s.templateName}
            className="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {modules.length > 0 && (
            <select
              value={moduleKey}
              onChange={(e) => setModuleKey(e.target.value)}
              className="max-w-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              title={s.moduleSelectLabel}
            >
              <option value="">{s.moduleGeneralOption}</option>
              {modules.map((m) => (
                <option key={m.permKey} value={m.permKey}>
                  {lang === 'ckb' ? m.labelCkb : m.labelEn || m.labelCkb}
                </option>
              ))}
            </select>
          )}
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
            {(['header', 'body', 'footer'] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  syncFromEditor();
                  setActiveSection(sec);
                }}
                className={`rounded-md px-3 py-1 cursor-pointer ${
                  activeSection === sec
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {sec === 'header'
                  ? s.headerSection
                  : sec === 'body'
                    ? s.bodySection
                    : s.footerSection}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!sourceMode) syncFromEditor();
              setSourceMode(!sourceMode);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            {sourceMode ? <Eye className="h-4 w-4" /> : <Code className="h-4 w-4" />}
            {sourceMode ? s.visualMode : s.htmlSourceMode}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {s.save}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 px-5 py-2 text-xs font-medium text-red-700 border-b border-red-200 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Main Editor Area + Variable Palette Sidebar */}
      <div className="flex flex-1 overflow-hidden bg-slate-100 dark:bg-slate-950">
        {/* Left/Right Editor Column */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Formatting Toolbar */}
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => exec('bold')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Bold"
            >
              <Bold className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => exec('italic')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Italic"
            >
              <Italic className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => exec('underline')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Underline"
            >
              <Underline className="h-4 w-4" />
            </button>

            <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => exec('justifyRight')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Align Right (RTL)"
            >
              <AlignRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => exec('justifyCenter')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Center"
            >
              <AlignCenter className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => exec('justifyLeft')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Align Left"
            >
              <AlignLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => exec('justifyFull')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              title="Justify"
            >
              <AlignJustify className="h-4 w-4" />
            </button>

            <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => exec('insertUnorderedList')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => exec('insertOrderedList')}
              className="rounded p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ListOrdered className="h-4 w-4" />
            </button>

            <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

            <select
              onChange={(e) => {
                if (e.target.value) exec('fontSize', e.target.value);
                e.target.value = '';
              }}
              defaultValue=""
              className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="" disabled>
                Font Size
              </option>
              <option value="2">10pt</option>
              <option value="3">12pt</option>
              <option value="4">14pt</option>
              <option value="5">18pt</option>
              <option value="6">24pt</option>
            </select>

            <input
              ref={imgInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImageUpload(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploadingImg}
              onClick={() => imgInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ImagePlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {s.uploadImage}
            </button>
          </div>

          {/* A4 Canvas or Raw HTML Source */}
          <div className="flex-1 overflow-y-auto p-6">
            {sourceMode ? (
              <div className="mx-auto max-w-4xl space-y-4">
                <textarea
                  dir="ltr"
                  rows={22}
                  value={currentHtml}
                  onChange={(e) => setCurrentHtml(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-950 p-4 font-mono text-xs text-emerald-200 focus:outline-none dark:border-slate-700"
                />
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Optional Custom Page CSS
                  </label>
                  <textarea
                    dir="ltr"
                    rows={4}
                    value={pageCss}
                    onChange={(e) => setPageCss(e.target.value)}
                    placeholder=".contract-sheet { font-size: 13pt; line-height: 1.8; }"
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            ) : (
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={syncFromEditor}
                dir="rtl"
                className="a4-preview-page contract-sheet focus:outline-2 focus:outline-emerald-500"
                style={{
                  fontFamily: `'${documentFont}', 'Carlito', 'Noto Sans Arabic', sans-serif`,
                }}
              />
            )}
          </div>
        </div>

        {/* Variable Insert Palette */}
        <aside className="w-72 shrink-0 overflow-y-auto border-s border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {s.insertVariable}
          </h4>

          <div className="mb-4">
            <div className="mb-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
              فەرمانی گشتی / نووسراو (Order)
            </div>
            <div className="space-y-1.5">
              {ORDER_INSERT_TAGS.map((tag) => (
                <button
                  key={tag.key}
                  type="button"
                  onClick={() => insertTag(tag.key)}
                  className="flex w-full flex-col items-start rounded-lg border border-amber-200 bg-amber-50/50 px-2.5 py-1.5 text-start text-xs hover:border-amber-400 hover:bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30 dark:hover:border-amber-500 cursor-pointer"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {tag.label}
                  </span>
                  <span className="text-[11px] text-amber-700 dark:text-amber-400" dir="auto">
                    «{tag.key}»
                  </span>
                </button>
              ))}
            </div>
          </div>

          {hasEntityModules && (
            <div className="mb-4">
              <div className="mb-1.5 text-xs font-bold text-purple-700 dark:text-purple-400">
                تۆمار و نوێکردنەوە (Universal)
              </div>
              <div className="space-y-1.5">
                {ENTITY_INSERT_TAGS.map((tag) => (
                  <button
                    key={tag.key}
                    type="button"
                    onClick={() => insertTag(tag.key)}
                    className="flex w-full flex-col items-start rounded-lg border border-purple-200 bg-purple-50/50 px-2.5 py-1.5 text-start text-xs hover:border-purple-400 hover:bg-purple-50 dark:border-purple-900/60 dark:bg-purple-950/30 dark:hover:border-purple-500 cursor-pointer"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {tag.label}
                    </span>
                    <span className="text-[11px] text-purple-600 dark:text-purple-400" dir="auto">
                      «{tag.key}»
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(['entity', 'employee', 'contract', 'global'] as const).map((scope) => {
            const list = variables.filter(
              (v) =>
                v.scope === scope &&
                v.isActive &&
                (scope === 'employee' ||
                  moduleKey === '' ||
                  v.moduleKey === '' ||
                  v.moduleKey === moduleKey)
            );
            if (list.length === 0) return null;
            return (
              <div key={scope} className="mb-4">
                <div className="mb-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {scope === 'employee'
                    ? s.scopeEmployee
                    : scope === 'entity'
                      ? s.scopeEntity
                      : scope === 'contract'
                        ? s.scopeContract
                        : s.scopeGlobal}
                </div>
                <div className="space-y-1.5">
                  {list.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => insertTag(v.varKey)}
                      className="flex w-full flex-col items-start rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-start text-xs hover:border-emerald-400 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/50 cursor-pointer"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {v.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400" dir="auto">
                        «{v.varKey}»
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </aside>
      </div>
    </div>
  );
}
