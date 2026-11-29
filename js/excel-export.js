import { daysInMonth, excelFilename, excelTime, isoDate, validDate, validateRecord } from './utils.js';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

function parseXml(text) {
  const document = new DOMParser().parseFromString(text, 'application/xml');
  if (document.getElementsByTagName('parsererror').length) throw new Error('Excel内のXMLを読み取れません。');
  return document;
}

function children(node, name) {
  return Array.from(node.childNodes).filter(child => child.nodeType === 1 && child.localName === name);
}

async function xmlFile(zip, path) {
  const file = zip.file(path);
  if (!file) throw new Error(`Excelテンプレートに必要なファイルがありません: ${path}`);
  return parseXml(await file.async('string'));
}

function sheetPath(target) {
  const parts = (target.startsWith('/') ? target.slice(1) : `xl/${target}`).split('/');
  const normalized = [];
  for (const part of parts) {
    if (part === '..') normalized.pop();
    else if (part && part !== '.') normalized.push(part);
  }
  const path = normalized.join('/');
  if (!path.startsWith('xl/worksheets/') || !path.endsWith('.xml')) {
    throw new Error('ワークシートの参照先が不正です。');
  }
  return path;
}

async function openWorkbook(buffer, JSZip) {
  const zip = await JSZip.loadAsync(buffer);
  const workbook = await xmlFile(zip, 'xl/workbook.xml');
  const relationships = await xmlFile(zip, 'xl/_rels/workbook.xml.rels');
  const relations = new Map(Array.from(relationships.getElementsByTagNameNS(PACKAGE_REL, 'Relationship'))
    .map(node => [node.getAttribute('Id'), node]));
  const sheets = Array.from(workbook.getElementsByTagNameNS(MAIN, 'sheet')).map((node, index) => {
    const relation = relations.get(node.getAttributeNS(REL, 'id'));
    if (!relation || relation.getAttribute('TargetMode') === 'External' ||
        !relation.getAttribute('Type').endsWith('/worksheet')) {
      throw new Error('ワークシートの参照を解決できません。');
    }
    return { name: node.getAttribute('name'), index, node, path: sheetPath(relation.getAttribute('Target')) };
  });
  if (sheets.length < 2) throw new Error('実績とサンプルの2シートを含むテンプレートを選択してください。');
  return { zip, workbook, sheets };
}

export async function inspectTemplate(buffer, JSZip = globalThis.JSZip) {
  const { sheets } = await openWorkbook(buffer, JSZip);
  return sheets.map(({ name }) => name);
}

function cellColumn(ref) {
  let value = 0;
  for (const char of ref.match(/^[A-Z]+/)[0]) value = value * 26 + char.charCodeAt(0) - 64;
  return value;
}

function getCell(doc, address) {
  const rowNumber = Number(address.match(/\d+$/)[0]);
  const rows = Array.from(doc.getElementsByTagNameNS(MAIN, 'row'));
  const row = rows.find(item => Number(item.getAttribute('r')) === rowNumber);
  if (!row) throw new Error(`テンプレートに行 ${rowNumber} がありません。`);
  const cells = children(row, 'c');
  let cell = cells.find(item => item.getAttribute('r') === address);
  if (!cell) {
    cell = doc.createElementNS(MAIN, 'c');
    cell.setAttribute('r', address);
    const next = cells.find(item => cellColumn(item.getAttribute('r')) > cellColumn(address));
    row.insertBefore(cell, next || children(row, 'extLst')[0] || null);
  }
  return cell;
}

function writeCell(doc, address, value) {
  const cell = getCell(doc, address);
  if (children(cell, 'f').length) throw new Error(`${address} に数式があるため上書きしません。`);
  for (const child of [...children(cell, 'v'), ...children(cell, 'is')]) cell.removeChild(child);
  cell.removeAttribute('t');
  if (value === null || value === '') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${address} の値が不正です。`);
    const v = doc.createElementNS(MAIN, 'v');
    v.textContent = String(value);
    cell.appendChild(v);
  } else {
    if (/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value)) {
      throw new Error(`${address} にExcelで使用できない文字が含まれています。`);
    }
    cell.setAttribute('t', 'inlineStr');
    const inline = doc.createElementNS(MAIN, 'is');
    const text = doc.createElementNS(MAIN, 't');
    text.setAttribute('xml:space', 'preserve');
    text.textContent = value;
    inline.appendChild(text);
    cell.appendChild(inline);
  }
}

function invalidateFormula(doc, address) {
  const cell = getCell(doc, address);
  if (!children(cell, 'f').length) throw new Error(`テンプレートの ${address} に必要な数式がありません。`);
  for (const value of children(cell, 'v')) cell.removeChild(value);
}

function renameDefinedNames(workbook, oldName, newName) {
  const quotedOld = `'${oldName.replace(/'/g, "''")}'!`;
  const unquotedOld = `${oldName}!`;
  const quotedNew = `'${newName.replace(/'/g, "''")}'!`;
  for (const node of Array.from(workbook.getElementsByTagNameNS(MAIN, 'definedName'))) {
    const text = node.textContent;
    node.textContent = text.split(quotedOld).join(quotedNew).split(unquotedOld).join(quotedNew);
  }
}

