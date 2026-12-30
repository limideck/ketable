import type {
  AggregationType,
  AttachmentValue,
  CellValue,
  DataTable,
  DateRangeValue,
  FieldSchema,
  FilterRule,
  SortRule,
  TableRecord,
  TeamMember,
} from '../types';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function isDateRange(val: CellValue): val is DateRangeValue {
  return Boolean(
    val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      'start' in val &&
      'end' in val
  );
}

export function isAttachmentList(val: CellValue): val is AttachmentValue[] {
  return (
    Array.isArray(val) &&
    val.every((item) => typeof item === 'object' && item !== null && 'url' in item)
  );
}

export function isEmptyCell(val: CellValue): boolean {
  if (val === null || val === undefined || val === '') return true;
  if (Array.isArray(val)) return val.length === 0;
  if (isDateRange(val)) return !val.start && !val.end;
  return false;
}

export function getDisplayText(
  val: CellValue,
  field: FieldSchema,
  members: TeamMember[],
  allTables?: DataTable[]
): string {
  if (isEmptyCell(val)) return '';
  switch (field.type) {
    case 'select': {
      const opt = field.options?.find((o) => o.id === val);
      return opt?.label ?? String(val);
    }
    case 'multiSelect': {
      const ids = Array.isArray(val) ? (val as string[]) : [];
      return ids
        .map((id) => field.options?.find((o) => o.id === id)?.label ?? id)
        .join(', ');
    }
    case 'owner': {
      const m = members.find((mem) => mem.id === val);
      return m?.name ?? String(val);
    }
    case 'date': {
      return String(val).replace(/-/g, '/');
    }
    case 'dateRange': {
      if (isDateRange(val)) {
        const s = val.start ? val.start.replace(/-/g, '/') : '';
        const e = val.end ? val.end.replace(/-/g, '/') : '';
        return s && e ? `${s} - ${e}` : s || e;
      }
      return '';
    }
    case 'number':
    case 'formula':
    case 'lookup': {
      if (typeof val === 'number' || (!Number.isNaN(Number(val)) && field.numberFormat)) {
        const num = Number(val);
        if (field.numberFormat === 'currency') {
          return `¥${num.toLocaleString('zh-CN')}`;
        }
        if (field.numberFormat === 'percent') {
          return `${num}%`;
        }
        return num.toLocaleString('zh-CN');
      }
      return String(val);
    }
    case 'rating': {
      const n = Math.max(0, Math.min(5, Math.round(Number(val) || 0)));
      return `${n} 星`;
    }
    case 'progress': {
      const num = Math.max(0, Math.min(100, Number(val) || 0));
      return `${num}%`;
    }
    case 'checkbox':
      return val ? '是' : '否';
    case 'attachment':
      return isAttachmentList(val) ? val.map((a) => a.name).join(', ') : '';
    case 'relation': {
      const ids = Array.isArray(val) ? (val as string[]) : [];
      if (!allTables || !field.relationTableId) return ids.join(', ');
      const targetTable = allTables.find((t) => t.id === field.relationTableId);
      if (!targetTable) return ids.join(', ');
      const primary = targetTable.fields.find((f) => f.isPrimary) ?? targetTable.fields[0];
      return ids
        .map((id) => {
          const r = targetTable.records.find((rec) => rec.id === id);
          return r && primary ? String(r.values[primary.id] || '无标题') : id;
        })
        .join('、');
    }
    case 'autoNumber':
      return String(val ?? '');
    case 'createdAt':
    case 'updatedAt':
      return formatDateTime(String(val ?? ''));
    default:
      return String(val);
  }
}

