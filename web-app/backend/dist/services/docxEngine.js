import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { DOMParser, XMLSerializer, } from '@xmldom/xmldom';
import { toKurdishDigits } from './kurdishDigits.js';
const ARABIC_KURDISH_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const GUILLEMET_RE = /«([^«»\r\n]{1,120})»/g;
const BRACE_RE = /\{\{([^{}\r\n]{1,120})\}\}/g;
const IF_BLOCK_RE = /\{%\s*if\s+([^{}%\r\n]+?)\s*%\}([\s\S]*?)\{%\s*endif\s*%\}/g;
const TARGET_XML_PART_RE = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i;
function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function isBareSafeKey(key) {
    return key.includes(' ') || /\d/.test(key) || key.toLowerCase().startsWith('variable');
}
function containsStandaloneToken(text, token) {
    if (!isBareSafeKey(token))
        return false;
    const pattern = new RegExp(`(?<![A-Za-z0-9_\\u0600-\\u06FF])${escapeRegExp(token)}(?![A-Za-z0-9_\\u0600-\\u06FF])`);
    return pattern.test(text);
}
function getElementsByLocalName(root, localName) {
    const result = [];
    const walk = (node) => {
        for (let i = 0; i < node.childNodes.length; i++) {
            const child = node.childNodes[i];
            if (child.nodeType === 1) {
                const el = child;
                if (el.localName === localName) {
                    result.push(el);
                }
                walk(el);
            }
        }
    };
    walk(root);
    return result;
}
/**
 * Collects <w:t> elements belonging directly to [paragraph] (excluding nested
 * paragraphs inside text boxes so we don't double-replace).
 */
