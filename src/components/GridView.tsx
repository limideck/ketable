import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownRight,
  EyeOff,
  GripVertical,
  Group,
  Maximize2,
  MoreHorizontal,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import type {
  AggregationType,
  CellValue,
  DataTable,
  FieldSchema,
  SelectOption,
  TableRecord,
  TableView,
  TeamMember,
} from '../types';
import { AGGREGATION_LABELS, OPTION_COLOR_MAP } from '../types';
import {
  computeAggregation,
  getAllowedAggregations,
  getDisplayText,
  isEmptyCell,
  matchFilter,
} from '../utils/tableEngine';
import { FieldTypeIcon } from './FieldIcon';
import { CellDisplay, CellEditor } from './CellRenderer';

const READONLY_TYPES = new Set<FieldSchema['type']>([
  'formula',
  'lookup',
  'autoNumber',
  'createdAt',
  'updatedAt',
]);

function flattenHierarchy(
  records: TableRecord[],
  collapsedParents: Set<string>
): Array<{ record: TableRecord; depth: number; childCount: number }> {
  const presentIds = new Set(records.map((r) => r.id));
  const childrenMap = new Map<string, TableRecord[]>();
  const roots: TableRecord[] = [];

  for (const r of records) {
    if (r.parentId && presentIds.has(r.parentId) && r.parentId !== r.id) {
      const list = childrenMap.get(r.parentId) ?? [];
      list.push(r);
      childrenMap.set(r.parentId, list);
    } else {
      roots.push(r);
    }
  }

  const out: Array<{ record: TableRecord; depth: number; childCount: number }> = [];
  const visited = new Set<string>();
  const walk = (rec: TableRecord, depth: number) => {
    if (visited.has(rec.id)) return;
    visited.add(rec.id);
    const kids = childrenMap.get(rec.id) ?? [];
    out.push({ record: rec, depth, childCount: kids.length });
    if (kids.length > 0 && !collapsedParents.has(rec.id)) {
      for (const kid of kids) {
        walk(kid, Math.min(depth + 1, 3));
      }
    }
  };
  for (const root of roots) walk(root, 0);
  return out;
}

function addDaysISO(iso: string, delta: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + delta);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function computeAutofillValue(
  sourceVal: CellValue,
  field: FieldSchema,
  stepDelta: number
): CellValue {
  if (stepDelta === 0) return sourceVal;
  if (field.type === 'date' && typeof sourceVal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sourceVal)) {
    return addDaysISO(sourceVal, stepDelta);
  }
  if (typeof sourceVal === 'string' && field.type === 'text') {
    const match = sourceVal.match(/^(.*?)(\d+)(\D*)$/);
    if (match) {
      const [, prefix, numStr, suffix] = match;
      const nextNum = Math.max(0, Number(numStr) + stepDelta);
      const padded =
        numStr.length > 1 && numStr.startsWith('0')
          ? String(nextNum).padStart(numStr.length, '0')
          : String(nextNum);
      return `${prefix}${padded}${suffix}`;
    }
  }
  if (Array.isArray(sourceVal)) {
    return structuredClone(sourceVal);
  }
  return sourceVal;
}

