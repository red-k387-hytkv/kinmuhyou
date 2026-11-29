import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { exportWorkbook, inspectTemplate } from '../js/excel-export.js';

globalThis.DOMParser = DOMParser;
globalThis.XMLSerializer = XMLSerializer;
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const settings = { customer_name: 'Customer', project_name: 'Project', worker_name: 'Worker', work_location: 'Location' };
const records = [
  { work_date: '2024-02-01', status: 'work', start_time: '09:00', end_time: '17:30', break_minutes: 60, remarks: '<safe>' },
  { work_date: '2024-02-02', status: 'work', start_time: '09:00', end_time: '19:00', break_minutes: 60, remarks: '' },
  { work_date: '2024-02-03', status: 'work', start_time: '09:00', end_time: '18:00', break_minutes: 60, remarks: '' },
  { work_date: '2024-02-04', status: 'work', start_time: '09:00', end_time: '12:00', break_minutes: 0, remarks: '' },
  { work_date: '2024-02-05', status: 'off', remarks: '休み' },
  { work_date: '2024-01-06', status: 'work', start_time: '09:00', end_time: '21:00', break_minutes: 60, remarks: 'old' },
];

function xml(text) { return new DOMParser().parseFromString(text, 'application/xml'); }
function cell(doc, address) {
  return Array.from(doc.getElementsByTagNameNS(NS, 'c')).find(item => item.getAttribute('r') === address);
}
function value(doc, address) {
  const c = cell(doc, address);
  return c?.getElementsByTagNameNS(NS, 'v')[0]?.textContent ?? c?.getElementsByTagNameNS(NS, 't')[0]?.textContent ?? null;
}

async function fixture() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="root" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="作業報告書_202401" sheetId="1" r:id="rId2"/><sheet name="Sample" sheetId="2" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">作業報告書_202401!$A$1:$S$46</definedName></definedNames><calcPr calcMode="manual"/></workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  zip.file('docProps/app.xml', '<?xml version="1.0"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><TitlesOfParts><vt:vector size="3" baseType="lpstr"><vt:lpstr>作業報告書_202401</vt:lpstr><vt:lpstr>Sample</vt:lpstr><vt:lpstr>作業報告書_202401!Print_Area</vt:lpstr></vt:vector></TitlesOfParts></Properties>');
  let rows = '';
  for (let row = 1; row <= 46; row++) {
    let cells = '';
    if ([2, 4, 6, 8].includes(row)) cells += `<c r="A${row}" s="0" t="inlineStr"><is><t>old</t></is></c>`;
    if (row === 5) cells += '<c r="N5" t="inlineStr"><is><t>location label</t></is></c>';
    if (row >= 11 && row <= 41) {
      for (const col of ['A', 'C', 'D', 'E', 'H', 'K', 'N', 'S']) {
        cells += ['A', 'C', 'N'].includes(col)
          ? `<c r="${col}${row}" s="0"><f>1+1</f><v>2</v></c>`
          : `<c r="${col}${row}" s="0" t="inlineStr"><is><t>old</t></is></c>`;
      }
    }
    if (row === 43) cells += '<c r="N43"><f>SUM(N11:N41)</f><v>42</v></c>';
    if (row === 44) cells += '<c r="C44" t="inlineStr"><is><t>old</t></is></c>';
    rows += `<row r="${row}">${cells}</row>`;
  }
  zip.file('xl/worksheets/sheet1.xml', `<?xml version="1.0"?><worksheet xmlns="${NS}"><sheetData>${rows}</sheetData><mergeCells count="1"><mergeCell ref="E11:G11"/></mergeCells></worksheet>`);
  zip.file('xl/worksheets/sheet2.xml', `<?xml version="1.0"?><worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>sample</t></is></c></row></sheetData></worksheet>`);
  zip.file('xl/drawings/drawing1.xml', '<drawing>untouched</drawing>');
  return zip.generateAsync({ type: 'uint8array' });
}