export function formatDateTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatShortDate(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[1]}/${parts[2]}`;
}

export function matchFilter(
  record: TableRecord,
  rule: FilterRule,
  field: FieldSchema | undefined,
  members: TeamMember[],
  allTables?: DataTable[]
): boolean {
  if (!field) return true;
  const val = record.values[rule.fieldId];
  const empty = isEmptyCell(val);

  if (rule.operator === 'isEmpty') return empty;
  if (rule.operator === 'isNotEmpty') return !empty;

  const target = rule.value.trim().toLowerCase();
  if (!target) return true;

  if (rule.operator === 'gt' || rule.operator === 'lt') {
    const numVal = Number(val);
    const numTarget = Number(rule.value);
    if (Number.isNaN(numVal) || Number.isNaN(numTarget)) return false;
    return rule.operator === 'gt' ? numVal > numTarget : numVal < numTarget;
  }

  const display = getDisplayText(val, field, members, allTables).toLowerCase();
  const raw = typeof val === 'string' || typeof val === 'number' ? String(val).toLowerCase() : '';

  if (field.type === 'multiSelect' && Array.isArray(val)) {
    const ids = val as string[];
    const matches = ids.some((id) => {
      const label = field.options?.find((o) => o.id === id)?.label.toLowerCase() ?? '';
      return id.toLowerCase() === target || label === target || label.includes(target);
    });
    if (rule.operator === 'equals' || rule.operator === 'contains') return matches;
    return !matches;
  }

  switch (rule.operator) {
    case 'contains':
      return display.includes(target) || raw.includes(target);
    case 'notContains':
      return !display.includes(target) && !raw.includes(target);
    case 'equals':
      return raw === target || display === target;
    case 'notEquals':
      return raw !== target && display !== target;
    default:
      return true;
  }
}

export function applyViewTransforms(
  records: TableRecord[],
  fields: FieldSchema[],
  members: TeamMember[],
  searchQuery: string,
  filters: FilterRule[],
  conjunction: 'and' | 'or',
  sorts: SortRule[],
  allTables?: DataTable[]
): TableRecord[] {
  const fieldMap = new Map(fields.map((f) => [f.id, f]));
  const query = searchQuery.trim().toLowerCase();

  let result = records.filter((rec) => {
    if (query) {
      const hit = fields.some((field) => {
        const text = getDisplayText(rec.values[field.id], field, members, allTables).toLowerCase();
        return text.includes(query);
      });
      if (!hit) return false;
    }

    if (filters.length > 0) {
      if (conjunction === 'and') {
        return filters.every((rule) =>
          matchFilter(rec, rule, fieldMap.get(rule.fieldId), members, allTables)
        );
      }
      return filters.some((rule) =>
        matchFilter(rec, rule, fieldMap.get(rule.fieldId), members, allTables)
      );
    }
    return true;
  });

  if (sorts.length > 0) {
    result = [...result].sort((a, b) => {
      for (const s of sorts) {
        const field = fieldMap.get(s.fieldId);
        if (!field) continue;
        const av = a.values[s.fieldId];
        const bv = b.values[s.fieldId];
        let cmp = 0;

        if (isEmptyCell(av) && isEmptyCell(bv)) {
          cmp = 0;
        } else if (isEmptyCell(av)) {
          cmp = 1;
        } else if (isEmptyCell(bv)) {
          cmp = -1;
        } else if (
          field.type === 'number' ||
          field.type === 'progress' ||
          field.type === 'rating' ||
          field.type === 'autoNumber'
        ) {
          cmp = (Number(av) || 0) - (Number(bv) || 0);
        } else if (
          (field.type === 'formula' || field.type === 'lookup') &&
          !Number.isNaN(Number(av)) &&
          !Number.isNaN(Number(bv))
        ) {
          cmp = Number(av) - Number(bv);
        } else if (field.type === 'checkbox') {
          cmp = (av ? 1 : 0) - (bv ? 1 : 0);
        } else if (field.type === 'dateRange' && isDateRange(av) && isDateRange(bv)) {
          cmp = (av.start || '').localeCompare(bv.start || '');
        } else if (field.type === 'createdAt' || field.type === 'updatedAt') {
          cmp = String(av).localeCompare(String(bv));
        } else {
          const at = getDisplayText(av, field, members, allTables);
          const bt = getDisplayText(bv, field, members, allTables);
          cmp = at.localeCompare(bt, 'zh-CN');
        }

        if (cmp !== 0) {
          return s.direction === 'asc' ? cmp : -cmp;
        }
      }
      return 0;
    });
  }

  return result;
}

export function computeAggregation(
  records: TableRecord[],
  field: FieldSchema,
  type: AggregationType
): string {
  if (type === 'none') return '';
  if (type === 'count') return `${records.length}`;
  if (type === 'filled') {
    const n = records.filter((r) => !isEmptyCell(r.values[field.id])).length;
    return `${n}`;
  }
  if (type === 'empty') {
    const n = records.filter((r) => isEmptyCell(r.values[field.id])).length;
    return `${n}`;
  }
  if (type === 'checkedRate') {
    if (records.length === 0) return '0%';
    const checked = records.filter((r) => Boolean(r.values[field.id])).length;
    return `${Math.round((checked / records.length) * 100)}%`;
  }

  const nums = records
    .map((r) => r.values[field.id])
    .filter((v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v)))
    .map((v) => Number(v));

  if (nums.length === 0) return '-';

  const formatNum = (val: number) => {
    if (field.numberFormat === 'currency') {
      return `¥${Math.round(val).toLocaleString('zh-CN')}`;
    }
    if (field.type === 'progress' || field.numberFormat === 'percent') {
      return `${Math.round(val)}%`;
    }
    return Number.isInteger(val) ? val.toLocaleString('zh-CN') : val.toFixed(1);
  };

  if (type === 'sum') {
    return formatNum(nums.reduce((acc, n) => acc + n, 0));
  }
  if (type === 'avg') {
    return formatNum(nums.reduce((acc, n) => acc + n, 0) / nums.length);
  }
  if (type === 'max') {
    return formatNum(Math.max(...nums));
  }
  if (type === 'min') {
    return formatNum(Math.min(...nums));
  }
  return '';
}

export function getAllowedAggregations(type: FieldSchema['type']): AggregationType[] {
  if (
    type === 'number' ||
    type === 'progress' ||
    type === 'rating' ||
    type === 'formula' ||
    type === 'lookup' ||
    type === 'autoNumber'
  ) {
    return ['none', 'sum', 'avg', 'max', 'min', 'filled', 'empty', 'count'];
  }
  if (type === 'checkbox') {
    return ['none', 'checkedRate', 'filled', 'count'];
  }
  return ['none', 'count', 'filled', 'empty'];
}

export function tableToCSV(
  records: TableRecord[],
  fields: FieldSchema[],
  members: TeamMember[],
  allTables?: DataTable[]
): string {
  const escape = (s: string) => {
    const safe = s;
    if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };
  const header = fields.map((f) => escape(f.name)).join(',');
  const rows = records.map((rec) =>
    fields
      .map((f) => escape(getDisplayText(rec.values[f.id], f, members, allTables)))
      .join(',')
  );
  return '\uFEFF' + [header, ...rows].join('\n');
}

/**
 * Pure TypeScript RFC-4180 CSV/TSV parser (handles BOM, quoted commas & newlines).
 */
export function parseDelimitedText(input: string, delimiter = ','): { headers: string[]; rows: string[][] } {
  const text = input.replace(/^\uFEFF/, '');
  const allRows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) allRows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) allRows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) allRows.push(row);

  if (allRows.length === 0) return { headers: [], rows: [] };
  return {
    headers: allRows[0].map((h, i) => h || `列 ${i + 1}`),
    rows: allRows.slice(1),
  };
}

export function inferColumnType(samples: string[]): FieldSchema['type'] {
  const nonEmpty = samples.map((s) => s.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return 'text';
  if (nonEmpty.every((s) => /^https?:\/\//i.test(s))) return 'url';
  if (nonEmpty.every((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))) return 'email';
  if (nonEmpty.every((s) => /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(s))) return 'date';
  if (nonEmpty.every((s) => /^(true|false|是|否|1|0)$/i.test(s))) return 'checkbox';
  if (nonEmpty.every((s) => !Number.isNaN(Number(s.replace(/[¥,% ]/g, ''))))) return 'number';
  const distinct = new Set(nonEmpty);
  if (nonEmpty.length >= 4 && distinct.size <= Math.min(6, Math.floor(nonEmpty.length / 2))) {
    return 'select';
  }
  if (nonEmpty.some((s) => s.length > 50 || s.includes('\n'))) return 'longText';
  return 'text';
}

export function parseLocalDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function diffDays(a: string, b: string): number {
  const da = parseLocalDate(a).getTime();
  const db = parseLocalDate(b).getTime();
  return Math.round((db - da) / (1000 * 60 * 60 * 24));
}
