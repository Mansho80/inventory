import * as XLSX from 'xlsx';
import { ExcelDiffRow, MaterialItem, ParsedExcelRow } from '../types/inventory';

function normalizeCellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeArabicForMatch(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // diacritics & tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ');
}

function parseNumeric(val: unknown): number | undefined {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : undefined;
  }
  if (val === null || val === undefined) return undefined;
  const raw = String(val)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/,/g, '')
    .trim();
  if (!raw) return undefined;
  const cleaned = raw.replace(/[^\d.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
}

export interface ColumnIndices {
  codeIdx: number;
  nameIdx: number;
  qtyIdx: number;
  unitIdx: number;
  priceIdx: number;
  headerRowIdx: number;
}

export interface ExcelParseResult {
  rows: ParsedExcelRow[];
  rawRows: unknown[][];
  detectedColumns: ColumnIndices | null;
  sheetName: string;
  parseError?: string;
}

function detectColumns(rows: unknown[][]): ColumnIndices | null {
  const maxScan = Math.min(rows.length, 60);

  for (let r = 0; r < maxScan; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    let codeIdx = -1;
    let nameIdx = -1;
    let qtyIdx = -1;
    let unitIdx = -1;
    let priceIdx = -1;

    row.forEach((cell, c) => {
      const txt = normalizeArabicForMatch(normalizeCellText(cell));
      if (!txt) return;

      if (
        txt.includes('رمز') ||
        txt.includes('كود') ||
        txt.includes('رقم الماده') ||
        txt === 'الرقم' ||
        txt === 'code' ||
        txt === 'sku' ||
        txt === 'id'
      ) {
        if (codeIdx === -1) codeIdx = c;
      } else if (
        txt.includes('اسم') ||
        txt.includes('الماده') ||
        txt.includes('الصنف') ||
        txt.includes('بيان') ||
        txt.includes('تفاصيل') ||
        txt === 'name' ||
        txt === 'item'
      ) {
        if (nameIdx === -1) nameIdx = c;
      } else if (
        txt.includes('كميه') ||
        txt.includes('رصيد') ||
        txt.includes('جرد') ||
        txt.includes('العدد') ||
        txt.includes('متوفر') ||
        txt === 'qty' ||
        txt === 'quantity' ||
        txt === 'stock'
      ) {
        if (qtyIdx === -1) qtyIdx = c;
      } else if (txt.includes('وحده') || txt === 'unit' || txt === 'uom') {
        if (unitIdx === -1) unitIdx = c;
      } else if (
        (txt === 'السعر' ||
          txt === 'سعر' ||
          txt.includes('سعر الوحده') ||
          txt.includes('سعر الافرادي') ||
          txt.includes('سعر البيع') ||
          txt.includes('افرادي') ||
          txt === 'price' ||
          txt === 'rate') &&
        !txt.includes('اجمالي') &&
        !txt.includes('المجموع') &&
        !txt.includes('total')
      ) {
        if (priceIdx === -1) priceIdx = c;
      }
    });

    if ((codeIdx !== -1 || nameIdx !== -1) && qtyIdx !== -1) {
      return {
        codeIdx,
        nameIdx,
        qtyIdx,
        unitIdx,
        priceIdx,
        headerRowIdx: r,
      };
    }
  }

  return null;
}

export function extractRowsWithColumns(
  rawRows: unknown[][],
  cols: ColumnIndices
): ParsedExcelRow[] {
  const parsed: ParsedExcelRow[] = [];
  let activeCategoryCode = '000';
  let activeCategoryName = 'متفرقات';

  for (let r = cols.headerRowIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row)) continue;

    const code = cols.codeIdx !== -1 ? normalizeCellText(row[cols.codeIdx]) : '';
    const name = cols.nameIdx !== -1 ? normalizeCellText(row[cols.nameIdx]) : '';
    const unit = cols.unitIdx !== -1 ? normalizeCellText(row[cols.unitIdx]) : '';
    const qty = cols.qtyIdx >= 0 ? parseNumeric(row[cols.qtyIdx]) : undefined;
    const price =
      cols.priceIdx >= 0 ? parseNumeric(row[cols.priceIdx]) : undefined;

    if (!code && !name) continue;

    // Detect category group header rows (e.g., "001 | سيسليا | 0 | 22482.039")
    const looksLikeGroupRow =
      code.length <= 3 &&
      /^\d{1,3}$/.test(code) &&
      (!unit || unit === '0') &&
      (qty === undefined || qty === 0);

    if (looksLikeGroupRow) {
      activeCategoryCode = code.padStart(3, '0');
      activeCategoryName = name || activeCategoryName;
      continue;
    }

    if (qty === undefined) continue;

    parsed.push({
      code: code || `AUTO-${r}`,
      name: name || `مادة رقم ${code}`,
      unit: unit && unit !== '0' ? unit : 'M2',
      categoryCode: activeCategoryCode,
      categoryName: activeCategoryName,
      quantity: Math.max(0, qty),
      unitPrice: price !== undefined && price >= 0 ? price : undefined,
    });
  }

  return parsed;
}