function paragraphTextNodes(paragraph) {
    const result = [];
    const walk = (node) => {
        for (let i = 0; i < node.childNodes.length; i++) {
            const child = node.childNodes[i];
            if (child.nodeType !== 1)
                continue;
            const el = child;
            if (el.localName === 'p')
                continue;
            if (el.localName === 't') {
                result.push(el);
            }
            else {
                walk(el);
            }
        }
    };
    walk(paragraph);
    return result;
}
function getNodeText(el) {
    return el.textContent ?? '';
}
function setNodeText(doc, el, text) {
    while (el.firstChild) {
        el.removeChild(el.firstChild);
    }
    el.appendChild(doc.createTextNode(text));
}
function ensureRunRtl(doc, tNode) {
    const parent = tNode.parentNode;
    if (!parent || parent.nodeType !== 1)
        return;
    const parentEl = parent;
    if (parentEl.localName !== 'r')
        return;
    const nsUri = parentEl.namespaceURI;
    const prefix = parentEl.prefix;
    const tag = (local) => (prefix ? `${prefix}:${local}` : local);
    let rPr = null;
    for (let i = 0; i < parentEl.childNodes.length; i++) {
        const c = parentEl.childNodes[i];
        if (c.nodeType === 1 && c.localName === 'rPr') {
            rPr = c;
            break;
        }
    }
    if (!rPr) {
        rPr = nsUri ? doc.createElementNS(nsUri, tag('rPr')) : doc.createElement(tag('rPr'));
        parentEl.insertBefore(rPr, parentEl.firstChild);
    }
    let rtl = null;
    let langNode = null;
    for (let i = 0; i < rPr.childNodes.length; i++) {
        const c = rPr.childNodes[i];
        if (c.nodeType === 1) {
            const el = c;
            if (el.localName === 'rtl')
                rtl = el;
            if (el.localName === 'lang' && !langNode)
                langNode = el;
        }
    }
    if (rtl) {
        const attrs = Array.from(rtl.attributes);
        for (const a of attrs) {
            if (a.localName === 'val' && (a.value === '0' || a.value.toLowerCase() === 'false')) {
                rtl.removeAttributeNode(a);
            }
        }
        return;
    }
    const rtlEl = nsUri ? doc.createElementNS(nsUri, tag('rtl')) : doc.createElement(tag('rtl'));
    if (langNode) {
        rPr.insertBefore(rtlEl, langNode);
    }
    else {
        rPr.appendChild(rtlEl);
    }
}
function ensureParagraphBidi(doc, paragraph) {
    const nsUri = paragraph.namespaceURI;
    const prefix = paragraph.prefix;
    const tag = (local) => (prefix ? `${prefix}:${local}` : local);
    let pPr = null;
    for (let i = 0; i < paragraph.childNodes.length; i++) {
        const c = paragraph.childNodes[i];
        if (c.nodeType === 1 && c.localName === 'pPr') {
            pPr = c;
            break;
        }
    }
    if (!pPr) {
        pPr = nsUri ? doc.createElementNS(nsUri, tag('pPr')) : doc.createElement(tag('pPr'));
        paragraph.insertBefore(pPr, paragraph.firstChild);
    }
    let bidi = null;
    let pStyleNode = null;
    for (let i = 0; i < pPr.childNodes.length; i++) {
        const c = pPr.childNodes[i];
        if (c.nodeType === 1) {
            const el = c;
            if (el.localName === 'bidi')
                bidi = el;
            if (el.localName === 'pStyle' && !pStyleNode)
                pStyleNode = el;
        }
    }
    if (bidi) {
        const attrs = Array.from(bidi.attributes);
        for (const a of attrs) {
            if (a.localName === 'val' && (a.value === '0' || a.value.toLowerCase() === 'false')) {
                bidi.removeAttributeNode(a);
            }
        }
        return;
    }
    const bidiEl = nsUri ? doc.createElementNS(nsUri, tag('bidi')) : doc.createElement(tag('bidi'));
    if (pStyleNode && pStyleNode.nextSibling) {
        pPr.insertBefore(bidiEl, pStyleNode.nextSibling);
    }
    else if (pStyleNode) {
        pPr.appendChild(bidiEl);
    }
    else {
        pPr.insertBefore(bidiEl, pPr.firstChild);
    }
}
function applySpanReplacements(doc, paragraph, tNodes, finder) {
    const fullText = tNodes.map(getNodeText).join('');
    if (!fullText)
        return false;
    const edits = finder(fullText);
    if (edits.length === 0)
        return false;
    edits.sort((a, b) => b.start - a.start);
    let insertedRtl = false;
    for (const edit of edits) {
        const replacementHasRtl = ARABIC_KURDISH_RE.test(edit.replacement);
        if (replacementHasRtl)
            insertedRtl = true;
        let cursor = 0;
        let inserted = false;
        for (const node of tNodes) {
            const txt = getNodeText(node);
            const nodeStart = cursor;
            const nodeEnd = cursor + txt.length;
            cursor = nodeEnd;
            if (nodeEnd <= edit.start || nodeStart >= edit.end) {
                continue;
            }
            const localStart = Math.max(0, Math.min(txt.length, edit.start - nodeStart));
            const localEnd = Math.max(0, Math.min(txt.length, edit.end - nodeStart));
            const prefix = txt.slice(0, localStart);
            const suffix = txt.slice(localEnd);
            const nextText = inserted
                ? `${prefix}${suffix}`
                : `${prefix}${edit.replacement}${suffix}`;
            if (!inserted && replacementHasRtl) {
                ensureRunRtl(doc, node);
            }
            inserted = true;
            setNodeText(doc, node, nextText);
            if (nextText.startsWith(' ') || nextText.endsWith(' ') || nextText.includes('  ')) {
                node.setAttribute('xml:space', 'preserve');
            }
        }
    }
    if (insertedRtl) {
        ensureParagraphBidi(doc, paragraph);
    }
    return true;
}
function replaceInParagraph(doc, paragraph, values, sortedExactKeys, blankUnmatchedGuillemets) {
    const tNodes = paragraphTextNodes(paragraph);
    if (tNodes.length === 0)
        return false;
    let anyChanged = false;
    // 1. {% if KEY %}...{% endif %}
    if (applySpanReplacements(doc, paragraph, tNodes, (text) => {
        const edits = [];
        for (const m of text.matchAll(IF_BLOCK_RE)) {
            const key = (m[1] ?? '').trim();
            const inner = m[2] ?? '';
            const val = (values[key] ?? '').trim();
            edits.push({
                start: m.index,
                end: m.index + m[0].length,
                replacement: val ? inner : '',
            });
        }
        return edits;
    })) {
        anyChanged = true;
    }
    // 2. « key »
    if (applySpanReplacements(doc, paragraph, tNodes, (text) => {
        const edits = [];
        for (const m of text.matchAll(GUILLEMET_RE)) {
            const key = (m[1] ?? '').trim();
            if (Object.prototype.hasOwnProperty.call(values, key)) {
                edits.push({ start: m.index, end: m.index + m[0].length, replacement: values[key] });
            }
            else if (blankUnmatchedGuillemets) {
                edits.push({ start: m.index, end: m.index + m[0].length, replacement: '' });
            }
        }
        return edits;
    })) {
        anyChanged = true;
    }
    // 3. {{ key }}
    if (applySpanReplacements(doc, paragraph, tNodes, (text) => {
        const edits = [];
        for (const m of text.matchAll(BRACE_RE)) {
            const key = (m[1] ?? '').trim();
            if (Object.prototype.hasOwnProperty.call(values, key)) {
                edits.push({ start: m.index, end: m.index + m[0].length, replacement: values[key] });
            }
            else if (blankUnmatchedGuillemets) {
                edits.push({ start: m.index, end: m.index + m[0].length, replacement: '' });
            }
        }
        return edits;
    })) {
        anyChanged = true;
    }
    // 4. Bare exact keys (e.g., "Variable 1", "3", "19") skipping numbered clauses like "19- دەبێت"
    if (applySpanReplacements(doc, paragraph, tNodes, (text) => {
        const edits = [];
        const occupied = new Array(text.length).fill(false);
        for (const key of sortedExactKeys) {
            if (!isBareSafeKey(key))
                continue;
            const isPureDigits = /^\d+$/.test(key);
            const pattern = new RegExp(`(?<![A-Za-z0-9_\\u0600-\\u06FF])${escapeRegExp(key)}(?![A-Za-z0-9_\\u0600-\\u06FF])`, 'g');
            for (const m of text.matchAll(pattern)) {
                const start = m.index;
                const end = start + m[0].length;
                if (isPureDigits) {
                    const before = text.slice(0, start);
                    const after = text.slice(end);
                    if (!before.trim() && /^\s*[-–—.]\s*\S/.test(after)) {
                        continue;
                    }
                }
                let overlaps = false;
                for (let i = start; i < end; i++) {
                    if (occupied[i]) {
                        overlaps = true;
                        break;
                    }
                }
                if (!overlaps) {
                    edits.push({ start, end, replacement: values[key] });
                    for (let i = start; i < end; i++)
                        occupied[i] = true;
                }
            }
        }
        return edits;
    })) {
        anyChanged = true;
    }
    return anyChanged;
}
export function scanDocxTemplate(docxPath, knownExactKeys = []) {
    const zip = new AdmZip(docxPath);
    const foundVars = new Set();
    const rawTokens = new Set();
    const sortedExactKeys = Array.from(new Set(Array.from(knownExactKeys)
        .map((k) => k.trim())
        .filter(Boolean))).sort((a, b) => b.length - a.length);
    const parser = new DOMParser();
    for (const entry of zip.getEntries()) {
        if (entry.isDirectory || !TARGET_XML_PART_RE.test(entry.entryName))
            continue;
        const content = entry.getData().toString('utf8');
        const doc = parser.parseFromString(content, 'application/xml');
        if (!doc.documentElement)
            continue;
        for (const paragraph of getElementsByLocalName(doc.documentElement, 'p')) {
            const tNodes = paragraphTextNodes(paragraph);
            if (tNodes.length === 0)
                continue;
            const fullText = tNodes.map(getNodeText).join('');
            if (!fullText.trim())
                continue;
            for (const m of fullText.matchAll(GUILLEMET_RE)) {
                const key = (m[1] ?? '').trim();
                if (key) {
                    foundVars.add(key);
                    rawTokens.add(m[0]);
                }
            }
            for (const m of fullText.matchAll(BRACE_RE)) {
                const key = (m[1] ?? '').trim();
                if (key) {
                    foundVars.add(key);
                    rawTokens.add(m[0]);
                }
            }
            for (const m of fullText.matchAll(IF_BLOCK_RE)) {
                const key = (m[1] ?? '').trim();
                if (key) {
                    foundVars.add(key);
                    rawTokens.add(`{% if ${key} %}`);
                }
            }
            for (const key of sortedExactKeys) {
                if (containsStandaloneToken(fullText, key)) {
                    foundVars.add(key);
                    rawTokens.add(key);
                }
            }
        }
    }
    return {
        variables: Array.from(foundVars),
        rawTokens: Array.from(rawTokens),
    };
}
export function generateDocxBuffer(options) {
    const { templatePath, values, blankUnmatchedGuillemets = false, convertDigitsToKurdish = false, } = options;
    const zip = new AdmZip(templatePath);
    const normalizedValues = {};
    for (const [k, v] of Object.entries(values)) {
        const tk = k.trim();
        if (tk) {
            normalizedValues[tk] = convertDigitsToKurdish ? toKurdishDigits(v ?? '') : v ?? '';
        }
    }
    const sortedExactKeys = Object.keys(normalizedValues).sort((a, b) => b.length - a.length);
    const parser = new DOMParser();
    const serializer = new XMLSerializer();
    for (const entry of zip.getEntries()) {
        if (entry.isDirectory || !TARGET_XML_PART_RE.test(entry.entryName))
            continue;
        const xmlText = entry.getData().toString('utf8');
        const doc = parser.parseFromString(xmlText, 'application/xml');
        if (!doc.documentElement)
            continue;
        let modified = false;
        for (const paragraph of getElementsByLocalName(doc.documentElement, 'p')) {
            if (replaceInParagraph(doc, paragraph, normalizedValues, sortedExactKeys, blankUnmatchedGuillemets)) {
                modified = true;
            }
        }
        if (modified) {
            const updated = serializer.serializeToString(doc);
            zip.updateFile(entry.entryName, Buffer.from(updated, 'utf8'));
        }
    }
    return zip.toBuffer();
}
export function generateDocxFile(options) {
    const buf = generateDocxBuffer(options);
    fs.mkdirSync(path.dirname(options.outputPath), { recursive: true });
    fs.writeFileSync(options.outputPath, buf);
}
//# sourceMappingURL=docxEngine.js.map