function renameMetadata(doc, oldName, newName) {
  const properties = 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties';
  const types = 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes';
  const titles = doc.getElementsByTagNameNS(properties, 'TitlesOfParts')[0];
  if (!titles) return;
  for (const node of Array.from(titles.getElementsByTagNameNS(types, 'lpstr'))) {
    const text = node.textContent;
    if (text === oldName) node.textContent = newName;
    else if (text.startsWith(`${oldName}!`)) node.textContent = newName + text.slice(oldName.length);
    else {
      const oldPrefix = `'${oldName.replace(/'/g, "''")}'!`;
      if (text.startsWith(oldPrefix)) node.textContent = `'${newName.replace(/'/g, "''")}'!` + text.slice(oldPrefix.length);
    }
  }
}

export async function exportWorkbook({ buffer, sheetName, year, month, records, settings, monthlyRemarks, holidays }, JSZip = globalThis.JSZip) {
  if (!validDate(isoDate(year, month, 1))) throw new Error('対象年月が祝日データの範囲外です。');
  const { zip, workbook, sheets } = await openWorkbook(buffer, JSZip);
  const sheet = sheets.find(item => item.name === sheetName);
  if (!sheet) throw new Error('実績シートが見つかりません。');
  if (/sample|サンプル/i.test(sheet.name)) throw new Error('サンプルシートは実績シートに指定できません。');
  const newName = `作業報告書_${year}${String(month).padStart(2, '0')}`;
  if (sheets.some(item => item !== sheet && item.name.toLowerCase() === newName.toLowerCase())) {
    throw new Error('変更後のシート名が既に存在します。');
  }
  const doc = await xmlFile(zip, sheet.path);
  const workbookPr = workbook.getElementsByTagNameNS(MAIN, 'workbookPr')[0];
  const date1904 = workbookPr && ['1', 'true'].includes(workbookPr.getAttribute('date1904'));
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  writeCell(doc, 'A2', (Date.UTC(year, month - 1, 1) - epoch) / 86400000);
  writeCell(doc, 'A4', settings.customer_name || '');
  writeCell(doc, 'A6', settings.project_name || '');
  writeCell(doc, 'A8', settings.worker_name || '');
  writeCell(doc, 'C44', monthlyRemarks || '');
  const byDate = new Map();
  for (const record of records) {
    if (!record.work_date.startsWith(isoDate(year, month, 1).slice(0, 7) + '-')) continue;
    const error = validateRecord(record);
    if (error || byDate.has(record.work_date)) throw new Error(error || '勤務日が重複しています。');
    byDate.set(record.work_date, record);
  }
  for (let day = 1; day <= 31; day++) {
    const row = day + 10;
    const date = isoDate(year, month, day);
    const inMonth = day <= daysInMonth(year, month);
    const record = inMonth ? byDate.get(date) : null;
    writeCell(doc, `D${row}`, inMonth && holidays[date] ? '○' : null);
    writeCell(doc, `E${row}`, record?.status === 'work' ? excelTime(record.start_time) : null);
    writeCell(doc, `H${row}`, record?.status === 'work' ? excelTime(record.end_time) : null);
    writeCell(doc, `K${row}`, record?.status === 'work' ? record.break_minutes / 1440 : null);
    writeCell(doc, `S${row}`, record?.remarks || null);
    for (const column of ['A', 'C', 'N']) invalidateFormula(doc, `${column}${row}`);
  }
  invalidateFormula(doc, 'N43');
  renameDefinedNames(workbook, sheet.name, newName);
  sheet.node.setAttribute('name', newName);
  let calc = workbook.getElementsByTagNameNS(MAIN, 'calcPr')[0];
  if (!calc) {
    calc = workbook.createElementNS(MAIN, 'calcPr');
    workbook.documentElement.appendChild(calc);
  }
  calc.setAttribute('calcMode', 'auto');
  calc.setAttribute('fullCalcOnLoad', '1');
  calc.setAttribute('forceFullCalc', '1');
  const serializer = new XMLSerializer();
  zip.file(sheet.path, serializer.serializeToString(doc));
  zip.file('xl/workbook.xml', serializer.serializeToString(workbook));
  if (zip.file('docProps/app.xml')) {
    const properties = await xmlFile(zip, 'docProps/app.xml');
    renameMetadata(properties, sheet.name, newName);
    zip.file('docProps/app.xml', serializer.serializeToString(properties));
  }
  const output = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { bytes: output, filename: excelFilename(year, month, settings.worker_name) };
}
