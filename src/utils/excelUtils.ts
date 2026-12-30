import * as XLSX from 'xlsx';
import type { BitableBase, DataTable, FieldSchema, TableRecord, TeamMember } from '../types';
import { getDisplayText } from './tableEngine';

export interface ParsedExcelSheet {
  name: string;
  headers: string[];
  rows: string[][];
}

function sanitizeSheetName(name: string, fallback: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31);
  return cleaned || fallback;
}

function neutralizeExcelFormula(val: string): string {
  if (/^[=+\-@\t\r]/.test(val)) return `'${val}`;
  return val;
}

function cellToExcelValue(
  record: TableRecord,
  field: FieldSchema,
  members: TeamMember[]
): string | number | boolean {
  const raw = record.values[field.id];
  if (raw === null || raw === undefined || raw === '') return '';
  if (
    (field.type === 'number' || field.type === 'rating' || field.type === 'progress') &&
    typeof raw === 'number' &&
    Number.isFinite(raw)
  ) {
    return raw;
  }
  if (field.type === 'checkbox') {
    return Boolean(raw);
  }
  const text = getDisplayText(raw, field, members);
  return neutralizeExcelFormula(text);
}

function buildWorksheetForTable(table: DataTable, members: TeamMember[]): XLSX.WorkSheet {
  const headers = table.fields.map((f) => f.name);
  const aoa: Array<Array<string | number | boolean>> = [headers];

  for (const rec of table.records) {
    aoa.push(table.fields.map((f) => cellToExcelValue(rec, f, members)));
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = table.fields.map((f) => ({
    wch: Math.max(10, Math.min(48, Math.round((f.width || 140) / 8))),
  }));
  return ws;
}

export function exportTableToXlsx(
  table: DataTable,
  members: TeamMember[],
  filenamePrefix?: string
): void {
  const wb = XLSX.utils.book_new();
  const ws = buildWorksheetForTable(table, members);
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(table.name, 'Sheet1'));
  const safeFile = (filenamePrefix || table.name).replace(/[\\/:*?"<>|]/g, '_').trim() || 'bitable-export';
  XLSX.writeFile(wb, `${safeFile}.xlsx`);
}

export function exportBaseToXlsx(base: BitableBase): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (let i = 0; i < base.tables.length; i++) {
    const tbl = base.tables[i];
    let sheetName = sanitizeSheetName(tbl.name, `Sheet${i + 1}`);
    let suffix = 2;
    while (usedNames.has(sheetName)) {
      const tag = `_${suffix++}`;
      sheetName = `${sheetName.slice(0, 31 - tag.length)}${tag}`;
    }
    usedNames.add(sheetName);
    const ws = buildWorksheetForTable(tbl, base.members);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  const safeFile = base.title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'bitable-base';
  XLSX.writeFile(wb, `${safeFile}.xlsx`);
}

export async function parseXlsxFile(file: File): Promise<ParsedExcelSheet[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheets: ParsedExcelSheet[] = [];

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: false,
    });
    if (rawRows.length === 0) continue;

    const headers = (rawRows[0] ?? []).map((cell, idx) => {
      const txt = String(cell ?? '').trim();
      return txt || `列${idx + 1}`;
    });
    if (headers.length === 0) continue;

    const rows = rawRows
      .slice(1)
      .map((row) => headers.map((_, idx) => String(row?.[idx] ?? '').trim()))
      .filter((row) => row.some((v) => v !== ''));

    sheets.push({ name, headers, rows });
  }

  return sheets;
}
