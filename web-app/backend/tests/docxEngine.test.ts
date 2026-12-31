import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import { scanDocxTemplate, generateDocxFile } from '../src/services/docxEngine.js';
import { renderHtmlTemplate, scanHtmlTemplate } from '../src/services/htmlEngine.js';
import { toKurdishDigits, toAsciiDigits } from '../src/services/kurdishDigits.js';
import { verifyPassword, hashPassword, generateSalt } from '../src/services/authService.js';

function createSyntheticDocx(dir: string, documentXml: string): string {
  const zip = new AdmZip();
  zip.addFile('word/document.xml', Buffer.from(documentXml, 'utf8'));
  const outPath = path.join(dir, 'sample.docx');
  zip.writeZip(outPath);
  return outPath;
}

test('Scans and replaces split-run Kurdish RTL and exact bare variables', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docx_engine_test_'));
  try {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:t>ژمارە: </w:t></w:r>
      <w:r><w:t>Variable 1</w:t></w:r>
      <w:r><w:t> — بەروار: </w:t></w:r>
      <w:r><w:t>Variable 2</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>«</w:t></w:r>
      <w:r><w:t>ناوی_</w:t></w:r>
      <w:r><w:t>سیانی»</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>{{</w:t></w:r>
      <w:r><w:t> custom_field </w:t></w:r>
      <w:r><w:t>}}</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>{% if bonus %}پاداشت: {{bonus}}{% endif %}</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`;

    const src = createSyntheticDocx(tempDir, xml);
    const scan = scanDocxTemplate(src, ['Variable 1', 'Variable 2']);

    for (const expected of ['Variable 1', 'Variable 2', 'ناوی_سیانی', 'custom_field', 'bonus']) {
      assert.ok(scan.variables.includes(expected), `Missing scanned variable: ${expected}`);
    }

    const out = path.join(tempDir, 'out.docx');
    generateDocxFile({
      templatePath: src,
      outputPath: out,
      values: {
        'Variable 1': '2026-101',
        'Variable 2': '2026/01/05',
        'ناوی_سیانی': 'ئەحمەد محمد عەلی',
        custom_field: 'کەلار',
        bonus: '50000',
      },
    });

    const outZip = new AdmZip(out);
    const outXml = outZip.getEntry('word/document.xml')!.getData().toString('utf8');

    assert.ok(outXml.includes('2026-101'));
    assert.ok(outXml.includes('2026/01/05'));
    assert.ok(outXml.includes('ئەحمەد محمد عەلی'));
    assert.ok(outXml.includes('کەلار'));
    assert.ok(outXml.includes('پاداشت: 50000'));
    assert.ok(!outXml.includes('«'));
    assert.ok(!outXml.includes('Variable 1'));
    assert.ok(!outXml.includes('{% if'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Enforces bidi/rtl on replaced numeric keys and skips clause 19- prefix', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docx_rtl_test_'));
  try {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:jc w:val="center"/><w:rPr><w:lang w:bidi="ar-IQ"/></w:rPr></w:pPr>
      <w:r><w:rPr><w:b/><w:sz w:val="36"/></w:rPr><w:t>3</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:b/></w:rPr><w:t>19</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:bidi/></w:pPr>
      <w:r><w:t>19- دەبێت کارمەند خودی خۆی دەوام بکات</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`;

    const src = createSyntheticDocx(tempDir, xml);
    const out = path.join(tempDir, 'out_rtl.docx');
    generateDocxFile({
      templatePath: src,
      outputPath: out,
      values: {
        '3': 'د . محمد ئازاد علی',
        '19': 'سامان محمد محمد امین سعید',
      },
    });

    const outZip = new AdmZip(out);
    const outXml = outZip.getEntry('word/document.xml')!.getData().toString('utf8');

    assert.ok(outXml.includes('<w:bidi/>'));
    assert.ok(outXml.includes('<w:rtl/>'));
    assert.ok(outXml.includes('د . محمد ئازاد علی'));
    assert.ok(outXml.includes('سامان محمد محمد امین سعید'));
    assert.ok(outXml.includes('19- دەبێت کارمەند خودی خۆی دەوام بکات'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Converts numbers to Kurdish digits in docx and HTML engines', () => {
  assert.equal(toKurdishDigits('2026/01/05'), '٢٠٢٦/٠١/٠٥');
  assert.equal(toAsciiDigits('٢٠٢٦/٠١/٠٥'), '2026/01/05');

  const html = `<p dir="rtl">ژمارە: «زنجیرە» — بەروار: {{بەروار}} — {% if note %}تێبینی: «note»{% endif %}</p>`;
  const scanned = scanHtmlTemplate([html]);
  assert.deepEqual(scanned.sort(), ['note', 'بەروار', 'زنجیرە'].sort());

  const rendered = renderHtmlTemplate({
    html,
    values: { 'زنجیرە': '12', 'بەروار': '2026/01/05', note: '' },
    convertDigitsToKurdish: true,
  });
  assert.ok(rendered.includes('١٢'));
  assert.ok(rendered.includes('٢٠٢٦/٠١/٠٥'));
  assert.ok(!rendered.includes('تێبینی'));
});

test('Verifies both new scrypt hashes and legacy Flutter HMAC-SHA256 hashes', () => {
  const salt = generateSalt();
  const scryptHash = hashPassword('MySecret123', salt);
  assert.equal(verifyPassword('MySecret123', salt, scryptHash), true);
  assert.equal(verifyPassword('WrongPass', salt, scryptHash), false);

  // Legacy Flutter AuthService 10000-iteration HMAC-SHA256
  const legacySalt = 'legacySaltValue';
  const keyBuf = Buffer.from(legacySalt, 'utf8');
  let digest = crypto.createHmac('sha256', keyBuf).update('OldDesktopPass', 'utf8').digest();
  for (let i = 1; i < 10000; i++) {
    digest = crypto.createHmac('sha256', keyBuf).update(digest).digest();
  }
  const legacyHash = digest.toString('base64');
  assert.equal(verifyPassword('OldDesktopPass', legacySalt, legacyHash), true);
  assert.equal(verifyPassword('WrongPass', legacySalt, legacyHash), false);
});
