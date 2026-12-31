import { toKurdishDigits } from './kurdishDigits.js';

const GUILLEMET_RE = /«([^«»\r\n<>]{1,120})»/g;
const BRACE_RE = /\{\{([^{}\r\n<>]{1,120})\}\}/g;
const IF_BLOCK_RE = /\{%\s*if\s+([^{}%\r\n<>]+?)\s*%\}([\s\S]*?)\{%\s*endif\s*%\}/g;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r?\n/g, '<br/>');
}

function isBareSafeKey(key: string): boolean {
  return key.includes(' ') || /\d/.test(key) || key.toLowerCase().startsWith('variable');
}

function stripTagsForScan(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»');
}

export function scanHtmlTemplate(
  htmlParts: string[],
  knownExactKeys: Iterable<string> = []
): string[] {
  const found = new Set<string>();
  const combinedText = htmlParts.map(stripTagsForScan).join('\n');

  for (const m of combinedText.matchAll(GUILLEMET_RE)) {
    const key = (m[1] ?? '').trim();
    if (key) found.add(key);
  }
  for (const m of combinedText.matchAll(BRACE_RE)) {
    const key = (m[1] ?? '').trim();
    if (key) found.add(key);
  }
  for (const m of combinedText.matchAll(IF_BLOCK_RE)) {
    const key = (m[1] ?? '').trim();
    if (key) found.add(key);
  }

  const sortedExact = Array.from(
    new Set(
      Array.from(knownExactKeys)
        .map((k) => k.trim())
        .filter(isBareSafeKey)
    )
  ).sort((a, b) => b.length - a.length);

  for (const key of sortedExact) {
    const re = new RegExp(
      `(?<![A-Za-z0-9_\\u0600-\\u06FF])${escapeRegExp(key)}(?![A-Za-z0-9_\\u0600-\\u06FF])`
    );
    if (re.test(combinedText)) {
      found.add(key);
    }
  }

  return Array.from(found);
}

/**
 * Replaces «key», {{key}}, {% if key %}...{% endif %}, and safe bare keys
 * inside text nodes of an HTML string (never mutating HTML tags/attributes,
 * and never double-replacing already substituted values like numeric dates!).
 */
export function renderHtmlTemplate(options: {
  html: string;
  values: Record<string, string>;
  blankUnmatchedTags?: boolean;
  convertDigitsToKurdish?: boolean;
}): string {
  const {
    html,
    values,
    blankUnmatchedTags = false,
    convertDigitsToKurdish = false,
  } = options;

  if (!html) return '';

  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    const tk = k.trim();
    if (tk) {
      normalized[tk] = convertDigitsToKurdish ? toKurdishDigits(v ?? '') : v ?? '';
    }
  }

  // First handle {% if KEY %}...{% endif %} blocks
  let working = html.replace(IF_BLOCK_RE, (_full, rawKey: string, inner: string) => {
    const key = rawKey.trim();
    const val = (normalized[key] ?? '').trim();
    return val ? inner : '';
  });

  working = working.replace(/&laquo;/g, '«').replace(/&raquo;/g, '»');

  const sortedBareKeys = Object.keys(normalized)
    .filter(isBareSafeKey)
    .sort((a, b) => b.length - a.length);

  // Split into HTML tags vs text segments so attributes (style, src, class) are untouched
  const parts = working.split(/(<[^>]+>)/g);

  return parts
    .map((part) => {
      if (part.startsWith('<') && part.endsWith('>')) return part;
      if (!part) return part;

      // Use unique placeholders during replacement so bare keys (like "1", "2")
      // NEVER replace digits inside an already-substituted date or contract number!
      const placeholders: string[] = [];
      const stash = (val: string) => {
        const idx = placeholders.push(val) - 1;
        return `\uE000${idx}\uE001`;
      };

      const sigSlot = (key: string): string | null => {
        if (key === 'واژۆ' || key.toLowerCase() === 'signature') {
          return '<span class="sig-slot" data-sig="all"></span>';
        }
        if (key === 'واژۆی_نێرەر' || key.toLowerCase() === 'sender_signature') {
          return '<span class="sig-slot" data-sig="send"></span>';
        }
        if (
          key === 'واژۆی_بەڕێوەبەر' ||
          key === 'واژۆی_پەسەند' ||
          key.toLowerCase() === 'director_signature'
        ) {
          return '<span class="sig-slot" data-sig="approve"></span>';
        }
        return null;
      };

      let txt = part.replace(GUILLEMET_RE, (full, rawKey: string) => {
        const key = rawKey.trim();
        if (Object.prototype.hasOwnProperty.call(normalized, key)) {
          return stash(escapeHtml(normalized[key]));
        }
        const slot = sigSlot(key);
        if (slot) return stash(slot);
        return blankUnmatchedTags ? '' : full;
      });

      txt = txt.replace(BRACE_RE, (full, rawKey: string) => {
        const key = rawKey.trim();
        if (Object.prototype.hasOwnProperty.call(normalized, key)) {
          return stash(escapeHtml(normalized[key]));
        }
        const slot = sigSlot(key);
        if (slot) return stash(slot);
        return blankUnmatchedTags ? '' : full;
      });

      for (const key of sortedBareKeys) {
        const isPureDigits = /^\d+$/.test(key);
        const pattern = new RegExp(
          `(?<![A-Za-z0-9_\\u0600-\\u06FF\\uE000-\\uE001])${escapeRegExp(key)}(?![A-Za-z0-9_\\u0600-\\u06FF\\uE000-\\uE001])`,
          'g'
        );
        txt = txt.replace(pattern, (match, offset: number, whole: string) => {
          if (isPureDigits) {
            const before = whole.slice(0, offset);
            const after = whole.slice(offset + match.length);
            if (!before.trim() && /^\s*[-–—.]\s*\S/.test(after)) {
              return match;
            }
          }
          return stash(escapeHtml(normalized[key]));
        });
      }

      return txt.replace(/\uE000(\d+)\uE001/g, (_m, i) => placeholders[Number(i)] ?? '');
    })
    .join('');
}

export function buildPrintableContractHtml(options: {
  headerHtml: string;
  bodyHtml: string;
  footerHtml: string;
  pageCss?: string;
  values: Record<string, string>;
  blankUnmatchedTags?: boolean;
  convertDigitsToKurdish?: boolean;
  documentFont?: string;
}): string {
  const renderPart = (html: string) =>
    renderHtmlTemplate({
      html,
      values: options.values,
      blankUnmatchedTags: options.blankUnmatchedTags,
      convertDigitsToKurdish: options.convertDigitsToKurdish,
    });

  const header = renderPart(options.headerHtml || '');
  const body = renderPart(options.bodyHtml || '');
  const footer = renderPart(options.footerHtml || '');
  const font = options.documentFont || 'Calibri';

  return `
<div class="contract-sheet-wrapper" dir="rtl" style="font-family: '${font}', 'Carlito', 'Noto Sans Arabic', sans-serif;">
  ${options.pageCss ? `<style>${options.pageCss}</style>` : ''}
  <table class="contract-sheet contract-print-table" dir="rtl" style="width: 100%; border-collapse: collapse;">
    <thead><tr><td class="${header ? 'contract-header' : 'contract-header-spacer'}">${header || '&nbsp;'}</td></tr></thead>
    <tbody><tr><td class="contract-body">${body}</td></tr></tbody>
    ${footer ? `<tfoot><tr><td class="contract-footer-spacer">&nbsp;</td></tr></tfoot>` : ''}
  </table>
  ${footer ? `<div class="contract-footer-pinned" dir="rtl">${footer}</div>` : ''}
</div>`.trim();
}