function parseTSVValue(
  rawText: string,
  field: FieldSchema,
  members: TeamMember[]
): CellValue {
  const trimmed = rawText.trim();
  if (!trimmed) {
    if (field.type === 'checkbox') return false;
    if (field.type === 'multiSelect') return [];
    if (field.type === 'number' || field.type === 'rating' || field.type === 'progress') return null;
    return '';
  }
  if (field.type === 'number') {
    const n = Number(trimmed.replace(/[,¥%\s]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  if (field.type === 'rating') {
    const n = Number(trimmed);
    return Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0;
  }
  if (field.type === 'progress') {
    const n = Number(trimmed.replace(/%/g, ''));
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
  }
  if (field.type === 'checkbox') {
    const lower = trimmed.toLowerCase();
    return lower === 'true' || lower === '1' || lower === '是' || lower === '✓' || lower === 'yes';
  }
  if (field.type === 'select') {
    const opt = field.options?.find((o) => o.label === trimmed || o.id === trimmed);
    return opt ? opt.id : null;
  }
  if (field.type === 'multiSelect') {
    const parts = trimmed.split(/[,，、;；]/).map((s) => s.trim()).filter(Boolean);
    return parts
      .map((p) => field.options?.find((o) => o.label === p || o.id === p)?.id)
      .filter((x): x is string => Boolean(x));
  }
  if (field.type === 'owner') {
    const mem = members.find((m) => m.name === trimmed || m.id === trimmed);
    return mem ? mem.id : null;
  }
  if (field.type === 'date') {
    const m = trimmed.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    return trimmed.slice(0, 10);
  }
  return trimmed;
}

const VIRTUAL_THRESHOLD = 60;
const VIRTUAL_OVERSCAN = 10;

const BATCH_EXCLUDED_TYPES = new Set<FieldSchema['type']>([
  'formula',
  'lookup',
  'autoNumber',
  'createdAt',
  'updatedAt',
  'attachment',
  'ai',
  'dateRange',
  'relation',
]);

interface GridViewProps {
  fields: FieldSchema[];
  visibleFields: FieldSchema[];
  records: TableRecord[];
  view: TableView;
  members: TeamMember[];
  allTables: DataTable[];
  selectedRecordIds: Set<string>;
  aiLoadingKeys?: Set<string>;
  onTriggerAI?: (recordId: string, field: FieldSchema) => void;
  onToggleSelectRecord: (id: string) => void;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => void;
  onBatchUpdateCells?: (
    updates: Array<{ recordId: string; fieldId: string; value: CellValue }>
  ) => void;
  onAddRecord: (preset?: Record<string, CellValue>) => void;
  onDeleteRecords: (ids: string[]) => void;
  onDuplicateRecords: (ids: string[]) => void;
  onOpenDetail: (recordId: string) => void;
  onResizeField: (fieldId: string, width: number) => void;
  onReorderFields: (sourceId: string, targetId: string) => void;
  onReorderRecords?: (sourceId: string, targetId: string) => void;
  onAddSubtask?: (parentId: string) => void;
  onOpenAddField: () => void;
  onOpenEditField: (field: FieldSchema) => void;
  onDeleteField: (fieldId: string) => void;
  onHideField: (fieldId: string) => void;
  onSortByField: (fieldId: string, dir: 'asc' | 'desc') => void;
  onGroupByField: (fieldId: string | null) => void;
  onChangeAggregation: (fieldId: string, agg: AggregationType) => void;
  onAddOption: (fieldId: string, option: SelectOption) => void;
  onBatchUpdateStatus?: (ids: string[], fieldId: string, value: CellValue) => void;
  onAppendFilledRecords?: (rows: Array<Record<string, CellValue>>) => void;
  onInsertRecordRelative?: (anchorRecordId: string, position: 'above' | 'below') => void;
}

const INDEX_COL_WIDTH = 76;

export function GridView({
  fields,
  visibleFields,
  records,
  view,
  members,
  allTables,
  selectedRecordIds,
  aiLoadingKeys,
  onTriggerAI,
  onToggleSelectRecord,
  onToggleSelectAll,
  onClearSelection,
  onUpdateCell,
  onBatchUpdateCells,
  onAddRecord,
  onDeleteRecords,
  onDuplicateRecords,
  onOpenDetail,
  onResizeField,
  onReorderFields,
  onReorderRecords,
  onAddSubtask,
  onOpenAddField,
  onOpenEditField,
  onDeleteField,
  onHideField,
  onSortByField,
  onGroupByField,
  onChangeAggregation,
  onAddOption,
  onBatchUpdateStatus,
  onAppendFilledRecords,
  onInsertRecordRelative,
}: GridViewProps) {
  const [activeCell, setActiveCell] = useState<{ recordId: string; fieldId: string } | null>(null);
  const [editingCell, setEditingCell] = useState<{ recordId: string; fieldId: string } | null>(null);
  const [headerMenuFieldId, setHeaderMenuFieldId] = useState<string | null>(null);
  const [aggMenuFieldId, setAggMenuFieldId] = useState<string | null>(null);
  const [dragColId, setDragColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [dragOverRowId, setDragOverRowId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [collapsedParents, setCollapsedParents] = useState<Set<string>>(new Set());
  const [batchEditOpen, setBatchEditOpen] = useState(false);
  const [batchFieldId, setBatchFieldId] = useState<string>('');
  const [batchInputValue, setBatchInputValue] = useState<string>('');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    recordId: string;
    fieldId: string;
    rowIdx: number;
  } | null>(null);
  const [mobileCardMode, setMobileCardMode] = useState(false);

  // Multi-cell range selection (flat / ungrouped mode)
  const [rangeAnchor, setRangeAnchor] = useState<{ rowIdx: number; colIdx: number } | null>(null);
  const [rangeFocus, setRangeFocus] = useState<{ rowIdx: number; colIdx: number } | null>(null);
  const isSelectingRangeRef = useRef(false);

  // Excel Fill Handle drag state
  const [fillDrag, setFillDrag] = useState<{
    fieldId: string;
    sourceRowIdx: number;
    currentRowIdx: number;
    extraAppendCount: number;
  } | null>(null);
  const fillDragRef = useRef<{
    fieldId: string;
    sourceRowIdx: number;
    currentRowIdx: number;
    extraAppendCount: number;
  } | null>(null);

  // Virtual scroll state
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(640);
  const [copyToast, setCopyToast] = useState<string | null>(null);

  const toggleParentCollapse = (id: string) => {
    setCollapsedParents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const conditionalFormats = view.conditionalFormats ?? [];
  const fieldById = useMemo(() => new Map(fields.map((f) => [f.id, f])), [fields]);

  const getRowHighlightBg = (rec: TableRecord): string => {
    for (const rule of conditionalFormats) {
      if (rule.scope !== 'row') continue;
      if (matchFilter(rec, rule, fieldById.get(rule.fieldId), members, allTables)) {
        return OPTION_COLOR_MAP[rule.bgColor]?.bg ?? '';
      }
    }
    return '';
  };

  const getCellHighlightBg = (rec: TableRecord, fieldId: string): string => {
    for (const rule of conditionalFormats) {
      if (rule.scope !== 'cell' || rule.fieldId !== fieldId) continue;
      if (matchFilter(rec, rule, fieldById.get(rule.fieldId), members, allTables)) {
        return OPTION_COLOR_MAP[rule.bgColor]?.bg ?? '';
      }
    }
    return '';
  };

  const resizeStateRef = useRef<{
    fieldId: string;
    startX: number;
    startWidth: number;
  } | null>(null);

  const rowHeightPx =
    view.rowHeight === 'compact' ? 36 : view.rowHeight === 'tall' ? 68 : 44;

  const primaryField = visibleFields[0];
  const groupField = view.groupByFieldId
    ? fields.find((f) => f.id === view.groupByFieldId)
    : undefined;

  const flatRows = useMemo(
    () => (groupField ? [] : flattenHierarchy(records, collapsedParents)),
    [groupField, records, collapsedParents]
  );

  const isVirtualized = !groupField && flatRows.length > VIRTUAL_THRESHOLD;
  const virtualStart = isVirtualized
    ? Math.max(0, Math.floor(scrollTop / rowHeightPx) - VIRTUAL_OVERSCAN)
    : 0;
  const virtualEnd = isVirtualized
    ? Math.min(
        flatRows.length,
        Math.ceil((scrollTop + viewportHeight) / rowHeightPx) + VIRTUAL_OVERSCAN
      )
    : flatRows.length;

  const applyBatchUpdates = (
    updates: Array<{ recordId: string; fieldId: string; value: CellValue }>
  ) => {
    if (updates.length === 0) return;
    if (onBatchUpdateCells) {
      onBatchUpdateCells(updates);
    } else {
      for (const u of updates) onUpdateCell(u.recordId, u.fieldId, u.value);
    }
  };

  const selectionBounds = useMemo(() => {
    if (!rangeAnchor || !rangeFocus || groupField) return null;
    return {
      minR: Math.min(rangeAnchor.rowIdx, rangeFocus.rowIdx),
      maxR: Math.max(rangeAnchor.rowIdx, rangeFocus.rowIdx),
      minC: Math.min(rangeAnchor.colIdx, rangeFocus.colIdx),
      maxC: Math.max(rangeAnchor.colIdx, rangeFocus.colIdx),
    };
  }, [rangeAnchor, rangeFocus, groupField]);

  const showTransientHint = (msg: string) => {
    setCopyToast(msg);
    window.setTimeout(() => {
      setCopyToast((prev) => (prev === msg ? null : prev));
    }, 1600);
  };

  const getValidationError = (record: TableRecord, field: FieldSchema): string | null => {
    const rule = field.validation;
    if (!rule) return null;
    const val = record.values[field.id];
    const empty = isEmptyCell(val);
    if (rule.required && empty) return `${field.name} 为必填字段`;
    if (!empty && (field.type === 'number' || field.type === 'progress' || field.type === 'rating')) {
      const n = Number(val);
      if (Number.isFinite(n)) {
        if (typeof rule.min === 'number' && n < rule.min) return `${field.name} 不能小于 ${rule.min}`;
        if (typeof rule.max === 'number' && n > rule.max) return `${field.name} 不能大于 ${rule.max}`;
      }
    }
    if (rule.unique && !empty) {
      const key = getDisplayText(val, field, members, allTables);
      const dupCount = records.reduce((acc, r) => {
        const other = r.values[field.id];
        if (isEmptyCell(other)) return acc;
        return getDisplayText(other, field, members, allTables) === key ? acc + 1 : acc;
      }, 0);
      if (dupCount > 1) return `${field.name} 存在重复值「${key}」`;
    }
    return null;
  };

  const startFillHandleDrag = (
    e: React.MouseEvent,
    field: FieldSchema,
    sourceRowIdx: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (READONLY_TYPES.has(field.type) || groupField) return;
    const initial = { fieldId: field.id, sourceRowIdx, currentRowIdx: sourceRowIdx, extraAppendCount: 0 };
    fillDragRef.current = initial;
    setFillDrag(initial);

    const onMove = (ev: MouseEvent) => {
      if (!fillDragRef.current) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const rowEl = el?.closest('[data-grid-row]') as HTMLElement | null;
      if (rowEl && rowEl.dataset.gridRow !== undefined) {
        const nextIdx = Number(rowEl.dataset.gridRow);
        if (Number.isInteger(nextIdx) && nextIdx >= 0 && nextIdx < flatRows.length) {
          const updated = { ...fillDragRef.current, currentRowIdx: nextIdx, extraAppendCount: 0 };
          fillDragRef.current = updated;
          setFillDrag(updated);
        }
      } else if (onAppendFilledRecords && flatRows.length > 0) {
        const lastRowEl = document.querySelector(
          `[data-grid-row="${flatRows.length - 1}"]`
        ) as HTMLElement | null;
        if (lastRowEl) {
          const rect = lastRowEl.getBoundingClientRect();
          if (ev.clientY > rect.bottom + 8) {
            const extra = Math.min(20, Math.max(1, Math.floor((ev.clientY - rect.bottom) / rowHeightPx)));
            const updated = {
              ...fillDragRef.current,
              currentRowIdx: flatRows.length - 1,
              extraAppendCount: extra,
            };
            fillDragRef.current = updated;
            setFillDrag(updated);
          }
        }
      }
    };

    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      const fd = fillDragRef.current;
      fillDragRef.current = null;
      setFillDrag(null);
      if (!fd) return;
      if (fd.currentRowIdx === fd.sourceRowIdx && fd.extraAppendCount === 0) return;

      const srcRow = flatRows[fd.sourceRowIdx]?.record;
      const targetField = fieldById.get(fd.fieldId);
      if (!srcRow || !targetField) return;
      const srcVal = srcRow.values[targetField.id];
      const updates: Array<{ recordId: string; fieldId: string; value: CellValue }> = [];

      if (fd.currentRowIdx !== fd.sourceRowIdx) {
        const step = fd.currentRowIdx > fd.sourceRowIdx ? 1 : -1;
        for (
          let r = fd.sourceRowIdx + step;
          step > 0 ? r <= fd.currentRowIdx : r >= fd.currentRowIdx;
          r += step
        ) {
          const targetRec = flatRows[r]?.record;
          if (!targetRec) continue;
          const delta = r - fd.sourceRowIdx;
          updates.push({
            recordId: targetRec.id,
            fieldId: targetField.id,
            value: computeAutofillValue(srcVal, targetField, delta),
          });
        }
      }
      if (updates.length > 0) {
        applyBatchUpdates(updates);
        const colIdx = visibleFields.findIndex((f) => f.id === targetField.id);
        if (colIdx >= 0) {
          setRangeAnchor({ rowIdx: fd.sourceRowIdx, colIdx });
          setRangeFocus({ rowIdx: fd.currentRowIdx, colIdx });
        }
      }

      if (fd.extraAppendCount > 0 && onAppendFilledRecords) {
        const newRows: Array<Record<string, CellValue>> = [];
        for (let k = 1; k <= fd.extraAppendCount; k++) {
          const delta = flatRows.length - 1 - fd.sourceRowIdx + k;
          newRows.push({
            [targetField.id]: computeAutofillValue(srcVal, targetField, delta),
          });
        }
        onAppendFilledRecords(newRows);
        showTransientHint(`已填充 ${updates.length} 格并新增 ${newRows.length} 行`);
      } else if (updates.length > 0) {
        showTransientHint(`已自动填充 ${updates.length} 个单元格`);
      }
    };

    document.body.style.cursor = 'crosshair';
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const handleRangeCopy = async () => {
    if (!selectionBounds) {
      if (!activeCell) return;
      const rec = records.find((r) => r.id === activeCell.recordId);
      const fld = fieldById.get(activeCell.fieldId);
      if (!rec || !fld) return;
      const text = getDisplayText(rec.values[fld.id], fld, members, allTables);
      await navigator.clipboard?.writeText(text).catch(() => {});
      showTransientHint('已复制单元格内容');
      return;
    }
    const lines: string[] = [];
    for (let r = selectionBounds.minR; r <= selectionBounds.maxR; r++) {
      const rec = flatRows[r]?.record;
      if (!rec) continue;
      const cols: string[] = [];
      for (let c = selectionBounds.minC; c <= selectionBounds.maxC; c++) {
        const fld = visibleFields[c];
        if (!fld) continue;
        cols.push(
          getDisplayText(rec.values[fld.id], fld, members, allTables).replace(/[\t\r\n]+/g, ' ')
        );
      }
      lines.push(cols.join('\t'));
    }
    if (lines.length > 0) {
      await navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
      showTransientHint(`已复制 ${lines.length} 行数据`);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (editingCell || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (groupField || !activeCell) return;
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;

    const startRowIdx = selectionBounds
      ? selectionBounds.minR
      : flatRows.findIndex((x) => x.record.id === activeCell.recordId);
    const startColIdx = selectionBounds
      ? selectionBounds.minC
      : visibleFields.findIndex((f) => f.id === activeCell.fieldId);
    if (startRowIdx < 0 || startColIdx < 0) return;

    e.preventDefault();
    const matrix = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((line, idx, arr) => !(idx === arr.length - 1 && line === ''))
      .map((line) => line.split('\t'));

    const updates: Array<{ recordId: string; fieldId: string; value: CellValue }> = [];
    for (let dr = 0; dr < matrix.length; dr++) {
      const targetRow = flatRows[startRowIdx + dr]?.record;
      if (!targetRow) break;
      for (let dc = 0; dc < matrix[dr].length; dc++) {
        const targetField = visibleFields[startColIdx + dc];
        if (!targetField || READONLY_TYPES.has(targetField.type)) continue;
        updates.push({
          recordId: targetRow.id,
          fieldId: targetField.id,
          value: parseTSVValue(matrix[dr][dc], targetField, members),
        });
      }
    }
    if (updates.length > 0) {
      applyBatchUpdates(updates);
      showTransientHint(`已粘贴填充 ${updates.length} 个单元格`);
    }
  };

  const handleClearSelectionCells = () => {
    if (groupField) return;
    const updates: Array<{ recordId: string; fieldId: string; value: CellValue }> = [];
    if (selectionBounds) {
      for (let r = selectionBounds.minR; r <= selectionBounds.maxR; r++) {
        const rec = flatRows[r]?.record;
        if (!rec) continue;
        for (let c = selectionBounds.minC; c <= selectionBounds.maxC; c++) {
          const fld = visibleFields[c];
          if (!fld || READONLY_TYPES.has(fld.type)) continue;
          updates.push({
            recordId: rec.id,
            fieldId: fld.id,
            value: fld.type === 'checkbox' ? false : fld.type === 'multiSelect' ? [] : fld.type === 'number' || fld.type === 'rating' || fld.type === 'progress' ? null : '',
          });
        }
      }
    } else if (activeCell) {
      const fld = fieldById.get(activeCell.fieldId);
      if (fld && !READONLY_TYPES.has(fld.type)) {
        updates.push({
          recordId: activeCell.recordId,
          fieldId: fld.id,
          value: fld.type === 'checkbox' ? false : fld.type === 'multiSelect' ? [] : fld.type === 'number' || fld.type === 'rating' || fld.type === 'progress' ? null : '',
        });
      }
    }
    if (updates.length > 0) applyBatchUpdates(updates);
  };

  const groupedSections = useMemo(() => {
    if (!groupField) {
      return [{ key: '__all__', label: '', colorDot: '', records, presetValue: undefined as CellValue }];
    }

    const buckets = new Map<string, { label: string; colorDot: string; records: TableRecord[]; presetValue: CellValue }>();

    if (groupField.type === 'select' && groupField.options) {
      for (const opt of groupField.options) {
        buckets.set(opt.id, {
          label: opt.label,
          colorDot: OPTION_COLOR_MAP[opt.color]?.dot ?? 'bg-[#86909C]',
          records: [],
          presetValue: opt.id,
        });
      }
    }

    const emptyRecords: TableRecord[] = [];

    for (const rec of records) {
      const val = rec.values[groupField.id];
      if (isEmptyCell(val)) {
        emptyRecords.push(rec);
        continue;
      }

      if (groupField.type === 'select') {
        const key = String(val);
        if (!buckets.has(key)) {
          const opt = groupField.options?.find((o) => o.id === key);
          buckets.set(key, {
            label: opt?.label ?? key,
            colorDot: opt ? OPTION_COLOR_MAP[opt.color]?.dot : 'bg-[#86909C]',
            records: [],
            presetValue: key,
          });
        }
        buckets.get(key)!.records.push(rec);
      } else if (groupField.type === 'owner') {
        const key = String(val);
        const mem = members.find((m) => m.id === key);
        if (!buckets.has(key)) {
          buckets.set(key, {
            label: mem?.name ?? key,
            colorDot: '',
            records: [],
            presetValue: key,
          });
        }
        buckets.get(key)!.records.push(rec);
      } else if (groupField.type === 'checkbox') {
        const key = val ? 'checked' : 'unchecked';
        if (!buckets.has(key)) {
          buckets.set(key, {
            label: val ? '已勾选' : '未勾选',
            colorDot: val ? 'bg-[#1FA862]' : 'bg-[#86909C]',
            records: [],
            presetValue: Boolean(val),
          });
        }
        buckets.get(key)!.records.push(rec);
      } else {
        const key = String(val);
        if (!buckets.has(key)) {
          buckets.set(key, {
            label: key,
            colorDot: 'bg-[#86909C]',
            records: [],
            presetValue: key,
          });
        }
        buckets.get(key)!.records.push(rec);
      }
    }

    const list = Array.from(buckets.entries()).map(([key, data]) => ({
      key,
      ...data,
    }));

    if (emptyRecords.length > 0) {
      list.push({
        key: '__empty__',
        label: '未分组 / 为空',
        colorDot: 'bg-[#C9CDD4]',
        records: emptyRecords,
        presetValue: null,
      });
    }

    return list;
  }, [groupField, records, members]);

  const startResize = (e: React.MouseEvent, field: FieldSchema) => {
    e.preventDefault();
    e.stopPropagation();
    resizeStateRef.current = {
      fieldId: field.id,
      startX: e.clientX,
      startWidth: field.width,
    };

    const onMove = (ev: MouseEvent) => {
      if (!resizeStateRef.current) return;
      const delta = ev.clientX - resizeStateRef.current.startX;
      const nextWidth = Math.max(80, Math.min(600, resizeStateRef.current.startWidth + delta));
      onResizeField(resizeStateRef.current.fieldId, nextWidth);
    };

    const onUp = () => {
      resizeStateRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
    };

    document.body.style.cursor = 'col-resize';
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const allSelected =
    records.length > 0 && records.every((r) => selectedRecordIds.has(r.id));

  const editableBatchFields = useMemo(
    () => fields.filter((f) => !BATCH_EXCLUDED_TYPES.has(f.type)),
    [fields]
  );
  const activeBatchField =
    editableBatchFields.find((f) => f.id === batchFieldId) ??
    editableBatchFields.find((f) => f.type === 'select') ??
    editableBatchFields[0];

  const handleCellKeyDown = (
    e: React.KeyboardEvent,
    recordIdx: number,
    fieldIdx: number,
    record: TableRecord,
    field: FieldSchema
  ) => {
    if (editingCell) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      void handleRangeCopy();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (!groupField && recordIdx > 0 && !READONLY_TYPES.has(field.type)) {
        const above = flatRows[recordIdx - 1]?.record;
        if (above) {
          onUpdateCell(record.id, field.id, structuredClone(above.values[field.id]));
          showTransientHint('已从上方单元格向下填充');
          return;
        }
      }
      onDuplicateRecords([record.id]);
      showTransientHint('已向下复制当前记录');
      return;
    }

    if (e.key === 'Escape') {
      setRangeAnchor(null);
      setRangeFocus(null);
      setContextMenu(null);
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      handleClearSelectionCells();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (READONLY_TYPES.has(field.type)) return;
      if (field.type === 'checkbox') {
        onUpdateCell(record.id, field.id, !record.values[field.id]);
      } else {
        setEditingCell({ recordId: record.id, fieldId: field.id });
      }
      return;
    }

    // Direct typing enters edit mode on editable text-like cells
    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key.length === 1 &&
      !READONLY_TYPES.has(field.type) &&
      (field.type === 'text' || field.type === 'number' || field.type === 'url' || field.type === 'email' || field.type === 'phone')
    ) {
      e.preventDefault();
      onUpdateCell(
        record.id,
        field.id,
        field.type === 'number' ? (/\d|-/.test(e.key) ? Number(e.key) || 0 : null) : e.key
      );
      setEditingCell({ recordId: record.id, fieldId: field.id });
      return;
    }

    if (e.key === 'ArrowRight' || e.key === 'Tab') {
      if (fieldIdx < visibleFields.length - 1) {
        e.preventDefault();
        setActiveCell({ recordId: record.id, fieldId: visibleFields[fieldIdx + 1].id });
        setRangeAnchor({ rowIdx: recordIdx, colIdx: fieldIdx + 1 });
        setRangeFocus({ rowIdx: recordIdx, colIdx: fieldIdx + 1 });
      }
    } else if (e.key === 'ArrowLeft') {
      if (fieldIdx > 0) {
        e.preventDefault();
        setActiveCell({ recordId: record.id, fieldId: visibleFields[fieldIdx - 1].id });
        setRangeAnchor({ rowIdx: recordIdx, colIdx: fieldIdx - 1 });
        setRangeFocus({ rowIdx: recordIdx, colIdx: fieldIdx - 1 });
      }
    } else if (e.key === 'ArrowDown') {
      const targetList = groupField ? records : flatRows.map((x) => x.record);
      if (recordIdx < targetList.length - 1) {
        e.preventDefault();
        setActiveCell({ recordId: targetList[recordIdx + 1].id, fieldId: field.id });
        setRangeAnchor({ rowIdx: recordIdx + 1, colIdx: fieldIdx });
        setRangeFocus({ rowIdx: recordIdx + 1, colIdx: fieldIdx });
      }
    } else if (e.key === 'ArrowUp') {
      const targetList = groupField ? records : flatRows.map((x) => x.record);
      if (recordIdx > 0) {
        e.preventDefault();
        setActiveCell({ recordId: targetList[recordIdx - 1].id, fieldId: field.id });
        setRangeAnchor({ rowIdx: recordIdx - 1, colIdx: fieldIdx });
        setRangeFocus({ rowIdx: recordIdx - 1, colIdx: fieldIdx });
      }
    }
  };

  const totalContentWidth =
    INDEX_COL_WIDTH + visibleFields.reduce((acc, f) => acc + f.width, 0) + 44;

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  let globalRowIndex = 0;

  return (
    <div
      className="relative flex-1 flex flex-col min-h-0 bg-white overflow-hidden"
      onPaste={handlePaste}
      onMouseUp={() => {
        isSelectingRangeRef.current = false;
      }}
      onClick={() => {
        setHeaderMenuFieldId(null);
        setAggMenuFieldId(null);
        setContextMenu(null);
      }}
    >
      {/* Mobile card / table switcher */}
      <div className="md:hidden flex items-center justify-between px-3 py-1.5 bg-[#FAFBFD] border-b border-[#EBEDF0] text-[12px]">
        <span className="text-[#646A73] font-mono tabular-nums">共 {records.length} 条记录</span>
        <div className="inline-flex rounded-md border border-[#DEE0E3] bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setMobileCardMode(false)}
            className={`px-2.5 py-1 ${!mobileCardMode ? 'bg-[#EBF2FF] text-[#245BDB] font-medium' : 'text-[#646A73]'}`}
          >
            表格
          </button>
          <button
            type="button"
            onClick={() => setMobileCardMode(true)}
            className={`px-2.5 py-1 ${mobileCardMode ? 'bg-[#EBF2FF] text-[#245BDB] font-medium' : 'text-[#646A73]'}`}
          >
            卡片
          </button>
        </div>
      </div>

      {mobileCardMode && (
        <div className="md:hidden flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#F5F6F7]">
          {records.map((rec) => {
            const titleVal = primaryField
              ? getDisplayText(rec.values[primaryField.id], primaryField, members, allTables)
              : rec.id;
            return (
              <div
                key={rec.id}
                onClick={() => onOpenDetail(rec.id)}
                className="p-3.5 rounded-lg bg-white border border-[#DEE0E3] shadow-xs space-y-2 active:bg-[#F5F6F7]"
              >
                <div className="text-[14px] font-semibold text-[#1F2329] truncate">
                  {titleVal || '无标题记录'}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {visibleFields
                    .filter((f) => f.id !== primaryField?.id)
                    .slice(0, 6)
                    .map((f) => (
                      <div key={f.id} className="min-w-0">
                        <div className="text-[11px] text-[#8F959E] truncate">{f.name}</div>
                        <div className="text-[12.5px] text-[#1F2329] truncate">
                          <CellDisplay
                            field={f}
                            value={rec.values[f.id]}
                            members={members}
                            allTables={allTables}
                            compact
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => onAddRecord()}
            className="w-full py-2.5 rounded-lg border border-dashed border-[#C9CDD4] bg-white text-[13px] font-medium text-[#3370FF]"
          >
            + 添加新记录
          </button>
        </div>
      )}

      {/* Scrollable grid canvas */}
      <div
        ref={scrollContainerRef}
        className={mobileCardMode ? 'hidden md:block flex-1 overflow-auto relative' : 'flex-1 overflow-auto relative'}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (!groupField && flatRows.length > VIRTUAL_THRESHOLD) {
            setScrollTop(el.scrollTop);
            if (el.clientHeight > 0 && el.clientHeight !== viewportHeight) {
              setViewportHeight(el.clientHeight);
            }
          }
        }}
      >
        <div style={{ minWidth: totalContentWidth }} className="flex flex-col min-h-full">
          {/* Header Row */}
          <div className="sticky top-0 z-30 flex items-stretch bg-[#F7F8FA] border-b border-[#DEE0E3] select-none h-[36px]">
            {/* Sticky Index + Select All Cell */}
            <div
              style={{ width: INDEX_COL_WIDTH }}
              className="sticky left-0 z-40 shrink-0 bg-[#F7F8FA] border-r border-[#EBEDF0] flex items-center justify-center"
            >
              <input
                type="checkbox"
                checked={allSelected}
                onChange={onToggleSelectAll}
                className="w-3.5 h-3.5 accent-[#3370FF] cursor-pointer rounded"
                aria-label="全选记录"
              />
            </div>

            {visibleFields.map((field, idx) => {
              const isFrozen = view.freezeFirstCol && idx === 0;
              const sortRule = view.sorts.find((s) => s.fieldId === field.id);
              const isMenuOpen = headerMenuFieldId === field.id;
              const isDragTarget = dragOverColId === field.id && dragColId !== field.id;

              return (
                <div
                  key={field.id}
                  draggable={!isFrozen}
                  onDragStart={() => setDragColId(field.id)}
                  onDragOver={(e) => {
                    if (!dragColId || dragColId === field.id) return;
                    e.preventDefault();
                    setDragOverColId(field.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverColId === field.id) setDragOverColId(null);
                  }}
                  onDrop={() => {
                    if (dragColId && dragColId !== field.id) {
                      onReorderFields(dragColId, field.id);
                    }
                    setDragColId(null);
                    setDragOverColId(null);
                  }}
                  onDragEnd={() => {
                    setDragColId(null);
                    setDragOverColId(null);
                  }}
                  style={{
                    width: field.width,
                    left: isFrozen ? INDEX_COL_WIDTH : undefined,
                  }}
                  className={`group relative shrink-0 flex items-center px-2.5 gap-1.5 border-r border-[#EBEDF0] hover:bg-[#EFF0F2] transition-colors ${
                    isFrozen
                      ? 'sticky z-30 bg-[#F7F8FA] shadow-[2px_0_4px_-2px_rgba(31,35,41,0.08)]'
                      : ''
                  } ${isDragTarget ? 'bg-[#EBF2FF] border-l-2 border-l-[#3370FF]' : ''}`}
                >
                  <FieldTypeIcon type={field.type} />
                  <span className="flex-1 text-[12.5px] font-medium text-[#1F2329] truncate">
                    {field.name}
                  </span>
                  {sortRule && (
                    <span className="text-[#3370FF] shrink-0">
                      {sortRule.direction === 'asc' ? (
                        <ArrowUp className="w-3 h-3" />
                      ) : (
                        <ArrowDown className="w-3 h-3" />
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHeaderMenuFieldId(isMenuOpen ? null : field.id);
                    }}
                    className={`p-0.5 rounded hover:bg-[#DEE0E3] text-[#646A73] transition-opacity ${
                      isMenuOpen ? 'opacity-100 bg-[#DEE0E3]' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    aria-label={`${field.name} 列菜单`}
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>

                  {/* Resize handle */}
                  <div
                    onMouseDown={(e) => startResize(e, field)}
                    className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#3370FF]/60 transition-colors z-10"
                    title="拖拽调整列宽"
                  />

                  {/* Column Header Dropdown Menu */}
                  {isMenuOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-[calc(100%+2px)] z-50 w-44 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_6px_20px_rgba(31,35,41,0.12)] py-1 text-[13px] animate-fade-in-scale"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuFieldId(null);
                          onOpenEditField(field);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#F5F6F7] text-[#1F2329]"
                      >
                        <Settings2 className="w-3.5 h-3.5 text-[#646A73]" />
                        编辑字段
                      </button>
                      <div className="my-1 border-t border-[#EBEDF0]" />
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuFieldId(null);
                          onSortByField(field.id, 'asc');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#F5F6F7] text-[#1F2329]"
                      >
                        <ArrowUp className="w-3.5 h-3.5 text-[#646A73]" />
                        升序排列
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuFieldId(null);
                          onSortByField(field.id, 'desc');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#F5F6F7] text-[#1F2329]"
                      >
                        <ArrowDown className="w-3.5 h-3.5 text-[#646A73]" />
                        降序排列
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuFieldId(null);
                          onGroupByField(
                            view.groupByFieldId === field.id ? null : field.id
                          );
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#F5F6F7] text-[#1F2329]"
                      >
                        <Group className="w-3.5 h-3.5 text-[#646A73]" />
                        {view.groupByFieldId === field.id ? '取消分组' : '按此字段分组'}
                      </button>
                      {!field.isPrimary && (
                        <>
                          <div className="my-1 border-t border-[#EBEDF0]" />
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderMenuFieldId(null);
                              onHideField(field.id);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#F5F6F7] text-[#1F2329]"
                          >
                            <EyeOff className="w-3.5 h-3.5 text-[#646A73]" />
                            隐藏字段
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderMenuFieldId(null);
                              onDeleteField(field.id);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[#FEECEC] text-[#C02E2E]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            删除字段
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Add Column Header Button */}
            <button
              type="button"
              onClick={onOpenAddField}
              title="添加字段"
              className="w-[44px] shrink-0 flex items-center justify-center border-r border-[#EBEDF0] text-[#646A73] hover:bg-[#EFF0F2] hover:text-[#3370FF] transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Data Body Rows */}
          <div className="flex-1">
            {records.length === 0 ? (
              <div className="py-16 text-center sticky left-0 max-w-md mx-auto">
                <p className="text-[14px] font-medium text-[#1F2329]">
                  当前筛选条件下暂无记录
                </p>
                <p className="mt-1 text-[12.5px] text-[#8F959E]">
                  可以清空搜索或筛选条件，或直接添加一条新记录。
                </p>
                <button
                  type="button"
                  onClick={() => onAddRecord()}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加新记录
                </button>
              </div>
            ) : (
              groupedSections.map((section) => {
                const isCollapsed = collapsedGroups.has(section.key);
                return (
                  <div key={section.key}>
                    {groupField && (
                      <div className="flex items-center gap-2 px-3 h-[38px] bg-[#F7F8FA] border-b border-[#EBEDF0] sticky left-0">
                        <button
                          type="button"
                          onClick={() => toggleGroupCollapse(section.key)}
                          className="p-0.5 rounded hover:bg-[#EBEDF0] text-[#646A73]"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                        {section.colorDot && (
                          <span className={`w-2 h-2 rounded-full ${section.colorDot}`} />
                        )}
                        <span className="text-[12.5px] font-semibold text-[#1F2329]">
                          {section.label}
                        </span>
                        <span className="text-[12px] font-mono text-[#8F959E] tabular-nums">
                          {section.records.length}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onAddRecord(
                              section.presetValue !== undefined
                                ? { [groupField.id]: section.presetValue }
                                : undefined
                            )
                          }
                          className="ml-2 inline-flex items-center gap-1 text-[12px] text-[#646A73] hover:text-[#3370FF] transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                          在此分组添加
                        </button>
                      </div>
                    )}

                    {!isCollapsed && (
                      <>
                        {isVirtualized && virtualStart > 0 && (
                          <div style={{ height: virtualStart * rowHeightPx }} />
                        )}
                        {(groupField
                          ? section.records.map((r, i) => ({
                              record: r,
                              depth: 0,
                              childCount: 0,
                              flatIdx: i,
                            }))
                          : flatRows.slice(virtualStart, virtualEnd).map((item, i) => ({
                              ...item,
                              flatIdx: virtualStart + i,
                            }))
                        ).map(({ record, depth, childCount, flatIdx }) => {
                          const currentRowIdx = groupField ? globalRowIndex++ : flatIdx;
                          const isSelected = selectedRecordIds.has(record.id);
                          const rowBg = getRowHighlightBg(record);
                          const canDragRow = Boolean(onReorderRecords) && !groupField && view.sorts.length === 0;
                          const isRowDragOver = dragOverRowId === record.id && dragRowId !== record.id;

                          return (
                            <div
                              key={record.id}
                              data-grid-row={groupField ? undefined : flatIdx}
                              draggable={canDragRow && !fillDrag}
                              onDragStart={(e) => {
                                if (!canDragRow || fillDrag) return;
                                setDragRowId(record.id);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                            onDragOver={(e) => {
                              if (!dragRowId || dragRowId === record.id) return;
                              e.preventDefault();
                              setDragOverRowId(record.id);
                            }}
                            onDragLeave={() => {
                              if (dragOverRowId === record.id) setDragOverRowId(null);
                            }}
                            onDrop={() => {
                              if (dragRowId && dragRowId !== record.id && onReorderRecords) {
                                onReorderRecords(dragRowId, record.id);
                              }
                              setDragRowId(null);
                              setDragOverRowId(null);
                            }}
                            onDragEnd={() => {
                              setDragRowId(null);
                              setDragOverRowId(null);
                            }}
                            style={{ height: rowHeightPx }}
                            className={`group flex items-stretch border-b border-[#EBEDF0] transition-colors ${
                              isSelected
                                ? 'bg-[#EBF2FF]/60'
                                : rowBg || 'bg-white hover:bg-[#F7F9FC]'
                            } ${isRowDragOver ? 'border-t-2 border-t-[#3370FF]' : ''}`}
                          >
                            {/* Sticky Row Index + Drag Grip + Checkbox + Expand */}
                            <div
                              style={{ width: INDEX_COL_WIDTH }}
                              className={`sticky left-0 z-20 shrink-0 border-r border-[#EBEDF0] flex items-center justify-center gap-0.5 transition-colors ${
                                isSelected
                                  ? 'bg-[#EEF4FF]'
                                  : rowBg || 'bg-white group-hover:bg-[#F7F9FC]'
                              }`}
                            >
                              {canDragRow && (
                                <span
                                  className="opacity-0 group-hover:opacity-100 text-[#B4B9C1] hover:text-[#646A73] cursor-grab active:cursor-grabbing"
                                  title="拖拽排序"
                                >
                                  <GripVertical className="w-3 h-3" />
                                </span>
                              )}
                              <div className="relative flex items-center justify-center w-5 h-5">
                                <span
                                  className={`font-mono text-[12px] text-[#8F959E] tabular-nums ${
                                    isSelected ? 'hidden' : 'group-hover:hidden'
                                  }`}
                                >
                                  {currentRowIdx + 1}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => onToggleSelectRecord(record.id)}
                                  className={`w-3.5 h-3.5 accent-[#3370FF] cursor-pointer ${
                                    isSelected ? 'block' : 'hidden group-hover:block'
                                  }`}
                                  aria-label={`选择第 ${currentRowIdx + 1} 行`}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => onOpenDetail(record.id)}
                                title="展开记录详情"
                                className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-[#8F959E] hover:text-[#3370FF] hover:bg-[#EBF2FF] transition-all"
                              >
                                <Maximize2 className="w-3 h-3" />
                              </button>
                            </div>

                            {visibleFields.map((field, fieldIdx) => {
                              const isFrozen = view.freezeFirstCol && fieldIdx === 0;
                              const isPrimaryCol = Boolean(field.isPrimary) || fieldIdx === 0;
                              const isActive =
                                activeCell?.recordId === record.id &&
                                activeCell?.fieldId === field.id;
                              const isEditing =
                                editingCell?.recordId === record.id &&
                                editingCell?.fieldId === field.id;
                              const isReadOnly = READONLY_TYPES.has(field.type);
                              const cellBg = getCellHighlightBg(record, field.id);
                              const isPopoverEditor =
                                field.type === 'select' ||
                                field.type === 'multiSelect' ||
                                field.type === 'owner' ||
                                field.type === 'dateRange' ||
                                field.type === 'attachment' ||
                                field.type === 'relation' ||
                                field.type === 'longText';
                              const aiKey = `${record.id}:${field.id}`;
                              const inRange =
                                Boolean(selectionBounds) &&
                                !groupField &&
                                currentRowIdx >= selectionBounds!.minR &&
                                currentRowIdx <= selectionBounds!.maxR &&
                                fieldIdx >= selectionBounds!.minC &&
                                fieldIdx <= selectionBounds!.maxC;
                              const isMultiRange =
                                inRange &&
                                selectionBounds &&
                                (selectionBounds.minR !== selectionBounds.maxR ||
                                  selectionBounds.minC !== selectionBounds.maxC);
                              const inFillPreview =
                                Boolean(fillDrag) &&
                                !groupField &&
                                fillDrag!.fieldId === field.id &&
                                ((fillDrag!.currentRowIdx > fillDrag!.sourceRowIdx &&
                                  currentRowIdx > fillDrag!.sourceRowIdx &&
                                  currentRowIdx <= fillDrag!.currentRowIdx) ||
                                  (fillDrag!.currentRowIdx < fillDrag!.sourceRowIdx &&
                                    currentRowIdx < fillDrag!.sourceRowIdx &&
                                    currentRowIdx >= fillDrag!.currentRowIdx));
                              const showFillHandle =
                                isActive &&
                                !isEditing &&
                                !isReadOnly &&
                                !groupField &&
                                !isPopoverEditor &&
                                field.type !== 'checkbox';
                              const showPopoverFillHandle =
                                isActive &&
                                !isEditing &&
                                !isReadOnly &&
                                !groupField &&
                                (isPopoverEditor || field.type === 'checkbox');

                              return (
                                <div
                                  key={field.id}
                                  tabIndex={0}
                                  style={{
                                    width: field.width,
                                    left: isFrozen ? INDEX_COL_WIDTH : undefined,
                                  }}
                                  onMouseDown={(e) => {
                                    if (groupField || e.button !== 0) return;
                                    if (e.shiftKey && rangeAnchor) {
                                      e.preventDefault();
                                      setRangeFocus({ rowIdx: currentRowIdx, colIdx: fieldIdx });
                                      return;
                                    }
                                    isSelectingRangeRef.current = true;
                                    setRangeAnchor({ rowIdx: currentRowIdx, colIdx: fieldIdx });
                                    setRangeFocus({ rowIdx: currentRowIdx, colIdx: fieldIdx });
                                  }}
                                  onMouseEnter={() => {
                                    if (isSelectingRangeRef.current && !groupField && !fillDrag) {
                                      setRangeFocus({ rowIdx: currentRowIdx, colIdx: fieldIdx });
                                    }
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setHeaderMenuFieldId(null);
                                    setAggMenuFieldId(null);
                                    setActiveCell({ recordId: record.id, fieldId: field.id });
                                    if (e.shiftKey && rangeAnchor && !groupField) return;
                                    if (isReadOnly || field.type === 'rating') return;
                                    if (field.type === 'checkbox') {
                                      onUpdateCell(
                                        record.id,
                                        field.id,
                                        !record.values[field.id]
                                      );
                                    } else if (isPopoverEditor) {
                                      setEditingCell({ recordId: record.id, fieldId: field.id });
                                    }
                                  }}
                                  onDoubleClick={() => {
                                    if (isReadOnly || field.type === 'checkbox' || field.type === 'rating') return;
                                    setActiveCell({ recordId: record.id, fieldId: field.id });
                                    setEditingCell({ recordId: record.id, fieldId: field.id });
                                  }}
                                  onKeyDown={(e) =>
                                    handleCellKeyDown(e, currentRowIdx, fieldIdx, record, field)
                                  }
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setActiveCell({ recordId: record.id, fieldId: field.id });
                                    const menuW = 196;
                                    const menuH = 260;
                                    const x = Math.min(e.clientX, window.innerWidth - menuW - 8);
                                    const y = Math.min(e.clientY, window.innerHeight - menuH - 8);
                                    setContextMenu({
                                      x: Math.max(8, x),
                                      y: Math.max(8, y),
                                      recordId: record.id,
                                      fieldId: field.id,
                                      rowIdx: currentRowIdx,
                                    });
                                  }}
                                  title={getValidationError(record, field) ?? undefined}
                                  className={`relative shrink-0 flex items-center border-r border-[#EBEDF0] outline-none select-none ${
                                    isReadOnly
                                      ? `cursor-default ${cellBg || 'bg-[#FAFBFD]'}`
                                      : `cursor-cell ${cellBg}`
                                  } ${
                                    isFrozen
                                      ? `sticky z-10 shadow-[2px_0_4px_-2px_rgba(31,35,41,0.08)] ${
                                          isSelected
                                            ? 'bg-[#EEF4FF]'
                                            : cellBg || rowBg || 'bg-white group-hover:bg-[#F7F9FC]'
                                        }`
                                      : ''
                                  } ${
                                    isMultiRange ? 'bg-[#3370FF]/[0.08]' : ''
                                  } ${
                                    inFillPreview
                                      ? 'bg-[#EBF2FF]/60 outline-1 outline-dashed outline-[#3370FF] -outline-offset-1 z-[14]'
                                      : ''
                                  } ${
                                    getValidationError(record, field) && !isEditing
                                      ? 'ring-1 ring-inset ring-[#E5484D]/70 bg-[#FEECEC]/30'
                                      : ''
                                  } ${
                                    isEditing || isActive
                                      ? 'ring-2 ring-inset ring-[#3370FF] z-[15]'
                                      : ''
                                  }`}
                                >
                                  {isEditing && !isPopoverEditor && !isReadOnly ? (
                                    <CellEditor
                                      field={field}
                                      value={record.values[field.id]}
                                      members={members}
                                      allTables={allTables}
                                      onChange={(val) => onUpdateCell(record.id, field.id, val)}
                                      onAddOption={onAddOption}
                                      onClose={() => setEditingCell(null)}
                                    />
                                  ) : (
                                    <div
                                      style={
                                        isPrimaryCol && depth > 0
                                          ? { paddingLeft: 10 + depth * 18 }
                                          : undefined
                                      }
                                      className="w-full h-full px-2.5 flex items-center gap-1 overflow-hidden"
                                    >
                                      {isPrimaryCol && !groupField && childCount > 0 && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleParentCollapse(record.id);
                                          }}
                                          className="p-0.5 -ml-1 rounded hover:bg-[#EBEDF0] text-[#646A73] shrink-0"
                                          title={
                                            collapsedParents.has(record.id)
                                              ? `展开 ${childCount} 条子记录`
                                              : '折叠子记录'
                                          }
                                        >
                                          {collapsedParents.has(record.id) ? (
                                            <ChevronRight className="w-3.5 h-3.5" />
                                          ) : (
                                            <ChevronDown className="w-3.5 h-3.5" />
                                          )}
                                        </button>
                                      )}
                                      {isPrimaryCol && !groupField && depth > 0 && (
                                        <CornerDownRight className="w-3 h-3 text-[#B4B9C1] shrink-0" />
                                      )}
                                      <div className="flex-1 min-w-0 overflow-hidden">
                                        <CellDisplay
                                          field={field}
                                          value={record.values[field.id]}
                                          members={members}
                                          allTables={allTables}
                                          compact={view.rowHeight === 'compact'}
                                          onInlineChange={
                                            field.type === 'rating'
                                              ? (nextVal) => onUpdateCell(record.id, field.id, nextVal)
                                              : undefined
                                          }
                                          onTriggerAI={
                                            field.type === 'ai' && onTriggerAI
                                              ? () => onTriggerAI(record.id, field)
                                              : undefined
                                          }
                                          aiLoading={aiLoadingKeys?.has(aiKey)}
                                        />
                                      </div>
                                      {isPrimaryCol && !groupField && childCount > 0 && (
                                        <span className="shrink-0 text-[10.5px] font-mono tabular-nums text-[#8F959E] bg-[#F2F3F5] px-1 rounded">
                                          {childCount}
                                        </span>
                                      )}
                                      {isPrimaryCol && !groupField && onAddSubtask && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onAddSubtask(record.id);
                                          }}
                                          title="新增子记录"
                                          className="opacity-0 group-hover:opacity-100 shrink-0 p-0.5 rounded text-[#8F959E] hover:text-[#3370FF] hover:bg-[#EBF2FF] transition-opacity"
                                        >
                                          <Plus className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {isEditing && isPopoverEditor && !isReadOnly && (
                                    <CellEditor
                                      field={field}
                                      value={record.values[field.id]}
                                      members={members}
                                      allTables={allTables}
                                      onChange={(val) => onUpdateCell(record.id, field.id, val)}
                                      onAddOption={onAddOption}
                                      onClose={() => setEditingCell(null)}
                                    />
                                  )}

                                  {(showFillHandle || showPopoverFillHandle) && (
                                    <div
                                      onMouseDown={(e) =>
                                        startFillHandleDrag(e, field, currentRowIdx)
                                      }
                                      title="向下/向上拖拽自动填充"
                                      className="absolute bottom-[-4px] right-[-4px] w-[8px] h-[8px] bg-[#3370FF] border border-white rounded-[1px] cursor-crosshair z-[25] hover:scale-125 transition-transform"
                                    />
                                  )}
                                </div>
                              );
                            })}

                            <div className="w-[44px] shrink-0 border-r border-[#EBEDF0]" />
                          </div>
                        );
                      })}
                        {isVirtualized && virtualEnd < flatRows.length && (
                          <div style={{ height: (flatRows.length - virtualEnd) * rowHeightPx }} />
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}

            {/* Preview rows when fill handle dragged past the bottom row */}
            {fillDrag && fillDrag.extraAppendCount > 0 && (
              <div className="bg-[#EBF2FF]/50 border-b border-dashed border-[#3370FF] px-4 py-1.5 text-[12px] text-[#245BDB] font-medium">
                松开鼠标将自动追加 {fillDrag.extraAppendCount} 行并按规则填充…
              </div>
            )}

            {/* Quick Inline Add Record Row */}
            <button
              type="button"
              onClick={() => onAddRecord()}
              className="w-full flex items-center h-[38px] px-4 gap-2 text-[13px] text-[#646A73] hover:bg-[#F7F8FA] hover:text-[#3370FF] border-b border-[#EBEDF0] transition-colors text-left"
            >
              <Plus className="w-3.5 h-3.5 ml-1" />
              <span>添加记录</span>
            </button>
          </div>

          {/* Sticky Footer Summary / Aggregation Bar */}
          <div className="sticky bottom-0 z-30 flex items-stretch bg-[#F7F8FA] border-t border-[#DEE0E3] h-[34px] select-none">
            <div
              style={{ width: INDEX_COL_WIDTH }}
              className="sticky left-0 z-40 shrink-0 bg-[#F7F8FA] border-r border-[#EBEDF0] flex items-center justify-center text-[11px] text-[#8F959E]"
            >
              统计
            </div>

            {visibleFields.map((field, idx) => {
              const isFrozen = view.freezeFirstCol && idx === 0;
              const aggType =
                view.aggregations[field.id] ?? (field.isPrimary ? 'count' : 'none');
              const valueStr = computeAggregation(records, field, aggType);
              const isAggOpen = aggMenuFieldId === field.id;
              const allowed = getAllowedAggregations(field.type);

              return (
                <div
                  key={field.id}
                  style={{
                    width: field.width,
                    left: isFrozen ? INDEX_COL_WIDTH : undefined,
                  }}
                  className={`relative shrink-0 border-r border-[#EBEDF0] ${
                    isFrozen
                      ? 'sticky z-30 bg-[#F7F8FA] shadow-[2px_0_4px_-2px_rgba(31,35,41,0.08)]'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAggMenuFieldId(isAggOpen ? null : field.id);
                    }}
                    className={`w-full h-full px-2.5 flex items-center ${
                      field.type === 'number' || field.type === 'formula' || field.type === 'lookup'
                        ? 'justify-end'
                        : 'justify-start'
                    } gap-1.5 text-[12px] hover:bg-[#EFF0F2] transition-colors`}
                  >
                    {aggType === 'none' ? (
                      <span className="text-transparent group-hover:text-[#8F959E]">
                        选择统计
                      </span>
                    ) : (
                      <>
                        <span className="text-[#8F959E] truncate">
                          {AGGREGATION_LABELS[aggType]}
                        </span>
                        <span className="font-mono font-medium text-[#1F2329] tabular-nums">
                          {valueStr}
                        </span>
                      </>
                    )}
                  </button>

                  {isAggOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute bottom-[calc(100%+2px)] left-0 z-50 w-36 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_-6px_20px_rgba(31,35,41,0.12)] py-1 text-[12.5px] animate-fade-in-scale"
                    >
                      {allowed.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            onChangeAggregation(field.id, t);
                            setAggMenuFieldId(null);
                          }}
                          className={`w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7] ${
                            t === aggType
                              ? 'text-[#3370FF] font-medium bg-[#EBF2FF]/60'
                              : 'text-[#1F2329]'
                          }`}
                        >
                          {AGGREGATION_LABELS[t]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div className="w-[44px] shrink-0" />
          </div>
        </div>
      </div>

      {/* Transient Autofill / Clipboard Hint */}
      {copyToast && (
        <div className="absolute top-12 right-4 z-50 px-3 py-1.5 rounded-md bg-[#1F2329] text-white text-[12px] shadow-md animate-fade-in-scale pointer-events-none">
          {copyToast}
        </div>
      )}

      {/* Right-click Cell Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[90] w-48 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_10px_28px_rgba(31,35,41,0.16)] py-1 text-[12.5px] text-[#1F2329] animate-fade-in-scale"
        >
          <button
            type="button"
            onClick={() => {
              onOpenDetail(contextMenu.recordId);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7] flex items-center gap-2"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#646A73]" />
            展开记录详情
          </button>
          <button
            type="button"
            onClick={() => {
              const rec = records.find((r) => r.id === contextMenu.recordId);
              const fld = fieldById.get(contextMenu.fieldId);
              if (rec && fld) {
                const txt = getDisplayText(rec.values[fld.id], fld, members, allTables);
                void navigator.clipboard?.writeText(txt).catch(() => {});
                showTransientHint('已复制单元格内容');
              }
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7] flex items-center gap-2"
          >
            <Copy className="w-3.5 h-3.5 text-[#646A73]" />
            复制单元格内容
          </button>
          <div className="my-1 border-t border-[#EBEDF0]" />
          {onInsertRecordRelative && (
            <>
              <button
                type="button"
                onClick={() => {
                  onInsertRecordRelative(contextMenu.recordId, 'above');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7] flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-[#646A73]" />
                在上方插入记录
              </button>
              <button
                type="button"
                onClick={() => {
                  onInsertRecordRelative(contextMenu.recordId, 'below');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7] flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-[#646A73]" />
                在下方插入记录
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              onDuplicateRecords([contextMenu.recordId]);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7] flex items-center gap-2"
          >
            <Copy className="w-3.5 h-3.5 text-[#646A73]" />
            复制整条记录
          </button>
          <button
            type="button"
            onClick={() => {
              const fld = fieldById.get(contextMenu.fieldId);
              if (fld && !READONLY_TYPES.has(fld.type)) {
                onUpdateCell(
                  contextMenu.recordId,
                  fld.id,
                  fld.type === 'checkbox'
                    ? false
                    : fld.type === 'multiSelect'
                      ? []
                      : fld.type === 'number' || fld.type === 'rating' || fld.type === 'progress'
                        ? null
                        : ''
                );
              }
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#F5F6F7] text-[#646A73]"
          >
            清空当前单元格
          </button>
          <div className="my-1 border-t border-[#EBEDF0]" />
          <button
            type="button"
            onClick={() => {
              onDeleteRecords([contextMenu.recordId]);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#FEECEC] text-[#C02E2E] flex items-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            删除此记录
          </button>
        </div>
      )}

      {/* Floating Batch Selection Action Bar */}
      {selectedRecordIds.size > 0 && (
        <div className="absolute bottom-11 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1F2329] text-white shadow-[0_8px_24px_rgba(31,35,41,0.28)] animate-fade-in-scale">
          <span className="text-[12.5px] font-medium whitespace-nowrap">
            已选中 <span className="font-mono tabular-nums">{selectedRecordIds.size}</span> 条记录
          </span>
          <span className="w-px h-4 bg-white/20 mx-1" />

          {activeBatchField && onBatchUpdateStatus && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setBatchFieldId(activeBatchField.id);
                  setBatchInputValue('');
                  setBatchEditOpen((v) => !v);
                }}
                className="px-2.5 py-1 rounded text-[12px] hover:bg-white/15 transition-colors whitespace-nowrap"
              >
                批量修改字段
              </button>
              {batchEditOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-[calc(100%+8px)] left-0 w-64 bg-white text-[#1F2329] border border-[#DEE0E3] rounded-lg shadow-[0_10px_28px_rgba(31,35,41,0.18)] p-3 space-y-2.5"
                >
                  <div>
                    <label className="block text-[11px] font-medium text-[#646A73] mb-1">
                      选择要修改的字段
                    </label>
                    <select
                      value={activeBatchField.id}
                      onChange={(e) => {
                        setBatchFieldId(e.target.value);
                        setBatchInputValue('');
                      }}
                      className="w-full px-2 py-1.5 text-[12.5px] rounded border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                    >
                      {editableBatchFields.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeBatchField.type === 'select' ? (
                    <div className="max-h-40 overflow-y-auto space-y-0.5">
                      {activeBatchField.options?.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            onBatchUpdateStatus(
                              Array.from(selectedRecordIds),
                              activeBatchField.id,
                              opt.id
                            );
                            setBatchEditOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded text-left text-[12.5px] hover:bg-[#F5F6F7] flex items-center gap-2"
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${OPTION_COLOR_MAP[opt.color].dot}`}
                          />
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  ) : activeBatchField.type === 'checkbox' ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onBatchUpdateStatus(
                            Array.from(selectedRecordIds),
                            activeBatchField.id,
                            true
                          );
                          setBatchEditOpen(false);
                        }}
                        className="py-1.5 rounded bg-[#EBF2FF] text-[#245BDB] text-[12px] font-medium hover:bg-[#3370FF] hover:text-white transition-colors"
                      >
                        全部勾选
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onBatchUpdateStatus(
                            Array.from(selectedRecordIds),
                            activeBatchField.id,
                            false
                          );
                          setBatchEditOpen(false);
                        }}
                        className="py-1.5 rounded bg-[#F5F6F7] text-[#4E5969] text-[12px] font-medium hover:bg-[#EBEDF0] transition-colors"
                      >
                        全部取消
                      </button>
                    </div>
                  ) : activeBatchField.type === 'owner' ? (
                    <div className="max-h-40 overflow-y-auto space-y-0.5">
                      {members.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            onBatchUpdateStatus(
                              Array.from(selectedRecordIds),
                              activeBatchField.id,
                              m.id
                            );
                            setBatchEditOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded text-left text-[12.5px] hover:bg-[#F5F6F7] flex items-center gap-2"
                        >
                          <span
                            style={{ backgroundColor: m.color }}
                            className="w-5 h-5 rounded-full text-[10px] text-white flex items-center justify-center font-medium"
                          >
                            {m.initials}
                          </span>
                          {m.name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type={
                          activeBatchField.type === 'date'
                            ? 'date'
                            : activeBatchField.type === 'number' ||
                                activeBatchField.type === 'progress' ||
                                activeBatchField.type === 'rating'
                              ? 'number'
                              : 'text'
                        }
                        value={batchInputValue}
                        onChange={(e) => setBatchInputValue(e.target.value)}
                        placeholder={`输入新的${activeBatchField.name}`}
                        className="w-full px-2.5 py-1.5 text-[12.5px] rounded border border-[#DEE0E3] outline-none focus:border-[#3370FF]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          let nextVal: CellValue = batchInputValue;
                          if (activeBatchField.type === 'number') {
                            const n = Number(batchInputValue);
                            nextVal = Number.isFinite(n) ? n : null;
                          } else if (activeBatchField.type === 'progress') {
                            nextVal = Math.max(0, Math.min(100, Math.round(Number(batchInputValue) || 0)));
                          } else if (activeBatchField.type === 'rating') {
                            nextVal = Math.max(0, Math.min(5, Math.round(Number(batchInputValue) || 0)));
                          }
                          onBatchUpdateStatus(
                            Array.from(selectedRecordIds),
                            activeBatchField.id,
                            nextVal
                          );
                          setBatchEditOpen(false);
                        }}
                        className="w-full py-1.5 rounded bg-[#3370FF] text-white text-[12px] font-medium hover:bg-[#245BDB] transition-colors"
                      >
                        应用到 {selectedRecordIds.size} 条记录
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onDuplicateRecords(Array.from(selectedRecordIds));
              onClearSelection();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[12px] hover:bg-white/15 transition-colors whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            复制
          </button>
          <button
            type="button"
            onClick={() => {
              onDeleteRecords(Array.from(selectedRecordIds));
              onClearSelection();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[12px] text-[#FF8787] hover:bg-white/15 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            删除
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="ml-1 px-2 py-1 rounded text-[12px] text-white/70 hover:text-white transition-colors whitespace-nowrap"
          >
            取消
          </button>
        </div>
      )}
    </div>
  );
}
