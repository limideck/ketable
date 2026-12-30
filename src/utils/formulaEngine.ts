import type {
  CellValue,
  DataTable,
  FieldSchema,
  TableRecord,
  TeamMember,
} from '../types';
import { diffDays, getDisplayText, isDateRange, isEmptyCell, toISODate } from './tableEngine';

type TokenType =
  | 'number'
  | 'string'
  | 'boolean'
  | 'field'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

export interface FormulaResult {
  value: CellValue;
  error?: string;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Field reference: {字段名}
    if (ch === '{') {
      const end = expr.indexOf('}', i + 1);
      if (end === -1) throw new Error('字段引用缺少右括号 }');
      tokens.push({ type: 'field', value: expr.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }

    // String literal "..." or '...'
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let str = '';
      while (j < expr.length && expr[j] !== quote) {
        if (expr[j] === '\\' && j + 1 < expr.length) {
          str += expr[j + 1];
          j += 2;
        } else {
          str += expr[j++];
        }
      }
      if (j >= expr.length) throw new Error('字符串缺少闭合引号');
      tokens.push({ type: 'string', value: str });
      i = j + 1;
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(expr[i + 1] ?? ''))) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
      tokens.push({ type: 'number', value: expr.slice(i, j) });
      i = j;
      continue;
    }

    // Two-char comparison operators
    const two = expr.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '!=' || two === '<>' || two === '==') {
      tokens.push({ type: 'op', value: two === '==' ? '=' : two === '<>' ? '!=' : two });
      i += 2;
      continue;
    }

    if ('+-*/%&><='.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch });
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch });
      i++;
      continue;
    }

    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch });
      i++;
      continue;
    }

    // Identifier / function / boolean
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[a-zA-Z0-9_]/.test(expr[j])) j++;
      const word = expr.slice(i, j);
      const upper = word.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') {
        tokens.push({ type: 'boolean', value: upper });
      } else {
        tokens.push({ type: 'ident', value: upper });
      }
      i = j;
      continue;
    }

    throw new Error(`无法识别的字符: "${ch}"`);
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isNaN(v) ? 0 : v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || v === '') return 0;
  const cleaned = String(v).replace(/[¥,% ]/g, '');
  const n = Number(cleaned);
  return Number.isNaN(n) ? 0 : n;
}

function toTruthy(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v === null || v === undefined) return false;
  if (Array.isArray(v)) return v.length > 0;
  const s = String(v).trim();
  return s !== '' && s.toLowerCase() !== 'false' && s !== '0';
}