function decodeTextBufferWithArabicDetection(bytes: Uint8Array): string {
  // Check UTF-8 BOM
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes);
  }

  // Try strict UTF-8 first
  try {
    const utf8Text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    // If HTML explicitly declares windows-1256 while still ASCII-valid? Check meta charset
    const head = utf8Text.slice(0, 1024).toLowerCase();
    if (head.includes('windows-1256') || head.includes('cp1256')) {
      return new TextDecoder('windows-1256').decode(bytes);
    }
    return utf8Text;
  } catch {
    // Fallback to Arabic Windows-1256 (standard for older Arabic ERP .xls exports)
    try {
      return new TextDecoder('windows-1256').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

function extractRawRowsFromHtmlTable(htmlText: string): unknown[][] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, 'text/html');
  const rows: unknown[][] = [];
  const trs = doc.querySelectorAll('tr');
  trs.forEach((tr) => {
    const cells: string[] = [];
    tr.querySelectorAll('th, td').forEach((cell) => {
      cells.push(normalizeCellText(cell.textContent));
    });
    if (cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  });
  return rows;
}

export function parseExcelBuffer(buffer: ArrayBuffer): ExcelParseResult {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    return {
      rows: [],
      rawRows: [],
      detectedColumns: null,
      sheetName: '',
      parseError: 'الملف فارغ ولا يحتوي على بيانات.',
    };
  }

  // Detect binary OLE2 (.xls) or ZIP (.xlsx) magic bytes
  const isOle2 =
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;

  let rawRows: unknown[][] = [];
  let sheetName = 'Sheet1';

  try {
    if (!isOle2 && !isZip) {
      // Text-based .xls (HTML table, XML Spreadsheet 2003, or CSV/TSV)
      const decoded = decodeTextBufferWithArabicDetection(bytes);
      const lowerHead = decoded.slice(0, 1500).toLowerCase();

      if (lowerHead.includes('<html') || lowerHead.includes('<table')) {
        rawRows = extractRawRowsFromHtmlTable(decoded);
        sheetName = 'HTML_Table';
      } else {
        const workbook = XLSX.read(decoded, { type: 'string' });
        sheetName = workbook.SheetNames[0] || 'Sheet1';
        const sheet = workbook.Sheets[sheetName];
        if (sheet) {
          rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
            header: 1,
            defval: '',
            blankrows: false,
          });
        }
      }
    } else {
      const workbook = XLSX.read(buffer, {
        type: 'array',
        codepage: 1256,
      });
      sheetName = workbook.SheetNames[0] || 'Sheet1';
      const sheet = workbook.Sheets[sheetName];
      if (sheet) {
        rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: '',
          blankrows: false,
        });
      }
    }
  } catch (err) {
    return {
      rows: [],
      rawRows: [],
      detectedColumns: null,
      sheetName,
      parseError:
        err instanceof Error
          ? `تعذر تحليل بنية الملف: ${err.message}`
          : 'تعذر قراءة صيغة ملف الإكسل.',
    };
  }

  if (rawRows.length === 0) {
    return {
      rows: [],
      rawRows: [],
      detectedColumns: null,
      sheetName,
      parseError: 'لم يتم العثور على صفوف بيانات داخل ملف الإكسل.',
    };
  }

  const cols = detectColumns(rawRows);
  if (!cols) {
    return { rows: [], rawRows, detectedColumns: null, sheetName };
  }

  const rows = extractRowsWithColumns(rawRows, cols);
  return { rows, rawRows, detectedColumns: cols, sheetName };
}

export async function parseExcelInventoryFile(
  file: File
): Promise<ExcelParseResult> {
  const buffer = await file.arrayBuffer();
  return parseExcelBuffer(buffer);
}

