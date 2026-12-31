import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { DOMParser, } from '@xmldom/xmldom';
import { config } from '../config.js';
const EMU_PER_MM = 36000;
const TWIP_PER_MM = 56.6929;
function escapeHtml(s) {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
function getChildElements(node, localName) {
    const out = [];
    for (let i = 0; i < node.childNodes.length; i++) {
        const c = node.childNodes[i];
        if (c.nodeType === 1) {
            const el = c;
            if (!localName || el.localName === localName) {
                out.push(el);
            }
        }
    }
    return out;
}
function findAllDescendantsNoFallback(node, localName) {
    const out = [];
    const walk = (n) => {
        for (let i = 0; i < n.childNodes.length; i++) {
            const c = n.childNodes[i];
            if (c.nodeType !== 1)
                continue;
            const el = c;
            if (el.localName === 'Fallback')
                continue;
            if (el.localName === localName)
                out.push(el);
            walk(el);
        }
    };
    walk(node);
    return out;
}
function findFirstDescendantNoFallback(node, localName) {
    for (let i = 0; i < node.childNodes.length; i++) {
        const c = node.childNodes[i];
        if (c.nodeType !== 1)
            continue;
        const el = c;
        if (el.localName === 'Fallback')
            continue;
        if (el.localName === localName)
            return el;
        const nested = findFirstDescendantNoFallback(el, localName);
        if (nested)
            return nested;
    }
    return null;
}
function getAttrLocal(el, localName) {
    for (let i = 0; i < el.attributes.length; i++) {
        const a = el.attributes[i];
        if (a.localName === localName)
            return a.value;
    }
    return null;
}
function mimeFromExt(ext) {
    switch (ext.toLowerCase()) {
        case '.jpg':
        case '.jpeg':
            return 'image/jpeg';
        case '.gif':
            return 'image/gif';
        case '.webp':
            return 'image/webp';
        case '.svg':
            return 'image/svg+xml';
        default:
            return 'image/png';
    }
}
/**
 * Extracts high-fidelity RTL A4 HTML from an uploaded Word .docx:
 * - Skips <mc:Fallback> so nothing duplicates
 * - Exact millimeter logo sizing via <wp:extent>
 * - Recurses nested <wpg:grpSp> inside <wpg:wgp> (including headers & footers!)
 * - Clusters grouped shapes by Y-row (preserves 2-row signature layouts!)
 * - Detects dashed vs solid line drawings (<a:prstDash>) and sorts drawings by Y
 *   so dashed divider lines render in their exact vertical position (above Number/Date!)
 * - Extracts Word margins and single line-spacing so A4 pagination matches Word
 */
export function importDocxToHtml(docxPath) {
    const zip = new AdmZip(docxPath);
    const parser = new DOMParser();
    const mediaUrlByTarget = new Map();
    const extractedAssets = [];
    for (const entry of zip.getEntries()) {
        if (entry.isDirectory || !entry.entryName.startsWith('word/media/'))
            continue;
        const ext = path.extname(entry.entryName) || '.png';
        const base = path.basename(entry.entryName, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        const uniqueName = `docx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}_${base}${ext}`;
        const destPath = path.join(config.assetsDir, uniqueName);
        fs.writeFileSync(destPath, entry.getData());
        const urlPath = `/uploads/assets/${uniqueName}`;
        const relTarget = entry.entryName.replace(/^word\//, '');
        mediaUrlByTarget.set(relTarget, urlPath);
        extractedAssets.push({
            fileName: uniqueName,
            urlPath,
            mimeType: mimeFromExt(ext),
        });
    }
    const parseRels = (relsEntryName) => {
        const map = new Map();
        const entry = zip.getEntry(relsEntryName);
        if (!entry)
            return map;
        const doc = parser.parseFromString(entry.getData().toString('utf8'), 'application/xml');
        if (!doc.documentElement)
            return map;
        for (const rel of findAllDescendantsNoFallback(doc.documentElement, 'Relationship')) {
            const id = rel.getAttribute('Id');
            const target = rel.getAttribute('Target');
            if (id && target) {
                map.set(id, target.replace(/^\//, '').replace(/^word\//, ''));
            }
        }
        return map;
    };
    const renderInlineImageFromDrawing = (drawingEl, rels) => {
        const blip = findFirstDescendantNoFallback(drawingEl, 'blip');
        if (!blip)
            return '';
        const embedId = getAttrLocal(blip, 'embed');
        if (!embedId)
            return '';
        const target = rels.get(embedId);
        const url = target ? mediaUrlByTarget.get(target) : undefined;
        if (!url)
            return '';
        const ext = findFirstDescendantNoFallback(drawingEl, 'extent') ||
            findFirstDescendantNoFallback(drawingEl, 'ext');
        const cxMm = ext ? Number(ext.getAttribute('cx') ?? 0) / EMU_PER_MM : 0;
        const cyMm = ext ? Number(ext.getAttribute('cy') ?? 0) / EMU_PER_MM : 0;
        const styles = ['object-fit: contain', 'display: inline-block', 'max-width: 100%'];
        if (cxMm >= 4 && cxMm <= 180) {
            styles.push(`width: ${(cxMm * 0.85).toFixed(1)}mm`);
        }
        if (cyMm >= 4 && cyMm <= 200) {
            styles.push(`height: ${(cyMm * 0.85).toFixed(1)}mm`);
        }
        else {
            styles.push('height: auto');
        }
        return `<img src="${url}" alt="logo" style="${styles.join('; ')};" />`;
    };
    const renderContainerChildren = (container, rels) => {
        const blocks = [];
        for (const child of getChildElements(container)) {
            if (child.localName === 'p') {
                const html = renderParagraph(child, rels);
                if (html)
                    blocks.push(html);
            }
            else if (child.localName === 'tbl') {
                blocks.push(renderTable(child, rels));
            }
        }
        return blocks.join('\n');
    };
    const renderTable = (tblEl, rels) => {
        const rowsHtml = [];
        for (const tr of getChildElements(tblEl, 'tr')) {
            const cellsHtml = [];
            for (const tc of getChildElements(tr, 'tc')) {
                const cellInner = renderContainerChildren(tc, rels);
                cellsHtml.push(`<td style="border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top;">${cellInner}</td>`);
            }
            rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
        }
        return `<table dir="rtl" style="width: 100%; border-collapse: collapse; margin: 6px 0;">${rowsHtml.join('')}</table>`;
    };
    const extractShapeBox = (wsp, rels, offsetX = 0, offsetY = 0) => {
        const xfrm = findFirstDescendantNoFallback(wsp, 'xfrm');
        const off = xfrm ? findFirstDescendantNoFallback(xfrm, 'off') : null;
        const ext = xfrm ? findFirstDescendantNoFallback(xfrm, 'ext') : null;
        const x = offsetX + (off ? Number(off.getAttribute('x') ?? 0) : 0);
        const y = offsetY + (off ? Number(off.getAttribute('y') ?? 0) : 0);
        const cx = ext ? Number(ext.getAttribute('cx') ?? 0) : 0;
        const cy = ext ? Number(ext.getAttribute('cy') ?? 0) : 0;
        const txbx = findFirstDescendantNoFallback(wsp, 'txbxContent');
        if (txbx) {
            const inner = renderContainerChildren(txbx, rels).trim();
            if (inner) {
                return { x, y, cx, cy, html: inner };
            }
        }
        const imgHtml = renderInlineImageFromDrawing(wsp, rels);
        if (imgHtml) {
            return { x, y, cx, cy, html: imgHtml };
        }
        return null;
    };
    const collectGroupShapes = (grpEl, rels, offsetX = 0, offsetY = 0) => {
        const items = [];
        for (const child of getChildElements(grpEl)) {
            if (child.localName === 'wsp') {
                const box = extractShapeBox(child, rels, offsetX, offsetY);
                if (box)
                    items.push(box);
            }
            else if (child.localName === 'pic') {
                const xfrm = findFirstDescendantNoFallback(child, 'xfrm');
                const off = xfrm ? findFirstDescendantNoFallback(xfrm, 'off') : null;
                const ext = xfrm ? findFirstDescendantNoFallback(xfrm, 'ext') : null;
                const x = offsetX + (off ? Number(off.getAttribute('x') ?? 0) : 0);
                const y = offsetY + (off ? Number(off.getAttribute('y') ?? 0) : 0);
                const cx = ext ? Number(ext.getAttribute('cx') ?? 0) : 0;
                const cy = ext ? Number(ext.getAttribute('cy') ?? 0) : 0;
                const img = renderInlineImageFromDrawing(child, rels);
                if (img)
                    items.push({ x, y, cx, cy, html: img });
            }
            else if (child.localName === 'grpSp') {
                const grpSpPr = getChildElements(child, 'grpSpPr')[0];
                const xfrm = grpSpPr ? findFirstDescendantNoFallback(grpSpPr, 'xfrm') : null;
                const off = xfrm ? findFirstDescendantNoFallback(xfrm, 'off') : null;
                const gx = offsetX + (off ? Number(off.getAttribute('x') ?? 0) : 0);
                const gy = offsetY + (off ? Number(off.getAttribute('y') ?? 0) : 0);
                items.push(...collectGroupShapes(child, rels, gx, gy));
            }
        }
        return items;
    };
    const renderDrawing = (drawingEl, rels) => {
        const ext = findFirstDescendantNoFallback(drawingEl, 'extent');
        const cxMm = ext ? Number(ext.getAttribute('cx') ?? 0) / EMU_PER_MM : 0;
        const cyMm = ext ? Number(ext.getAttribute('cy') ?? 0) / EMU_PER_MM : 0;
        const posH = findFirstDescendantNoFallback(drawingEl, 'positionH');
        const posOffsetH = posH ? findFirstDescendantNoFallback(posH, 'posOffset') : null;
        const posX = posOffsetH ? Number(posOffsetH.textContent ?? 0) : 0;
        const posV = findFirstDescendantNoFallback(drawingEl, 'positionV');
        const posOffsetV = posV ? findFirstDescendantNoFallback(posV, 'posOffset') : null;
        const posY = posOffsetV ? Number(posOffsetV.textContent ?? 0) : 0;
        // 1. Horizontal divider line (e.g., 191mm x 0mm — dashed or solid!)
        if (cxMm > 40 &&
            cyMm < 2.5 &&
            !findFirstDescendantNoFallback(drawingEl, 'txbxContent') &&
            !findFirstDescendantNoFallback(drawingEl, 'blip')) {
            const dashEl = findFirstDescendantNoFallback(drawingEl, 'prstDash');
            const dashVal = dashEl?.getAttribute('val') || 'solid';
            const borderStyle = dashVal.toLowerCase().includes('dash')
                ? 'dashed'
                : dashVal.toLowerCase().includes('dot')
                    ? 'dotted'
                    : 'solid';
            return {
                html: `<hr style="border: 0; border-top: 2px ${borderStyle} #111827; margin: 4px 0 6px 0;" />`,
                isBlock: true,
                posX,
                posY,
            };
        }
        // 2. Grouped shapes (<wpg:wgp>) with Y-row clustering!
        const wgp = findFirstDescendantNoFallback(drawingEl, 'wgp');
        if (wgp) {
            const items = collectGroupShapes(wgp, rels);
            if (items.length > 0) {
                // Check if this is a compact 2-part label + value pair (like "ژمارە :" + "1")
                const isSmallPair = items.length === 2 &&
                    cxMm < 130 &&
                    !items.some((i) => i.html.includes('<img')) &&
                    Math.abs(items[0].y - items[1].y) < 12 * EMU_PER_MM;
                if (isSmallPair) {
                    items.sort((a, b) => b.x - a.x);
                    const combined = items
                        .map((it) => it.html.replace(/<\/?p[^>]*>/g, '').trim())
                        .filter(Boolean)
                        .join('&emsp;');
                    return {
                        html: `<div style="display: inline-flex; align-items: baseline; gap: 8px;">${combined}</div>`,
                        isBlock: false,
                        posX,
                        posY,
                    };
                }
                // Cluster shapes into vertical rows by Y coordinate (tolerance 4mm so 6.6mm footer rows stay separate!)
                items.sort((a, b) => a.y - b.y || b.x - a.x);
                const rows = [];
                for (const item of items) {
                    const lastRow = rows[rows.length - 1];
                    if (lastRow && Math.abs(item.y - lastRow[0].y) <= 4 * EMU_PER_MM) {
                        lastRow.push(item);
                    }
                    else {
                        rows.push([item]);
                    }
                }
                const rowsHtml = rows
                    .map((row, rowIdx) => {
                    // Sort each row right-to-left (highest X first -> right side in dir="rtl")
                    row.sort((a, b) => b.x - a.x);
                    const justify = row.length === 1
                        ? 'center'
                        : row.length === 2
                            ? 'space-around'
                            : 'space-between';
                    const prevRowY = rowIdx > 0 ? rows[rowIdx - 1][0].y : 0;
                    const yGapMm = rowIdx > 0 ? (row[0].y - prevRowY) / EMU_PER_MM : 0;
                    const topGap = rowIdx === 0
                        ? ''
                        : yGapMm >= 20
                            ? 'margin-top: 38px;'
                            : 'margin-top: 2px;';
                    const cols = row
                        .map((it) => {
                        // Strip trailing empty <br/>-only paragraphs inside shape boxes
                        const cleaned = it.html.replace(/<p[^>]*>(?:\s|<span[^>]*>|<\/span>|<br\s*\/?>|&nbsp;)*<\/p>/gi, '');
                        return `<div style="flex: 0 1 auto; text-align: center;">${cleaned || it.html}</div>`;
                    })
                        .join('');
                    return `<div dir="rtl" style="display: flex; align-items: center; justify-content: ${justify}; gap: 10px; width: 100%; ${topGap}">${cols}</div>`;
                })
                    .join('\n');
                const isSignatureGroup = rows.length >= 2 && (rows[1][0].y - rows[0][0].y) / EMU_PER_MM >= 20;
                const groupMargin = isSignatureGroup ? 'margin: 52px 0 8px 0;' : 'margin: 3px 0;';
                return {
                    html: `<div class="docx-group-block" style="width: 100%; ${groupMargin} break-inside: avoid;">${rowsHtml}</div>`,
                    isBlock: true,
                    posX,
                    posY,
                };
            }
        }
        // 3. Single textbox inside drawing
        const txbx = findFirstDescendantNoFallback(drawingEl, 'txbxContent');
        if (txbx) {
            const inner = renderContainerChildren(txbx, rels).trim();
            if (inner) {
                return { html: `<div>${inner}</div>`, isBlock: true, posX, posY };
            }
        }
        // 4. Plain image inside drawing
        const imgHtml = renderInlineImageFromDrawing(drawingEl, rels);
        if (imgHtml) {
            return { html: imgHtml, isBlock: false, posX, posY };
        }
        return { html: '', isBlock: false, posX, posY };
    };
    const renderRunContent = (runEl, rels, collectedBlocks) => {
        const rPr = getChildElements(runEl, 'rPr')[0];
        let bold = false;
        let italic = false;
        let underline = false;
        let fontSizePt = null;
        let colorHex = null;
        if (rPr) {
            const b = getChildElements(rPr, 'b')[0] || getChildElements(rPr, 'bCs')[0];
            if (b && getAttrLocal(b, 'val') !== '0' && getAttrLocal(b, 'val') !== 'false') {
                bold = true;
            }
            const iEl = getChildElements(rPr, 'i')[0] || getChildElements(rPr, 'iCs')[0];
            if (iEl && getAttrLocal(iEl, 'val') !== '0' && getAttrLocal(iEl, 'val') !== 'false') {
                italic = true;
            }
            const uEl = getChildElements(rPr, 'u')[0];
            if (uEl && getAttrLocal(uEl, 'val') !== 'none') {
                underline = true;
            }
            const sz = getChildElements(rPr, 'szCs')[0] || getChildElements(rPr, 'sz')[0];
            if (sz) {
                const halfPt = Number(getAttrLocal(sz, 'val'));
                if (!Number.isNaN(halfPt) && halfPt > 0)
                    fontSizePt = halfPt / 2;
            }
            const col = getChildElements(rPr, 'color')[0];
            if (col) {
                const cVal = getAttrLocal(col, 'val');
                if (cVal && /^[0-9A-Fa-f]{6}$/.test(cVal) && cVal.toUpperCase() !== '000000') {
                    colorHex = `#${cVal}`;
                }
            }
        }
        let runText = '';
        const walkRunChild = (el) => {
            if (el.localName === 'Fallback')
                return;
            if (el.localName === 'AlternateContent') {
                const choice = getChildElements(el, 'Choice')[0];
                if (choice) {
                    for (const cc of getChildElements(choice))
                        walkRunChild(cc);
                }
                return;
            }
            if (el.localName === 'drawing') {
                const rendered = renderDrawing(el, rels);
                if (rendered.html) {
                    if (rendered.isBlock || rendered.html.includes('inline-flex')) {
                        collectedBlocks.push(rendered);
                    }
                    else {
                        runText += rendered.html;
                    }
                }
                return;
            }
            if (el.localName === 't') {
                runText += escapeHtml(el.textContent ?? '');
            }
            else if (el.localName === 'tab') {
                runText += '&emsp;';
            }
            else if (el.localName === 'br') {
                runText += '<br/>';
            }
        };
        for (const rChild of getChildElements(runEl)) {
            walkRunChild(rChild);
        }
        if (!runText)
            return '';
        if (runText.trim().startsWith('<img'))
            return runText;
        const styles = [];
        // Scale Word pt slightly (~0.88x) so browser Calibri matches Word's exact line-breaks on A4
        if (fontSizePt && fontSizePt > 0) {
            const browserPt = Math.max(7.5, Math.round(fontSizePt * 0.86 * 2) / 2);
            styles.push(`font-size: ${browserPt}pt`);
        }
        if (colorHex)
            styles.push(`color: ${colorHex}`);
        if (underline)
            styles.push('text-decoration: underline');
        let html = runText;
        if (italic)
            html = `<em>${html}</em>`;
        if (bold)
            html = `<strong>${html}</strong>`;
        if (styles.length > 0) {
            html = `<span style="${styles.join('; ')}">${html}</span>`;
        }
        return html;
    };
    const renderParagraph = (pEl, rels) => {
        const pPr = getChildElements(pEl, 'pPr')[0];
        let align = '';
        if (pPr) {
            const jc = getChildElements(pPr, 'jc')[0];
            const val = jc ? getAttrLocal(jc, 'val') : null;
            if (val === 'center')
                align = 'center';
            else if (val === 'left')
                align = 'left';
            else if (val === 'right')
                align = 'right';
            else if (val === 'both' || val === 'distribute')
                align = 'justify';
        }
        const inlineParts = [];
        const drawingBlocks = [];
        for (const child of getChildElements(pEl)) {
            if (child.localName === 'r') {
                const piece = renderRunContent(child, rels, drawingBlocks);
                if (piece)
                    inlineParts.push(piece);
            }
            else if (child.localName === 'hyperlink') {
                for (const r of getChildElements(child, 'r')) {
                    const piece = renderRunContent(r, rels, drawingBlocks);
                    if (piece)
                        inlineParts.push(piece);
                }
            }
        }
        const outParts = [];
        // Sort drawing blocks by vertical position posY ascending so a dashed line at 7mm
        // renders ABOVE the Number/Date boxes at 9mm!
        const inlineBoxes = drawingBlocks.filter((b) => !b.isBlock);
        const fullBlocks = drawingBlocks.filter((b) => b.isBlock);
        const inlineMinY = inlineBoxes.length > 0 ? Math.min(...inlineBoxes.map((b) => b.posY)) : Infinity;
        const blocksAboveInline = fullBlocks
            .filter((b) => b.posY <= inlineMinY)
            .sort((a, b) => a.posY - b.posY);
        const blocksBelowInline = fullBlocks
            .filter((b) => b.posY > inlineMinY)
            .sort((a, b) => a.posY - b.posY);
        for (const blk of blocksAboveInline) {
            outParts.push(blk.html);
        }
        if (inlineBoxes.length > 0) {
            inlineBoxes.sort((a, b) => b.posX - a.posX);
            outParts.push(`<div dir="rtl" style="display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; margin: 2px 0 6px 0;">${inlineBoxes
                .map((b) => b.html)
                .join('')}</div>`);
        }
        for (const blk of blocksBelowInline) {
            outParts.push(blk.html);
        }
        const inlineText = inlineParts.join('').trim();
        if (inlineText) {
            const styleAttr = align ? ` style="text-align: ${align};"` : '';
            outParts.push(`<p dir="rtl"${styleAttr}>${inlineText}</p>`);
        }
        return outParts.join('\n');
    };
    const renderXmlPart = (xmlEntryName, relsEntryName) => {
        const entry = zip.getEntry(xmlEntryName);
        if (!entry)
            return '';
        const doc = parser.parseFromString(entry.getData().toString('utf8'), 'application/xml');
        if (!doc.documentElement)
            return '';
        const rels = parseRels(relsEntryName);
        const container = findFirstDescendantNoFallback(doc.documentElement, 'body') || doc.documentElement;
        return renderContainerChildren(container, rels);
    };
    // Extract Word page margins to generate accurate pageCss
    let pageCss = '';
    const docEntry = zip.getEntry('word/document.xml');
    if (docEntry) {
        const doc = parser.parseFromString(docEntry.getData().toString('utf8'), 'application/xml');
        const pgMar = doc.documentElement
            ? findFirstDescendantNoFallback(doc.documentElement, 'pgMar')
            : null;
        if (pgMar) {
            const clampMm = (raw, min, max, fallback) => {
                const val = raw ? Number(raw) / TWIP_PER_MM : fallback;
                return Number.isNaN(val) ? fallback : Math.max(min, Math.min(max, val));
            };
            const right = clampMm(getAttrLocal(pgMar, 'right'), 8, 16, 12);
            const left = clampMm(getAttrLocal(pgMar, 'left'), 8, 16, 12);
            pageCss = `.contract-sheet { line-height: 1.24; }
.contract-sheet p { margin: 0 0 2px 0; }
@media print { .print-contract-item { padding: 0 ${right.toFixed(1)}mm 0 ${left.toFixed(1)}mm !important; } }`;
        }
    }
    const htmlBody = renderXmlPart('word/document.xml', 'word/_rels/document.xml.rels');
    const headerHtml = renderXmlPart('word/header1.xml', 'word/_rels/header1.xml.rels');
    const footerHtml = renderXmlPart('word/footer1.xml', 'word/_rels/footer1.xml.rels');
    return {
        headerHtml,
        htmlBody,
        footerHtml,
        pageCss,
        extractedAssets,
    };
}
//# sourceMappingURL=docxImporter.js.map