function callFormulaFunction(name: string, args: unknown[]): unknown {
  switch (name) {
    case 'IF': {
      return toTruthy(args[0]) ? args[1] ?? '' : args[2] ?? '';
    }
    case 'AND':
      return args.every(toTruthy);
    case 'OR':
      return args.some(toTruthy);
    case 'NOT':
      return !toTruthy(args[0]);
    case 'SUM':
      return args.flat().reduce<number>((acc, x) => acc + toNumber(x), 0);
    case 'AVG':
    case 'AVERAGE': {
      const list = args.flat().filter((x) => x !== null && x !== undefined && x !== '');
      if (list.length === 0) return 0;
      return list.reduce<number>((acc, x) => acc + toNumber(x), 0) / list.length;
    }
    case 'MIN': {
      const list = args.flat().map(toNumber);
      return list.length ? Math.min(...list) : 0;
    }
    case 'MAX': {
      const list = args.flat().map(toNumber);
      return list.length ? Math.max(...list) : 0;
    }
    case 'ROUND': {
      const val = toNumber(args[0]);
      const digits = Math.max(0, Math.min(6, Math.round(toNumber(args[1] ?? 0))));
      const factor = 10 ** digits;
      return Math.round(val * factor) / factor;
    }
    case 'ABS':
      return Math.abs(toNumber(args[0]));
    case 'CONCAT':
    case 'CONCATENATE':
      return args.map((x) => (x === null || x === undefined ? '' : String(x))).join('');
    case 'LEN':
      return String(args[0] ?? '').length;
    case 'UPPER':
      return String(args[0] ?? '').toUpperCase();
    case 'LOWER':
      return String(args[0] ?? '').toLowerCase();
    case 'TRIM':
      return String(args[0] ?? '').trim();
    case 'TODAY':
      return toISODate(new Date());
    case 'DATEDIFF': {
      const a = String(args[0] ?? '').slice(0, 10);
      const b = String(args[1] ?? '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return 0;
      return diffDays(a, b);
    }
    case 'ISBLANK':
      return args[0] === null || args[0] === undefined || String(args[0]).trim() === '';
    default:
      throw new Error(`未知函数: ${name}()`);
  }
}

export function evaluateFormula(
  expression: string,
  resolveField: (fieldName: string) => unknown
): FormulaResult {
  const trimmed = expression.trim();
  if (!trimmed) return { value: '' };

  try {
    const tokens = tokenize(trimmed);
    let pos = 0;
    const peek = () => tokens[pos] ?? { type: 'eof', value: '' };
    const consume = () => tokens[pos++];

    const parsePrimary = (): unknown => {
      const tok = peek();
      if (tok.type === 'number') {
        consume();
        return Number(tok.value);
      }
      if (tok.type === 'string') {
        consume();
        return tok.value;
      }
      if (tok.type === 'boolean') {
        consume();
        return tok.value === 'TRUE';
      }
      if (tok.type === 'field') {
        consume();
        return resolveField(tok.value);
      }
      if (tok.type === 'ident') {
        consume();
        if (peek().type !== 'lparen') {
          throw new Error(`函数 ${tok.value} 缺少括号 ()`);
        }
        consume(); // '('
        const args: unknown[] = [];
        if (peek().type !== 'rparen') {
          args.push(parseExpression());
          while (peek().type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek().type !== 'rparen') {
          throw new Error(`函数 ${tok.value} 缺少右括号 )`);
        }
        consume(); // ')'
        return callFormulaFunction(tok.value, args);
      }
      if (tok.type === 'lparen') {
        consume();
        const inner = parseExpression();
        if (peek().type !== 'rparen') throw new Error('括号未闭合');
        consume();
        return inner;
      }
      throw new Error(`公式语法错误: 意外的 "${tok.value || '结束符'}"`);
    };

    const parseUnary = (): unknown => {
      const tok = peek();
      if (tok.type === 'op' && tok.value === '-') {
        consume();
        return -toNumber(parseUnary());
      }
      if (tok.type === 'op' && tok.value === '+') {
        consume();
        return toNumber(parseUnary());
      }
      return parsePrimary();
    };

    const parseMul = (): unknown => {
      let left = parseUnary();
      while (peek().type === 'op' && ['*', '/', '%'].includes(peek().value)) {
        const op = consume().value;
        const right = parseUnary();
        if (op === '*') left = toNumber(left) * toNumber(right);
        else if (op === '/') {
          const d = toNumber(right);
          left = d === 0 ? 0 : toNumber(left) / d;
        } else left = toNumber(left) % (toNumber(right) || 1);
      }
      return left;
    };

    const parseAdd = (): unknown => {
      let left = parseMul();
      while (peek().type === 'op' && ['+', '-', '&'].includes(peek().value)) {
        const op = consume().value;
        const right = parseMul();
        if (op === '&') {
          left = `${left ?? ''}${right ?? ''}`;
        } else if (op === '+') {
          if (typeof left === 'string' || typeof right === 'string') {
            left = `${left ?? ''}${right ?? ''}`;
          } else {
            left = toNumber(left) + toNumber(right);
          }
        } else {
          left = toNumber(left) - toNumber(right);
        }
      }
      return left;
    };

    const parseExpression = (): unknown => {
      let left = parseAdd();
      while (peek().type === 'op' && ['=', '!=', '>', '<', '>=', '<='].includes(peek().value)) {
        const op = consume().value;
        const right = parseAdd();
        const bothNum =
          typeof left === 'number' || typeof right === 'number';
        switch (op) {
          case '=':
            left = bothNum ? toNumber(left) === toNumber(right) : String(left ?? '') === String(right ?? '');
            break;
          case '!=':
            left = bothNum ? toNumber(left) !== toNumber(right) : String(left ?? '') !== String(right ?? '');
            break;
          case '>':
            left = toNumber(left) > toNumber(right);
            break;
          case '<':
            left = toNumber(left) < toNumber(right);
            break;
          case '>=':
            left = toNumber(left) >= toNumber(right);
            break;
          case '<=':
            left = toNumber(left) <= toNumber(right);
            break;
        }
      }
      return left;
    };

    const out = parseExpression();
    if (peek().type !== 'eof') {
      throw new Error(`多余的内容: "${peek().value}"`);
    }

    if (typeof out === 'number') {
      if (!Number.isFinite(out)) return { value: 0 };
      const rounded = Number.isInteger(out) ? out : Math.round(out * 100) / 100;
      return { value: rounded };
    }
    if (typeof out === 'boolean') return { value: out ? '是' : '否' };
    if (out === null || out === undefined) return { value: '' };
    return { value: String(out) };
  } catch (err) {
    return {
      value: '#ERR',
      error: err instanceof Error ? err.message : '公式计算失败',
    };
  }
}

export function resolveLookupValue(
  record: TableRecord,
  field: FieldSchema,
  table: DataTable,
  allTables: DataTable[],
  members: TeamMember[]
): CellValue {
  if (!field.lookupRelationFieldId || !field.lookupTargetFieldId) return '';
  const relField = table.fields.find((f) => f.id === field.lookupRelationFieldId);
  if (!relField || relField.type !== 'relation' || !relField.relationTableId) return '';
  const targetTable = allTables.find((t) => t.id === relField.relationTableId);
  if (!targetTable) return '';
  const targetField = targetTable.fields.find((f) => f.id === field.lookupTargetFieldId);
  if (!targetField) return '';

  const linkedIds = record.values[relField.id];
  const ids = Array.isArray(linkedIds) ? (linkedIds as string[]) : [];
  if (ids.length === 0) return field.lookupMode === 'count' ? 0 : '';

  const matched = targetTable.records.filter((r) => ids.includes(r.id));
  const mode = field.lookupMode ?? 'concat';

  if (mode === 'count') return matched.length;

  if (mode === 'sum' || mode === 'avg' || mode === 'max' || mode === 'min') {
    const nums = matched
      .map((r) => r.values[targetField.id])
      .filter((v) => !isEmptyCell(v) && !Number.isNaN(Number(v)))
      .map((v) => Number(v));
    if (nums.length === 0) return 0;
    if (mode === 'sum') return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
    if (mode === 'avg') return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
    if (mode === 'max') return Math.max(...nums);
    return Math.min(...nums);
  }

  return matched
    .map((r) => getDisplayText(r.values[targetField.id], targetField, members))
    .filter(Boolean)
    .join('、');
}

export function deriveTableRecords(
  table: DataTable,
  allTables: DataTable[],
  members: TeamMember[]
): TableRecord[] {
  const hasComputed = table.fields.some(
    (f) =>
      f.type === 'lookup' ||
      f.type === 'formula' ||
      f.type === 'autoNumber' ||
      f.type === 'createdAt' ||
      f.type === 'updatedAt'
  );
  if (!hasComputed) return table.records;

  return table.records.map((rec, idx) => {
    const computedValues: Record<string, CellValue> = { ...rec.values };

    // Pass 0: system fields
    for (const f of table.fields) {
      if (f.type === 'autoNumber') {
        const seq = idx + 1;
        const prefix = f.autoNumberPrefix ?? '';
        const pad = Math.max(0, Math.min(10, Math.round(f.autoNumberPad ?? 0)));
        if (prefix || pad > 0) {
          computedValues[f.id] = `${prefix}${pad > 0 ? String(seq).padStart(pad, '0') : seq}`;
        } else {
          computedValues[f.id] = seq;
        }
      } else if (f.type === 'createdAt') {
        computedValues[f.id] = rec.createdAt;
      } else if (f.type === 'updatedAt') {
        computedValues[f.id] = rec.updatedAt;
      }
    }

    // Pass 1: lookup fields
    for (const f of table.fields) {
      if (f.type === 'lookup') {
        computedValues[f.id] = resolveLookupValue(rec, f, table, allTables, members);
      }
    }

    // Pass 2: formula fields (can reference lookup & system values too!)
    const byName = new Map<string, FieldSchema>();
    for (const f of table.fields) {
      byName.set(f.name, f);
    }

    for (const f of table.fields) {
      if (f.type === 'formula') {
        if (!f.formula) {
          computedValues[f.id] = '';
          continue;
        }
        const res = evaluateFormula(f.formula, (refName) => {
          const refField = byName.get(refName);
          if (!refField) return '';
          if (refField.id === f.id) return 0; // guard direct self-reference
          const raw = computedValues[refField.id];
          if (
            refField.type === 'number' ||
            refField.type === 'progress' ||
            refField.type === 'rating'
          ) {
            return Number(raw) || 0;
          }
          if (refField.type === 'autoNumber') {
            if (typeof raw === 'number') return raw;
            const m = String(raw ?? '').match(/(\d+)$/);
            return m ? Number(m[1]) : 0;
          }
          if (refField.type === 'dateRange' && isDateRange(raw)) {
            return raw.start || '';
          }
          if (refField.type === 'select' || refField.type === 'multiSelect' || refField.type === 'owner') {
            return getDisplayText(raw, refField, members);
          }
          return raw ?? '';
        });
        computedValues[f.id] = res.error ? `#ERR: ${res.error}` : res.value;
      }
    }

    return {
      ...rec,
      values: computedValues,
    };
  });
}

export const FORMULA_SNIPPETS: Array<{ label: string; snippet: string; hint: string }> = [
  { label: 'IF 条件', snippet: 'IF({完成进度}=100, "已完成", "进行中")', hint: '按条件返回不同文本' },
  { label: 'ROUND 取整', snippet: 'ROUND({预估投入}/1000, 1)', hint: '四舍五入保留小数' },
  { label: 'CONCAT 拼接', snippet: 'CONCAT({任务名称}, " - ", {优先级})', hint: '拼接多个字段' },
  { label: 'DATEDIFF 天数', snippet: 'DATEDIFF(TODAY(), {排期区间})', hint: '计算距离今天的天数' },
  { label: 'SUM / AVG', snippet: 'ROUND({预估投入} * ({完成进度}/100), 0)', hint: '数值运算' },
];