async function verify(buffer, year, month, input = []) {
  const original = await JSZip.loadAsync(buffer);
  const names = await inspectTemplate(buffer, JSZip);
  const target = names.find(name => !/sample|サンプル/i.test(name));
  const result = await exportWorkbook({ buffer, sheetName: target, year, month, records: input, settings, monthlyRemarks: 'memo', holidays: { '2024-02-11': '建国記念の日' } }, JSZip);
  const zip = await JSZip.loadAsync(result.bytes);
  const workbook = xml(await zip.file('xl/workbook.xml').async('string'));
  const sheet = Array.from(workbook.getElementsByTagNameNS(NS, 'sheet'))[0];
  assert.equal(sheet.getAttribute('name'), `作業報告書_${year}${String(month).padStart(2, '0')}`);
  assert.equal(workbook.getElementsByTagNameNS(NS, 'calcPr')[0].getAttribute('fullCalcOnLoad'), '1');
  const relations = xml(await original.file('xl/_rels/workbook.xml.rels').async('string'));
  const relationId = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const relation = Array.from(relations.getElementsByTagName('Relationship')).find(node => node.getAttribute('Id') === relationId);
  const targetPath = relation.getAttribute('Target').replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/');
  const doc = xml(await zip.file(targetPath).async('string'));
  const originalDoc = xml(await original.file(targetPath).async('string'));
  assert.equal(Number(value(doc, 'A2')), (Date.UTC(year, month - 1, 1) - Date.UTC(1899, 11, 30)) / 86400000);
  assert.equal(value(doc, 'A4'), 'Customer');
  assert.equal(value(doc, 'A6'), 'Project');
  assert.equal(value(doc, 'A8'), 'Worker');
  assert.equal(value(doc, 'C44'), 'memo');
  assert.equal(value(doc, 'N5'), value(originalDoc, 'N5'));
  for (let day = 1; day <= 31; day++) {
    for (const col of ['A', 'C', 'N']) {
      const addr = `${col}${day + 10}`;
      assert.equal(cell(doc, addr).getElementsByTagNameNS(NS, 'f')[0].textContent, cell(originalDoc, addr).getElementsByTagNameNS(NS, 'f')[0].textContent);
    }
    if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) {
      for (const col of ['D', 'E', 'H', 'K', 'S']) assert.equal(value(doc, `${col}${day + 10}`), null);
    }
  }
  assert.equal(cell(doc, 'N43').getElementsByTagNameNS(NS, 'f')[0].textContent, cell(originalDoc, 'N43').getElementsByTagNameNS(NS, 'f')[0].textContent);
  if (original.file('docProps/app.xml')) {
    const before = xml(await original.file('docProps/app.xml').async('string'));
    const after = xml(await zip.file('docProps/app.xml').async('string'));
    const ns = 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes';
    const oldTitles = Array.from(before.getElementsByTagNameNS(ns, 'lpstr'), item => item.textContent);
    const newTitles = Array.from(after.getElementsByTagNameNS(ns, 'lpstr'), item => item.textContent);
    assert.ok(newTitles.includes(`作業報告書_${year}${String(month).padStart(2, '0')}`));
    for (const title of oldTitles.filter(title => title.includes('Sample'))) assert.ok(newTitles.includes(title));
  }
  for (const path of Object.keys(original.files).filter(path => !original.files[path].dir && ![targetPath, 'xl/workbook.xml', 'docProps/app.xml'].includes(path))) {
    assert.deepEqual(await zip.file(path).async('uint8array'), await original.file(path).async('uint8array'), path);
  }
  return { doc, result, zip };
}

test('Excelの入力欄、休日、祝日、前月の値と数式を処理する', async () => {
  const { doc, result } = await verify(await fixture(), 2024, 2, records);
  assert.equal(result.filename, '作業報告書_202402_Worker.xlsx');
  for (const [row, end, rest] of [[11, 17.5 / 24, 60 / 1440], [12, 19 / 24, 60 / 1440], [13, 18 / 24, 60 / 1440], [14, 12 / 24, 0]]) {
    assert.equal(Number(value(doc, `E${row}`)), 9 / 24);
    assert.equal(Number(value(doc, `H${row}`)), end);
    assert.equal(Number(value(doc, `K${row}`)), rest);
  }
  assert.equal(value(doc, 'S11'), '<safe>');
  for (const col of ['E', 'H', 'K']) assert.equal(value(doc, `${col}15`), null);
  assert.equal(value(doc, 'E16'), null);
  assert.equal(value(doc, 'D21'), '○');
  assert.equal(value(doc, 'D22'), null);
});

test('28、29、30、31日の月を出力する', async () => {
  const buffer = await fixture();
  for (const [year, month] of [[2023, 2], [2024, 2], [2026, 4], [2026, 5]]) await verify(buffer, year, month);
});

test('サンプルシートの選択と不正データを拒否する', async () => {
  const buffer = await fixture();
  const options = { buffer, sheetName: 'Sample', year: 2024, month: 2, records: [], settings, monthlyRemarks: '', holidays: {} };
  await assert.rejects(exportWorkbook(options, JSZip), /サンプル/);
  options.sheetName = '作業報告書_202401';
  options.records = [{ ...records[0], end_time: '08:00' }];
  await assert.rejects(exportWorkbook(options, JSZip), /時刻/);
});

test('指定された実テンプレートを保持し出力する', { skip: !process.env.KINMU_TEMPLATE }, async () => {
  const buffer = await readFile(process.env.KINMU_TEMPLATE);
  for (const [year, month] of [[2023, 2], [2024, 2], [2026, 4], [2026, 5]]) {
    const { result } = await verify(buffer, year, month, records);
    if (year === 2024 && month === 2 && process.env.KINMU_OUTPUT) await writeFile(process.env.KINMU_OUTPUT, result.bytes);
  }
});