export function buildExcelDiff(
  parsedRows: ParsedExcelRow[],
  inventory: MaterialItem[],
  includePriceUpdates: boolean
): ExcelDiffRow[] {
  const byCode = new Map<string, MaterialItem>();
  const byName = new Map<string, MaterialItem>();

  for (const item of inventory) {
    byCode.set(normalizeArabicForMatch(item.code), item);
    byName.set(normalizeArabicForMatch(item.name), item);
  }

  const deduped = new Map<string, ParsedExcelRow>();
  for (const row of parsedRows) {
    const key = normalizeArabicForMatch(row.code) || normalizeArabicForMatch(row.name);
    deduped.set(key, row);
  }

  const diffRows: ExcelDiffRow[] = [];

  deduped.forEach((row) => {
    const existing =
      byCode.get(normalizeArabicForMatch(row.code)) ||
      byName.get(normalizeArabicForMatch(row.name));

    if (!existing) {
      diffRows.push({
        code: row.code,
        name: row.name,
        unit: row.unit || 'M2',
        categoryCode: row.categoryCode || '999',
        categoryName: row.categoryName || 'مضاف من الإكسل',
        excelQty: row.quantity,
        excelPrice: row.unitPrice,
        status: 'new',
        qtyDelta: row.quantity,
        selected: true,
      });
      return;
    }

    const qtyChanged = Math.abs(row.quantity - existing.quantity) > 0.0009;
    const priceChanged =
      includePriceUpdates &&
      row.unitPrice !== undefined &&
      Math.abs(row.unitPrice - existing.unitPrice) > 0.0009;

    diffRows.push({
      code: existing.code,
      name: existing.name,
      unit: row.unit || existing.unit,
      categoryCode: existing.categoryCode,
      categoryName: existing.categoryName,
      excelQty: row.quantity,
      excelPrice: row.unitPrice,
      existingItem: existing,
      status: qtyChanged || priceChanged ? 'changed' : 'unchanged',
      qtyDelta: Number((row.quantity - existing.quantity).toFixed(3)),
      selected: qtyChanged || priceChanged,
    });
  });

  const priority = { changed: 0, new: 1, unchanged: 2 };
  diffRows.sort((a, b) => priority[a.status] - priority[b.status]);

  return diffRows;
}

export function exportInventoryToExcel(
  items: MaterialItem[],
  format: 'xls' | 'xlsx' = 'xls',
  filename?: string
): void {
  const today = new Date().toISOString().slice(0, 10);
  const rows = [
    ['جرد المواد', '', `تاريخ الجرد ${today}`, '', 'العملة د.ك', ''],
    ['رمز المادة', 'اسم المادة', 'الكمية', 'الوحدة', 'السعر', 'السعر الإجمالي'],
    ...items.map((item) => [
      item.code,
      item.name,
      Number(item.quantity.toFixed(3)),
      item.unit,
      Number(item.unitPrice.toFixed(3)),
      Number((item.quantity * item.unitPrice).toFixed(3)),
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 44 },
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  if (!wb.Workbook) wb.Workbook = {};
  wb.Workbook.Views = [{ RTL: true }];
  XLSX.utils.book_append_sheet(wb, ws, 'جرد_المواد');

  const bookType = format === 'xls' ? 'biff8' : 'xlsx';
  const ext = format === 'xls' ? 'xls' : 'xlsx';
  XLSX.writeFile(wb, filename || `جرد_مستودع_الرخام_${today}.${ext}`, {
    bookType,
  });
}

export function downloadSampleStocktakeExcel(items: MaterialItem[]): void {
  const sampleSubset = items.slice(0, 8).map((item, idx) => ({
    ...item,
    quantity:
      idx % 2 === 0
        ? Math.max(0, Number((item.quantity - 12.5).toFixed(3)))
        : Number((item.quantity + 25).toFixed(3)),
  }));

  const today = new Date().toISOString().slice(0, 10);
  const rows = [
    ['جرد المواد', '', `جرد يومي ${today}`, '', 'العملة د.ك', ''],
    ['رمز المادة', 'اسم المادة', 'الكمية', 'الوحدة', 'السعر', 'السعر الإجمالي'],
    ...sampleSubset.map((item) => [
      item.code,
      item.name,
      item.quantity,
      item.unit,
      item.unitPrice,
      Number((item.quantity * item.unitPrice).toFixed(3)),
    ]),
    ['250088', 'ألواح رخام كلكتا جولد إيطالي 2 سم', 145.5, 'M2', 24.5, 3564.75],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 44 },
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  if (!wb.Workbook) wb.Workbook = {};
  wb.Workbook.Views = [{ RTL: true }];
  XLSX.utils.book_append_sheet(wb, ws, 'نموذج_جرد_يومي');
  XLSX.writeFile(wb, `222.xls`, { bookType: 'biff8' });
}
