import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Columns2,
  Command,
  Copy,
  Database,
  Filter,
  FolderKanban,
  Group,
  History,
  LayoutGrid,
  Loader2,
  MessageSquareText,
  MoreHorizontal,
  Paintbrush,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Redo2,
  Replace,
  Rows3,
  Search,
  Sparkles,
  Square,
  Star,
  Target,
  Trash2,
  Undo2,
  Users,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type {
  ActivityLogEntry,
  AggregationType,
  AutomationRule,
  BaseSummary,
  BitableBase,
  CellValue,
  ConditionalFormatRule,
  DataTable,
  FieldSchema,
  FilterRule,
  OptionColorKey,
  RowHeightMode,
  SelectOption,
  SortRule,
  TableRecord,
  TableView,
  TrashItem,
  ViewType,
} from './types';
import { OPTION_COLOR_KEYS } from './types';
import { SEED_BASE } from './data/seedData';
import { applyViewTransforms, getDisplayText, uid } from './utils/tableEngine';
import { deriveTableRecords } from './utils/formulaEngine';
import {
  createBaseApi,
  deleteBaseApi,
  fetchAIStatus,
  fetchBase,
  fetchBaseByIdApi,
  fetchHealth,
  generateAICellApi,
  importBaseApi,
  listBasesApi,
  resetBaseApi,
  saveBaseByIdApi,
  saveFullBase,
  triggerWebhookApi,
  upsertRecordApi,
  type AIStatus,
  type BackendHealth,
} from './services/api';
import { TableIcon, ViewTypeIcon } from './components/FieldIcon';
import { GridView } from './components/GridView';
import { KanbanView } from './components/KanbanView';
import { GalleryView } from './components/GalleryView';
import { GanttView } from './components/GanttView';
import { CalendarView } from './components/CalendarView';
import { DashboardView } from './components/DashboardView';
import { FormView } from './components/FormView';
import { FieldEditorModal } from './components/FieldEditorModal';
import { RecordDetailDrawer } from './components/RecordDetailDrawer';
import { JsonModal } from './components/JsonModal';
import { AICreateTableModal } from './components/AICreateTableModal';
import { BaseSwitcherModal } from './components/BaseSwitcherModal';
import { AutomationsModal } from './components/AutomationsModal';
import { TrashLogsModal } from './components/TrashLogsModal';
import { TemplatesModal } from './components/TemplatesModal';
import { FindReplaceModal } from './components/FindReplaceModal';
import { AITextToRecordModal } from './components/AITextToRecordModal';
import { NLQueryModal } from './components/NLQueryModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { TodayFocusModal } from './components/TodayFocusModal';
import { MembersModal } from './components/MembersModal';
import { AICleanModal } from './components/AICleanModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import {
  ConditionalFormatPopover,
  FieldsPopover,
  FilterPopover,
  GroupPopover,
  RowHeightPopover,
  SortPopover,
} from './components/ToolbarPopovers';

const STORAGE_KEY = 'feishu_bitable_mvp_v1';
const ACTIVE_BASE_ID_KEY = 'feishu_bitable_active_base_id';

const VIEW_TYPE_LABELS: Array<{ type: ViewType; label: string }> = [
  { type: 'grid', label: '表格视图' },
  { type: 'kanban', label: '看板视图' },
  { type: 'gallery', label: '画册视图' },
  { type: 'gantt', label: '甘特图' },
  { type: 'calendar', label: '日历视图' },
  { type: 'dashboard', label: '仪表盘' },
  { type: 'form', label: '表单收集' },
];

function loadInitialBase(): BitableBase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BitableBase;
      if (parsed && Array.isArray(parsed.tables) && parsed.tables.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return structuredClone(SEED_BASE);
}

type OpenPopover =
  | 'fields'
  | 'filter'
  | 'group'
  | 'sort'
  | 'rowHeight'
  | 'condFormat'
  | 'addView'
  | null;

function appendLog(
  prev: BitableBase,
  action: string,
  summary: string,
  tableId?: string
): ActivityLogEntry[] {
  const entry: ActivityLogEntry = {
    id: uid('log'),
    timestamp: new Date().toISOString(),
    action,
    summary,
    tableId,
  };
  return [entry, ...(prev.activityLogs ?? [])].slice(0, 120);
}

export default function App() {
  const [base, setBase] = useState<BitableBase>(loadInitialBase);
  const [baseSummaries, setBaseSummaries] = useState<BaseSummary[]>([]);
  const [past, setPast] = useState<BitableBase[]>([]);
  const [future, setFuture] = useState<BitableBase[]>([]);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);
  const [aiStatus, setAiStatus] = useState<AIStatus | null>(null);
  const [syncState, setSyncState] = useState<'loading' | 'idle' | 'saving' | 'error'>('loading');
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const backendModeRef = useRef<'goatbase' | 'local'>('local');

  const standaloneFormViewId = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('form');
    } catch {
      return null;
    }
  }, []);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(new Set());
  const [detailRecordId, setDetailRecordId] = useState<string | null>(null);
  const [fieldModal, setFieldModal] = useState<
    { mode: 'create' } | { mode: 'edit'; field: FieldSchema } | null
  >(null);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [baseSwitcherOpen, setBaseSwitcherOpen] = useState(false);
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [aiRecordOpen, setAiRecordOpen] = useState(false);
  const [nlQueryOpen, setNlQueryOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [todayFocusOpen, setTodayFocusOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [aiCleanOpen, setAiCleanOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [editingViewId, setEditingViewId] = useState<string | null>(null);
  const [viewNameDraft, setViewNameDraft] = useState('');
  const [dragViewId, setDragViewId] = useState<string | null>(null);
  const [dragOverViewId, setDragOverViewId] = useState<string | null>(null);
  const addViewBtnRef = useRef<HTMLButtonElement | null>(null);
  const [addViewMenuPos, setAddViewMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [aiLoadingKeys, setAiLoadingKeys] = useState<Set<string>>(new Set());
  const [batchAIProgress, setBatchAIProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [tableNameDraft, setTableNameDraft] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2200);
  }, []);

  const refreshBaseSummaries = useCallback(async () => {
    try {
      const res = await listBasesApi();
      setBaseSummaries(res.bases);
    } catch {
      // ignore list errors in single-base fallback
    }
  }, []);

  // Hydrate from server (/api/bases or /api/base -> GoatBase or local store fallback)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [healthRes, aiRes, basesRes] = await Promise.all([
        fetchHealth(),
        fetchAIStatus(),
        listBasesApi().catch(() => null),
      ]);
      if (cancelled) return;
      if (healthRes) {
        setBackendHealth(healthRes);
        backendModeRef.current = healthRes.mode;
      }
      if (aiRes) setAiStatus(aiRes);
      if (basesRes?.bases) setBaseSummaries(basesRes.bases);

      let loadedBase: BitableBase | null = null;
      const preferredBaseId = (() => {
        try {
          return localStorage.getItem(ACTIVE_BASE_ID_KEY);
        } catch {
          return null;
        }
      })();

      if (preferredBaseId && basesRes?.bases.some((b) => b.id === preferredBaseId)) {
        const res = await fetchBaseByIdApi(preferredBaseId).catch(() => null);
        if (res?.base) {
          loadedBase = res.base;
          backendModeRef.current = res.mode;
        }
      }

      if (!loadedBase) {
        const res = await fetchBase().catch(() => null);
        if (res?.base) {
          loadedBase = res.base;
          backendModeRef.current = res.mode;
        }
      }

      if (cancelled) return;
      if (loadedBase) {
        setBase(loadedBase);
        setSyncState('idle');
      } else {
        setSyncState('error');
      }
      hydratedRef.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep local cache updated and debounce sync to server backend
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(base));
      localStorage.setItem(ACTIVE_BASE_ID_KEY, base.id);
    } catch {
      // ignore quota errors
    }

    if (!hydratedRef.current) return;

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    setSyncState('saving');
    saveTimerRef.current = window.setTimeout(() => {
      const saver =
        backendModeRef.current === 'local'
          ? saveBaseByIdApi(base).catch(() => saveFullBase(base))
          : saveFullBase(base);
      saver
        .then((mode) => {
          backendModeRef.current = mode;
          setSyncState('idle');
          setBackendHealth((prev) =>
            prev
              ? { ...prev, mode }
              : {
                  ok: true,
                  mode,
                  goatbaseConfigured: mode === 'goatbase',
                  goatbaseOrigin: null,
                  goatbaseConnected: mode === 'goatbase',
                }
          );
          setBaseSummaries((prev) => {
            const exists = prev.some((s) => s.id === base.id);
            const recordCount = base.tables.reduce((acc, t) => acc + t.records.length, 0);
            const summary: BaseSummary = {
              id: base.id,
              title: base.title,
              isStarred: base.isStarred,
              tableCount: base.tables.length,
              recordCount,
              updatedAt: base.updatedAt,
            };
            return exists
              ? prev.map((s) => (s.id === base.id ? summary : s))
              : [summary, ...prev];
          });
        })
        .catch(() => {
          setSyncState('error');
        });
    }, 450);

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [base]);

  const commit = useCallback(
    (updater: (prev: BitableBase) => BitableBase, trackHistory = true) => {
      setBase((prev) => {
        const next = updater(prev);
        if (trackHistory) {
          setPast((h) => [...h.slice(-24), prev]);
          setFuture([]);
        }
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [base, ...f.slice(0, 24)]);
      setBase(previous);
      showToast('已撤销上一步操作');
      return prevPast.slice(0, -1);
    });
  }, [base, showToast]);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p.slice(-24), base]);
      setBase(next);
      showToast('已重做操作');
      return prevFuture.slice(1);
    });
  }, [base, showToast]);

  // Global keyboard shortcuts for undo / redo / find / command palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable;
      if (isInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindReplaceOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const activeTable = useMemo(
    () => base.tables.find((t) => t.id === base.activeTableId) ?? base.tables[0],
    [base]
  );

  const activeView = useMemo(
    () =>
      activeTable.views.find((v) => v.id === activeTable.activeViewId) ??
      activeTable.views[0],
    [activeTable]
  );

  const updateActiveTable = useCallback(
    (updater: (table: DataTable) => DataTable, trackHistory = true) => {
      commit(
        (prev) => ({
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === prev.activeTableId ? updater(t) : t
          ),
        }),
        trackHistory
      );
    },
    [commit]
  );

  const updateActiveView = useCallback(
    (patch: Partial<TableView>) => {
      updateActiveTable(
        (t) => ({
          ...t,
          views: t.views.map((v) =>
            v.id === t.activeViewId ? { ...v, ...patch } : v
          ),
        }),
        false
      );
    },
    [updateActiveTable]
  );

  const orderedFields = useMemo(() => {
    const order = activeView.fieldOrder ?? [];
    const map = new Map(activeTable.fields.map((f) => [f.id, f]));
    const result: FieldSchema[] = [];
    for (const id of order) {
      const f = map.get(id);
      if (f) {
        result.push(f);
        map.delete(id);
      }
    }
    for (const rest of map.values()) {
      result.push(rest);
    }
    return result;
  }, [activeTable.fields, activeView.fieldOrder]);

  const visibleFields = useMemo(() => {
    const hidden = new Set(activeView.hiddenFieldIds ?? []);
    return orderedFields.filter((f) => f.isPrimary || !hidden.has(f.id));
  }, [orderedFields, activeView.hiddenFieldIds]);

  const derivedRecords = useMemo(
    () => deriveTableRecords(activeTable, base.tables, base.members),
    [activeTable, base.tables, base.members]
  );

  const filteredRecords = useMemo(
    () =>
      applyViewTransforms(
        derivedRecords,
        activeTable.fields,
        base.members,
        searchQuery,
        activeView.filters,
        activeView.filterConjunction,
        activeView.sorts,
        base.tables
      ),
    [
      derivedRecords,
      activeTable.fields,
      base.members,
      base.tables,
      searchQuery,
      activeView.filters,
      activeView.filterConjunction,
      activeView.sorts,
    ]
  );

  const aiFields = useMemo(
    () => activeTable.fields.filter((f) => f.type === 'ai'),
    [activeTable.fields]
  );

  const detailRecordIndex = useMemo(
    () =>
      detailRecordId
        ? filteredRecords.findIndex((r) => r.id === detailRecordId)
        : -1,
    [detailRecordId, filteredRecords]
  );
  const detailRecord =
    detailRecordIndex >= 0 ? filteredRecords[detailRecordIndex] : null;

  // Forward-declared ref for AI trigger so automations can invoke it cleanly
  const triggerAIRef = useRef<
    ((recordId: string, field: FieldSchema, signal?: AbortSignal) => Promise<boolean>) | null
  >(null);

  const runAutomationsForEvent = useCallback(
    (
      trigger: 'recordCreated' | 'fieldChanged',
      tableId: string,
      record: TableRecord,
      changedFieldId?: string,
      newValue?: CellValue
    ) => {
      const rules = (base.automations ?? []).filter(
        (r) => r.enabled && r.tableId === tableId && r.trigger === trigger
      );
      if (rules.length === 0) return;

      const tbl = base.tables.find((t) => t.id === tableId);
      if (!tbl) return;

      for (const rule of rules) {
        if (trigger === 'fieldChanged') {
          if (rule.triggerFieldId && rule.triggerFieldId !== changedFieldId) continue;
          if (rule.triggerValue) {
            const changedField = tbl.fields.find((f) => f.id === changedFieldId);
            const display = changedField
              ? getDisplayText(newValue, changedField, base.members, base.tables)
              : String(newValue ?? '');
            if (display !== rule.triggerValue && String(newValue ?? '') !== rule.triggerValue) {
              continue;
            }
          }
        }

        if (rule.action === 'updateField' && rule.actionFieldId) {
          const targetField = tbl.fields.find((f) => f.id === rule.actionFieldId);
          if (!targetField) continue;
          let resolved: CellValue = rule.actionValue ?? '';
          if (targetField.type === 'select' && targetField.options) {
            const matchOpt = targetField.options.find(
              (o) => o.label === rule.actionValue || o.id === rule.actionValue
            );
            resolved = matchOpt ? matchOpt.id : rule.actionValue ?? '';
          } else if (targetField.type === 'checkbox') {
            resolved = /^(true|是|1|yes)$/i.test(String(rule.actionValue ?? ''));
          } else if (targetField.type === 'number' || targetField.type === 'progress') {
            resolved = Number(rule.actionValue) || 0;
          }
          const now = new Date().toISOString();
          commit(
            (prev) => ({
              ...prev,
              tables: prev.tables.map((t) =>
                t.id === tableId
                  ? {
                      ...t,
                      records: t.records.map((r) =>
                        r.id === record.id
                          ? { ...r, values: { ...r.values, [targetField.id]: resolved }, updatedAt: now }
                          : r
                      ),
                    }
                  : t
              ),
              automations: (prev.automations ?? []).map((a) =>
                a.id === rule.id
                  ? {
                      ...a,
                      lastRunAt: now,
                      lastResult: `已更新「${targetField.name}」`,
                      runCount: (a.runCount ?? 0) + 1,
                    }
                  : a
              ),
            }),
            false
          );
        } else if (rule.action === 'aiFill' && rule.actionFieldId) {
          const aiField = tbl.fields.find((f) => f.id === rule.actionFieldId && f.type === 'ai');
          if (aiField && triggerAIRef.current) {
            void triggerAIRef.current(record.id, aiField);
          }
        } else if (rule.action === 'webhook' && rule.webhookUrl) {
          const payloadValues: Record<string, string> = {};
          for (const f of tbl.fields) {
            const txt = getDisplayText(
              f.id === changedFieldId ? newValue : record.values[f.id],
              f,
              base.members,
              base.tables
            );
            if (txt) payloadValues[f.name] = txt;
          }
          void triggerWebhookApi(rule.webhookUrl, {
            event: `bitable.${trigger}`,
            ruleName: rule.name,
            tableName: tbl.name,
            recordId: record.id,
            values: payloadValues,
            timestamp: new Date().toISOString(),
          }).then((res) => {
            commit(
              (prev) => ({
                ...prev,
                automations: (prev.automations ?? []).map((a) =>
                  a.id === rule.id
                    ? {
                        ...a,
                        lastRunAt: new Date().toISOString(),
                        lastResult: res.ok
                          ? `Webhook 成功 (${res.status})`
                          : `Webhook 失败：${res.message}`,
                        runCount: (a.runCount ?? 0) + 1,
                      }
                    : a
                ),
              }),
              false
            );
          });
        }
      }
    },
    [base.automations, base.tables, base.members, commit]
  );

  const handleBatchUpdateCells = useCallback(
    (updates: Array<{ recordId: string; fieldId: string; value: CellValue }>) => {
      if (updates.length === 0) return;
      const now = new Date().toISOString();
      const byRecord = new Map<string, Array<{ fieldId: string; value: CellValue }>>();
      for (const u of updates) {
        const arr = byRecord.get(u.recordId) ?? [];
        arr.push({ fieldId: u.fieldId, value: u.value });
        byRecord.set(u.recordId, arr);
      }
      commit((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== prev.activeTableId) return t;
          return {
            ...t,
            records: t.records.map((r) => {
              const patch = byRecord.get(r.id);
              if (!patch) return r;
              const nextValues = { ...r.values };
              for (const p of patch) nextValues[p.fieldId] = p.value;
              return { ...r, values: nextValues, updatedAt: now };
            }),
          };
        }),
      }));
    },
    [commit]
  );

  // Record handlers (with bidirectional relation sync + incremental API upsert + automations)
  const handleUpdateCell = useCallback(
    (recordId: string, fieldId: string, value: CellValue) => {
      const now = new Date().toISOString();
      let updatedRecForSync: TableRecord | null = null;
      const syncTableId = activeTable.id;
      const changedField = activeTable.fields.find((f) => f.id === fieldId);
      const prevRec = activeTable.records.find((r) => r.id === recordId);

      commit((prev) => {
        let nextTables = prev.tables.map((t) => {
          if (t.id !== prev.activeTableId) return t;
          return {
            ...t,
            records: t.records.map((r) => {
              if (r.id !== recordId) return r;
              const nextRec: TableRecord = {
                ...r,
                values: { ...r.values, [fieldId]: value },
                updatedAt: now,
              };
              updatedRecForSync = nextRec;
              return nextRec;
            }),
          };
        });

        // Bidirectional relation mirror sync
        if (
          changedField?.type === 'relation' &&
          changedField.relationTableId &&
          changedField.reverseFieldId
        ) {
          const oldIds = Array.isArray(prevRec?.values[fieldId])
            ? (prevRec!.values[fieldId] as string[])
            : [];
          const newIds = Array.isArray(value) ? (value as string[]) : [];
          const added = new Set(newIds.filter((id) => !oldIds.includes(id)));
          const removed = new Set(oldIds.filter((id) => !newIds.includes(id)));
          const reverseFid = changedField.reverseFieldId;
          const targetTid = changedField.relationTableId;

          nextTables = nextTables.map((t) => {
            if (t.id !== targetTid) return t;
            return {
              ...t,
              records: t.records.map((tr) => {
                if (!added.has(tr.id) && !removed.has(tr.id)) return tr;
                const curArr = Array.isArray(tr.values[reverseFid])
                  ? ([...(tr.values[reverseFid] as string[])] as string[])
                  : [];
                const nextSet = new Set(curArr);
                if (added.has(tr.id)) nextSet.add(recordId);
                if (removed.has(tr.id)) nextSet.delete(recordId);
                return {
                  ...tr,
                  values: { ...tr.values, [reverseFid]: Array.from(nextSet) },
                  updatedAt: now,
                };
              }),
            };
          });
        }

        return { ...prev, tables: nextTables };
      });

      if (updatedRecForSync && hydratedRef.current) {
        void upsertRecordApi(syncTableId, updatedRecForSync, base.id).catch(() => {
          // debounced full-base sync acts as backup
        });
      }

      if (prevRec) {
        const mergedRec: TableRecord = {
          ...prevRec,
          values: { ...prevRec.values, [fieldId]: value },
          updatedAt: now,
        };
        runAutomationsForEvent('fieldChanged', syncTableId, mergedRec, fieldId, value);
      }
    },
    [activeTable, base.id, commit, runAutomationsForEvent]
  );

  const handleAddRecord = useCallback(
    (preset?: Record<string, CellValue>, parentId?: string | null) => {
      const primary = activeTable.fields.find((f) => f.isPrimary) ?? activeTable.fields[0];
      const now = new Date().toISOString();
      const newRec: TableRecord = {
        id: uid('rec'),
        values: {
          ...(primary ? { [primary.id]: '' } : {}),
          ...(preset ?? {}),
        },
        comments: [],
        parentId: parentId ?? null,
        createdAt: now,
        updatedAt: now,
      };
      commit((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === prev.activeTableId ? { ...t, records: [...t.records, newRec] } : t
        ),
        activityLogs: appendLog(
          prev,
          parentId ? '新增子记录' : '新增记录',
          `在「${activeTable.name}」添加了 ${
            primary && newRec.values[primary.id]
              ? String(newRec.values[primary.id])
              : '新记录'
          }`,
          activeTable.id
        ),
      }));
      showToast(parentId ? '已新增子记录' : '已新增 1 条记录');
      runAutomationsForEvent('recordCreated', activeTable.id, newRec);
      return newRec;
    },
    [activeTable.fields, activeTable.id, activeTable.name, commit, showToast, runAutomationsForEvent]
  );

  const handleAddSubtask = useCallback(
    (parentId: string, title?: string) => {
      const primary = activeTable.fields.find((f) => f.isPrimary) ?? activeTable.fields[0];
      const preset = primary ? { [primary.id]: title ?? '新子任务' } : undefined;
      handleAddRecord(preset, parentId);
    },
    [activeTable.fields, handleAddRecord]
  );

  const handleAppendFilledRecords = useCallback(
    (rows: Array<Record<string, CellValue>>) => {
      if (rows.length === 0) return;
      const now = new Date().toISOString();
      const newRecords: TableRecord[] = rows.map((vals) => ({
        id: uid('rec'),
        values: { ...vals },
        comments: [],
        createdAt: now,
        updatedAt: now,
      }));
      commit((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === prev.activeTableId
            ? { ...t, records: [...t.records, ...newRecords] }
            : t
        ),
        activityLogs: appendLog(
          prev,
          '下拉填充新增',
          `在「${activeTable.name}」下拉自动新增了 ${newRecords.length} 条记录`,
          activeTable.id
        ),
      }));
      showToast(`已自动向下新增 ${newRecords.length} 条记录`);
    },
    [activeTable.id, activeTable.name, commit, showToast]
  );

  const handleInsertRecordRelative = useCallback(
    (anchorRecordId: string, position: 'above' | 'below') => {
      const now = new Date().toISOString();
      const primary = activeTable.fields.find((f) => f.isPrimary) ?? activeTable.fields[0];
      const newRec: TableRecord = {
        id: uid('rec'),
        values: primary ? { [primary.id]: '' } : {},
        comments: [],
        createdAt: now,
        updatedAt: now,
      };
      commit((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== prev.activeTableId) return t;
          const idx = t.records.findIndex((r) => r.id === anchorRecordId);
          const nextRecords = [...t.records];
          if (idx < 0) nextRecords.push(newRec);
          else nextRecords.splice(position === 'above' ? idx : idx + 1, 0, newRec);
          return { ...t, records: nextRecords };
        }),
      }));
      showToast(position === 'above' ? '已在上方插入记录' : '已在下方插入记录');
    },
    [activeTable.fields, commit, showToast]
  );

  const handleReorderRecords = useCallback(
    (sourceId: string, targetId: string) => {
      updateActiveTable((t) => {
        const list = [...t.records];
        const fromIdx = list.findIndex((r) => r.id === sourceId);
        const toIdx = list.findIndex((r) => r.id === targetId);
        if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return t;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        return { ...t, records: list };
      });
    },
    [updateActiveTable]
  );

  const handleDeleteRecords = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      const deletedAt = new Date().toISOString();
      commit((prev) => {
        const tbl = prev.tables.find((t) => t.id === prev.activeTableId);
        const removedItems: TrashItem[] = tbl
          ? tbl.records
              .filter((r) => idSet.has(r.id))
              .map((r) => ({
                id: uid('tr'),
                tableId: tbl.id,
                tableName: tbl.name,
                record: r,
                deletedAt,
              }))
          : [];
        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === prev.activeTableId
              ? { ...t, records: t.records.filter((r) => !idSet.has(r.id)) }
              : t
          ),
          trash: [...removedItems, ...(prev.trash ?? [])].slice(0, 100),
          activityLogs: appendLog(
            prev,
            '移入回收站',
            `从「${tbl?.name ?? ''}」删除了 ${removedItems.length} 条记录`,
            tbl?.id
          ),
        };
      });
      setSelectedRecordIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      showToast(`已移入回收站（${ids.length} 条）`);
    },
    [commit, showToast]
  );

  const handleRestoreTrashItem = useCallback(
    (trashId: string) => {
      const item = (base.trash ?? []).find((t) => t.id === trashId);
      if (!item) return;
      commit((prev) => {
        const targetExists = prev.tables.some((t) => t.id === item.tableId);
        const targetId = targetExists ? item.tableId : prev.activeTableId;
        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === targetId ? { ...t, records: [...t.records, item.record] } : t
          ),
          trash: (prev.trash ?? []).filter((t) => t.id !== trashId),
          activityLogs: appendLog(prev, '恢复记录', `从回收站恢复了 1 条记录到「${item.tableName}」`, targetId),
        };
      });
      showToast('已从回收站恢复记录');
    },
    [base.trash, commit, showToast]
  );

  const handlePermanentDeleteTrashItem = useCallback(
    (trashId: string) => {
      commit((prev) => ({
        ...prev,
        trash: (prev.trash ?? []).filter((t) => t.id !== trashId),
      }));
    },
    [commit]
  );

  const handleEmptyTrash = useCallback(() => {
    commit((prev) => ({
      ...prev,
      trash: [],
      activityLogs: appendLog(prev, '清空回收站', `清空了 ${prev.trash?.length ?? 0} 条回收记录`),
    }));
    showToast('已清空回收站');
  }, [commit, showToast]);

  const handleDuplicateRecords = useCallback(
    (ids: string[]) => {
      const primary = activeTable.fields.find((f) => f.isPrimary) ?? activeTable.fields[0];
      const now = new Date().toISOString();
      updateActiveTable((t) => {
        const copies: TableRecord[] = [];
        for (const id of ids) {
          const orig = t.records.find((r) => r.id === id);
          if (!orig) continue;
          const nextVals = structuredClone(orig.values);
          if (primary && typeof nextVals[primary.id] === 'string' && nextVals[primary.id]) {
            nextVals[primary.id] = `${nextVals[primary.id]} (副本)`;
          }
          copies.push({
            id: uid('rec'),
            values: nextVals,
            comments: [],
            createdAt: now,
            updatedAt: now,
          });
        }
        return { ...t, records: [...t.records, ...copies] };
      });
      showToast(`已复制 ${ids.length} 条记录`);
    },
    [activeTable.fields, updateActiveTable, showToast]
  );

  const handleBatchUpdateStatus = useCallback(
    (ids: string[], fieldId: string, value: CellValue) => {
      const idSet = new Set(ids);
      updateActiveTable((t) => ({
        ...t,
        records: t.records.map((r) =>
          idSet.has(r.id)
            ? {
                ...r,
                values: { ...r.values, [fieldId]: value },
                updatedAt: new Date().toISOString(),
              }
            : r
        ),
      }));
      showToast(`已批量更新 ${ids.length} 条记录`);
    },
    [updateActiveTable, showToast]
  );

  const handleAddComment = useCallback(
    (recordId: string, content: string) => {
      updateActiveTable((t) => ({
        ...t,
        records: t.records.map((r) =>
          r.id === recordId
            ? {
                ...r,
                comments: [
                  ...r.comments,
                  {
                    id: uid('cmt'),
                    authorId: base.members[0]?.id ?? 'u_lin',
                    content,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : r
        ),
      }));
    },
    [updateActiveTable, base.members]
  );

  const handleTriggerAI = useCallback(
    async (recordId: string, field: FieldSchema, signal?: AbortSignal): Promise<boolean> => {
      const rec = derivedRecords.find((r) => r.id === recordId);
      if (!rec) return false;
      const key = `${recordId}:${field.id}`;
      setAiLoadingKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      try {
        const cfg = field.aiConfig ?? {
          mode: 'summary',
          sourceFieldIds: activeTable.fields.filter((f) => f.id !== field.id && f.type !== 'ai').map((f) => f.id).slice(0, 4),
          prompt: '请将以下记录内容浓缩为一句精炼中文摘要（不超过35字），不要输出多余前后缀。',
        };
        const sourceIds =
          cfg.sourceFieldIds.length > 0
            ? cfg.sourceFieldIds
            : activeTable.fields.filter((f) => f.isPrimary).map((f) => f.id);
        const contextText = sourceIds
          .map((sid) => {
            const sf = activeTable.fields.find((f) => f.id === sid);
            if (!sf) return '';
            const txt = getDisplayText(rec.values[sid], sf, base.members, base.tables);
            return txt ? `${sf.name}: ${txt}` : '';
          })
          .filter(Boolean)
          .join('\n');

        const result = await generateAICellApi({
          mode: cfg.mode,
          prompt: cfg.prompt,
          contextText,
          signal,
        });
        handleUpdateCell(recordId, field.id, result);
        return true;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return false;
        showToast(err instanceof Error ? err.message : 'AI 生成失败');
        return false;
      } finally {
        setAiLoadingKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [derivedRecords, activeTable.fields, base.members, base.tables, handleUpdateCell, showToast]
  );

  useEffect(() => {
    triggerAIRef.current = handleTriggerAI;
  }, [handleTriggerAI]);

  const handleBatchFillAI = useCallback(async () => {
    if (aiFields.length === 0) return;
    if (batchAIProgress) {
      batchAbortRef.current?.abort();
      setBatchAIProgress(null);
      showToast('已停止批量 AI 生成');
      return;
    }

    const tasks: Array<{ recordId: string; field: FieldSchema }> = [];
    for (const field of aiFields) {
      for (const rec of filteredRecords) {
        const cur = rec.values[field.id];
        if (!cur || String(cur).trim() === '') {
          tasks.push({ recordId: rec.id, field });
        }
      }
    }
    if (tasks.length === 0) {
      showToast('当前视图的 AI 字段已全部填写');
      return;
    }

    const controller = new AbortController();
    batchAbortRef.current = controller;
    setBatchAIProgress({ done: 0, total: tasks.length });

    let successCount = 0;
    for (let i = 0; i < tasks.length; i++) {
      if (controller.signal.aborted) break;
      const ok = await handleTriggerAI(tasks[i].recordId, tasks[i].field, controller.signal);
      if (ok) successCount++;
      setBatchAIProgress({ done: i + 1, total: tasks.length });
      if (!ok && !controller.signal.aborted) {
        break;
      }
    }

    setBatchAIProgress(null);
    batchAbortRef.current = null;
    if (successCount > 0) {
      showToast(`已完成 ${successCount} 个单元格的 AI 填充`);
    }
  }, [aiFields, batchAIProgress, filteredRecords, handleTriggerAI, showToast]);

  // Field handlers (with bidirectional relation creation)
  const handleSaveField = useCallback(
    (field: FieldSchema) => {
      let createdReverse = false;
      commit((prev) => {
        const activeTbl = prev.tables.find((t) => t.id === prev.activeTableId);
        if (!activeTbl) return prev;
        let nextField: FieldSchema = { ...field };
        let reverseToAdd: { tableId: string; field: FieldSchema } | null = null;

        if (
          nextField.type === 'relation' &&
          nextField.relationBidirectional &&
          nextField.relationTableId &&
          nextField.relationTableId !== activeTbl.id &&
          !nextField.reverseFieldId
        ) {
          const targetTableId = nextField.relationTableId;
          const revId = uid('f');
          nextField = { ...nextField, reverseFieldId: revId };
          reverseToAdd = {
            tableId: targetTableId,
            field: {
              id: revId,
              name: `关联-${activeTbl.name}`,
              type: 'relation',
              width: 180,
              relationTableId: activeTbl.id,
              relationBidirectional: true,
              reverseFieldId: nextField.id,
            },
          };
          createdReverse = true;
        }

        const exists = activeTbl.fields.some((f) => f.id === nextField.id);
        const existingField = exists
          ? activeTbl.fields.find((f) => f.id === nextField.id)
          : undefined;
        const typeChanged = Boolean(existingField && existingField.type !== nextField.type);

        // Smooth value conversion when changing field type
        let convertedRecords: TableRecord[] | null = null;
        if (typeChanged && existingField) {
          const baseOpts: SelectOption[] = nextField.options ? [...nextField.options] : [];
          const optMap = new Map<string, string>(baseOpts.map((o) => [o.label, o.id]));

          const ensureOption = (label: string): string => {
            const existing = optMap.get(label);
            if (existing) return existing;
            const id = uid('opt');
            const color: OptionColorKey =
              OPTION_COLOR_KEYS[baseOpts.length % OPTION_COLOR_KEYS.length];
            baseOpts.push({ id, label, color });
            optMap.set(label, id);
            return id;
          };

          convertedRecords = activeTbl.records.map((r) => {
            const raw = r.values[nextField.id];
            const text = getDisplayText(raw, existingField, prev.members, prev.tables).trim();
            let nextVal: CellValue = raw;

            if (nextField.type === 'select') {
              nextVal = text ? ensureOption(text.slice(0, 30)) : null;
            } else if (nextField.type === 'multiSelect') {
              const parts = text
                .split(/[,，、;；]/)
                .map((s) => s.trim())
                .filter(Boolean);
              nextVal = parts.map((p) => ensureOption(p.slice(0, 30)));
            } else if (nextField.type === 'number') {
              const n = Number(text.replace(/[,¥%\s]/g, ''));
              nextVal = text && Number.isFinite(n) ? n : null;
            } else if (nextField.type === 'rating') {
              const n = Number(text);
              nextVal = Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0;
            } else if (nextField.type === 'progress') {
              const n = Number(text.replace(/%/g, ''));
              nextVal = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
            } else if (nextField.type === 'checkbox') {
              nextVal = /^(true|1|是|✓|yes|已完成)$/i.test(text);
            } else if (
              nextField.type === 'text' ||
              nextField.type === 'longText' ||
              nextField.type === 'url' ||
              nextField.type === 'email' ||
              nextField.type === 'phone' ||
              nextField.type === 'date'
            ) {
              nextVal = text;
            }

            return {
              ...r,
              values: { ...r.values, [nextField.id]: nextVal },
            };
          });

          if (nextField.type === 'select' || nextField.type === 'multiSelect') {
            nextField = { ...nextField, options: baseOpts };
          }
        }

        let rewrittenFormulaCount = 0;
        const renamedOld =
          existingField && existingField.name !== nextField.name
            ? existingField.name
            : null;
        const nextTables = prev.tables.map((t) => {
          if (t.id === activeTbl.id) {
            const rawFields = exists
              ? t.fields.map((f) => (f.id === nextField.id ? nextField : f))
              : [...t.fields, nextField];
            const nextFields = renamedOld
              ? rawFields.map((f) => {
                  if (f.type !== 'formula' || typeof f.formula !== 'string') return f;
                  const token = `{${renamedOld}}`;
                  if (!f.formula.includes(token)) return f;
                  rewrittenFormulaCount += 1;
                  return {
                    ...f,
                    formula: f.formula.split(token).join(`{${nextField.name}}`),
                  };
                })
              : rawFields;
            const nextViews = exists
              ? t.views
              : t.views.map((v) => ({
                  ...v,
                  fieldOrder: [...v.fieldOrder, nextField.id],
                }));
            return {
              ...t,
              fields: nextFields,
              views: nextViews,
              records: convertedRecords ?? t.records,
            };
          }
          if (reverseToAdd && t.id === reverseToAdd.tableId) {
            return {
              ...t,
              fields: [...t.fields, reverseToAdd.field],
              views: t.views.map((v) => ({
                ...v,
                fieldOrder: [...v.fieldOrder, reverseToAdd!.field.id],
              })),
            };
          }
          return t;
        });

        return {
          ...prev,
          tables: nextTables,
          activityLogs: appendLog(
            prev,
            exists ? '编辑字段' : '新增字段',
            `「${activeTbl.name}」${exists ? '更新' : '创建'}了字段「${nextField.name}」${
              rewrittenFormulaCount > 0 ? `（同步更新 ${rewrittenFormulaCount} 个公式引用）` : ''
            }`,
            activeTbl.id
          ),
        };
      });
      showToast(
        createdReverse
          ? `已创建双向关联字段「${field.name}」并同步目标表`
          : fieldModal?.mode === 'edit'
            ? '字段已更新（公式引用已自动同步）'
            : `已添加字段「${field.name}」`
      );
    },
    [commit, fieldModal, showToast]
  );

  const handleDeleteField = useCallback(
    (fieldId: string) => {
      updateActiveTable((t) => ({
        ...t,
        fields: t.fields.filter((f) => f.id !== fieldId),
        views: t.views.map((v) => ({
          ...v,
          fieldOrder: v.fieldOrder.filter((id) => id !== fieldId),
          hiddenFieldIds: v.hiddenFieldIds.filter((id) => id !== fieldId),
          filters: v.filters.filter((f) => f.fieldId !== fieldId),
          sorts: v.sorts.filter((s) => s.fieldId !== fieldId),
          groupByFieldId: v.groupByFieldId === fieldId ? null : v.groupByFieldId,
        })),
      }));
      showToast('已删除字段');
    },
    [updateActiveTable, showToast]
  );

  const handleResizeField = useCallback(
    (fieldId: string, width: number) => {
      updateActiveTable(
        (t) => ({
          ...t,
          fields: t.fields.map((f) => (f.id === fieldId ? { ...f, width } : f)),
        }),
        false
      );
    },
    [updateActiveTable]
  );

  const handleReorderFields = useCallback(
    (sourceId: string, targetId: string) => {
      const current = orderedFields.map((f) => f.id);
      const fromIdx = current.indexOf(sourceId);
      const toIdx = current.indexOf(targetId);
      if (fromIdx < 0 || toIdx < 0) return;
      current.splice(fromIdx, 1);
      current.splice(toIdx, 0, sourceId);
      updateActiveView({ fieldOrder: current });
    },
    [orderedFields, updateActiveView]
  );

  const handleAddOption = useCallback(
    (fieldId: string, option: SelectOption) => {
      updateActiveTable((t) => ({
        ...t,
        fields: t.fields.map((f) =>
          f.id === fieldId
            ? { ...f, options: [...(f.options ?? []), option] }
            : f
        ),
      }));
    },
    [updateActiveTable]
  );

  // Table & View management
  const handleCreateTable = () => {
    const newTblId = uid('tbl');
    const primaryId = uid('f');
    const statusId = uid('f');
    const ownerId = uid('f');
    const dateId = uid('f');
    const viewId = uid('v');
    const newTable: DataTable = {
      id: newTblId,
      name: `数据表 ${base.tables.length + 1}`,
      icon: 'table',
      description: '新建自定义数据表',
      activeViewId: viewId,
      fields: [
        { id: primaryId, name: '标题', type: 'text', width: 240, isPrimary: true },
        {
          id: statusId,
          name: '状态',
          type: 'select',
          width: 120,
          options: [
            { id: uid('opt'), label: '待处理', color: 'slate' },
            { id: uid('opt'), label: '进行中', color: 'blue' },
            { id: uid('opt'), label: '已完成', color: 'emerald' },
          ],
        },
        { id: ownerId, name: '负责人', type: 'owner', width: 120 },
        { id: dateId, name: '日期', type: 'date', width: 124 },
      ],
      views: [
        {
          id: viewId,
          name: '表格视图',
          type: 'grid',
          hiddenFieldIds: [],
          fieldOrder: [primaryId, statusId, ownerId, dateId],
          filters: [],
          filterConjunction: 'and',
          sorts: [],
          groupByFieldId: null,
          rowHeight: 'medium',
          freezeFirstCol: true,
          aggregations: { [primaryId]: 'count' },
        },
      ],
      records: [
        {
          id: uid('rec'),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          values: { [primaryId]: '第一条示例记录' },
          comments: [],
        },
      ],
    };
    commit((prev) => ({
      ...prev,
      activeTableId: newTblId,
      tables: [...prev.tables, newTable],
    }));
    setSelectedRecordIds(new Set());
    showToast(`已创建「${newTable.name}」`);
  };

  const handleDeleteTable = (tableId: string) => {
    if (base.tables.length <= 1) {
      showToast('至少保留一个数据表');
      return;
    }
    commit((prev) => {
      const remaining = prev.tables.filter((t) => t.id !== tableId);
      const nextActive =
        prev.activeTableId === tableId ? remaining[0].id : prev.activeTableId;
      return { ...prev, tables: remaining, activeTableId: nextActive };
    });
    setSelectedRecordIds(new Set());
    showToast('已删除数据表');
  };

  const handleAddView = (type: ViewType) => {
    const labelMap: Record<ViewType, string> = {
      grid: '表格视图',
      kanban: '看板视图',
      gallery: '画册视图',
      gantt: '甘特图',
      calendar: '日历视图',
      dashboard: '仪表盘',
      form: '表单收集',
    };
    const newId = uid('v');
    const firstSelect = activeTable.fields.find((f) => f.type === 'select');
    const firstDate = activeTable.fields.find((f) => f.type === 'date' || f.type === 'dateRange');
    const firstDateRange = activeTable.fields.find((f) => f.type === 'dateRange');
    const firstAttachment = activeTable.fields.find((f) => f.type === 'attachment');

    const newView: TableView = {
      id: newId,
      name: `${labelMap[type]} ${activeTable.views.length + 1}`,
      type,
      hiddenFieldIds: [],
      fieldOrder: activeTable.fields.map((f) => f.id),
      filters: [],
      filterConjunction: 'and',
      sorts: [],
      groupByFieldId: null,
      rowHeight: 'medium',
      freezeFirstCol: true,
      kanbanGroupByFieldId: firstSelect?.id ?? null,
      galleryCoverFieldId: firstAttachment?.id ?? null,
      ganttDateFieldId: firstDateRange?.id ?? null,
      ganttColorFieldId: firstSelect?.id ?? null,
      calendarDateFieldId: firstDate?.id ?? null,
      calendarMode: 'month',
      dashboardWidgets:
        type === 'dashboard'
          ? [
              { id: uid('w'), title: '记录总数', type: 'kpi', metric: 'count', span: 3 },
              ...(firstSelect
                ? [{ id: uid('w'), title: `按${firstSelect.name}分布`, type: 'bar' as const, fieldId: firstSelect.id, metric: 'count' as const, span: 6 as const }]
                : []),
            ]
          : undefined,
      formTitle: `${activeTable.name}收集表`,
      formDescription: '填写以下内容，提交后将自动录入数据表。',
      aggregations: {},
    };
    updateActiveTable((t) => ({
      ...t,
      activeViewId: newId,
      views: [...t.views, newView],
    }));
    setOpenPopover(null);
    showToast(`已新建「${newView.name}」`);
  };

  const handleDeleteView = (viewId: string) => {
    if (activeTable.views.length <= 1) {
      showToast('至少保留一个视图');
      return;
    }
    updateActiveTable((t) => {
      const remaining = t.views.filter((v) => v.id !== viewId);
      const nextActive = t.activeViewId === viewId ? remaining[0].id : t.activeViewId;
      return { ...t, views: remaining, activeViewId: nextActive };
    });
  };

  const handleRenameView = (viewId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    updateActiveTable((t) => ({
      ...t,
      views: t.views.map((v) => (v.id === viewId ? { ...v, name: trimmed } : v)),
    }));
  };

  const handleDuplicateView = (viewId: string) => {
    const src = activeTable.views.find((v) => v.id === viewId);
    if (!src) return;
    const copy: TableView = {
      ...structuredClone(src),
      id: uid('v'),
      name: `${src.name} (副本)`,
    };
    updateActiveTable((t) => {
      const idx = t.views.findIndex((v) => v.id === viewId);
      const nextViews = [...t.views];
      nextViews.splice(idx + 1, 0, copy);
      return { ...t, views: nextViews, activeViewId: copy.id };
    });
    showToast(`已复制视图「${copy.name}」`);
  };

  const handleReorderViews = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    updateActiveTable((t) => {
      const list = [...t.views];
      const fromIdx = list.findIndex((v) => v.id === sourceId);
      const toIdx = list.findIndex((v) => v.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return t;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return { ...t, views: list };
    });
  };

  // Multi-base workspace actions
  const handleSelectBase = async (baseId: string) => {
    try {
      const res = await fetchBaseByIdApi(baseId);
      setBase(res.base);
      setPast([]);
      setFuture([]);
      setSelectedRecordIds(new Set());
      setDetailRecordId(null);
      setBaseSwitcherOpen(false);
      showToast(`已切换至「${res.base.title}」`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换失败');
    }
  };

  const handleCreateBase = async (title: string) => {
    try {
      const created = await createBaseApi(title);
      setBase(created);
      setPast([]);
      setFuture([]);
      setSelectedRecordIds(new Set());
      setDetailRecordId(null);
      await refreshBaseSummaries();
      setBaseSwitcherOpen(false);
      showToast(`已新建「${created.title}」`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '新建失败');
    }
  };

  const handleDeleteBase = async (baseId: string) => {
    try {
      await deleteBaseApi(baseId);
      await refreshBaseSummaries();
      if (base.id === baseId) {
        const res = await fetchBase();
        setBase(res.base);
        setPast([]);
        setFuture([]);
        setSelectedRecordIds(new Set());
        setDetailRecordId(null);
      }
      showToast('已删除多维表格');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败');
    }
  };

  // Standalone Form Mode (?form=<viewId>)
  if (standaloneFormViewId) {
    let matchedTable: DataTable | undefined;
    let matchedView: TableView | undefined;
    for (const t of base.tables) {
      const v = t.views.find((vw) => vw.id === standaloneFormViewId && vw.type === 'form');
      if (v) {
        matchedTable = t;
        matchedView = v;
        break;
      }
    }
    if (matchedTable && matchedView) {
      const targetTable = matchedTable;
      return (
        <FormView
          standalone
          fields={targetTable.fields}
          view={matchedView}
          members={base.members}
          onSubmitRecord={(vals) => {
            const primary = targetTable.fields.find((f) => f.isPrimary) ?? targetTable.fields[0];
            const now = new Date().toISOString();
            const newRec: TableRecord = {
              id: uid('rec'),
              values: { ...(primary ? { [primary.id]: '' } : {}), ...vals },
              comments: [],
              createdAt: now,
              updatedAt: now,
            };
            commit((prev) => ({
              ...prev,
              tables: prev.tables.map((t) =>
                t.id === targetTable.id ? { ...t, records: [...t.records, newRec] } : t
              ),
              activityLogs: appendLog(prev, '表单提交', `通过独立表单向「${targetTable.name}」提交了 1 条记录`, targetTable.id),
            }));
            runAutomationsForEvent('recordCreated', targetTable.id, newRec);
          }}
          onUpdateFormMeta={() => {}}
          onJumpToGrid={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('form');
            window.location.href = url.toString();
          }}
        />
      );
    }
  }

  return (
    <div
      className="h-screen w-screen flex flex-col bg-white overflow-hidden"
      onClick={() => {
        setOpenPopover(null);
        setMobileMoreOpen(false);
      }}
    >
      {/* 1. Top Navigation Bar (52px Feishu Native Header) */}
      <header className="h-[52px] shrink-0 px-4 border-b border-[#DEE0E3] bg-white flex items-center justify-between gap-3 z-40">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-1.5 rounded-md text-[#646A73] hover:bg-[#F5F6F7] transition-colors shrink-0"
            title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          {/* Clean Bitable Brand Mark */}
          <div className="w-7 h-7 rounded-md bg-[#3370FF] text-white flex items-center justify-center shrink-0">
            <Columns2 className="w-4 h-4" />
          </div>

          <input
            type="text"
            value={base.title}
            onChange={(e) =>
              commit((prev) => ({ ...prev, title: e.target.value }), false)
            }
            aria-label="多维表格名称"
            className="text-[15px] font-semibold text-[#1F2329] bg-transparent hover:bg-[#F5F6F7] focus:bg-[#F5F6F7] rounded px-1.5 py-0.5 outline-none truncate max-w-[220px] sm:max-w-[300px]"
          />

          <button
            type="button"
            onClick={() =>
              commit((prev) => ({ ...prev, isStarred: !prev.isStarred }), false)
            }
            title={base.isStarred ? '取消收藏' : '收藏'}
            className="p-1 rounded hover:bg-[#F5F6F7] transition-colors shrink-0"
          >
            <Star
              className={`w-4 h-4 ${
                base.isStarred
                  ? 'fill-[#F5B041] text-[#F5B041]'
                  : 'text-[#8F959E]'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              void refreshBaseSummaries();
              setBaseSwitcherOpen(true);
            }}
            className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[12px] font-medium text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329] transition-colors whitespace-nowrap shrink-0"
            title="切换或新建多维表格"
          >
            <FolderKanban className="w-3.5 h-3.5" />
            工作台
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => {
              void refreshBaseSummaries();
              setCommandPaletteOpen(true);
            }}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-[#F7F8FA] text-[12px] text-[#646A73] hover:bg-[#EBEDF0] hover:text-[#1F2329] transition-colors whitespace-nowrap shrink-0"
            title="全局命令面板 (Ctrl+K)"
          >
            <Command className="w-3.5 h-3.5" />
            <span>搜索</span>
            <kbd className="font-mono text-[10px] px-1 rounded bg-white border border-[#DEE0E3]">
              ⌘K
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => setTodayFocusOpen(true)}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] transition-colors whitespace-nowrap shrink-0"
            title="跨表今日焦点"
          >
            <Target className="w-3.5 h-3.5 text-[#E5484D]" />
            今日焦点
          </button>
          <button
            type="button"
            onClick={() => setMembersOpen(true)}
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] transition-colors whitespace-nowrap shrink-0"
            title="成员管理"
          >
            <Users className="w-3.5 h-3.5 text-[#646A73]" />
            成员
          </button>
          <button
            type="button"
            onClick={() => setAutomationsOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] transition-colors whitespace-nowrap shrink-0"
            title="自动化规则"
          >
            <Zap className="w-3.5 h-3.5 text-[#3370FF]" />
            自动化
          </button>
          <button
            type="button"
            onClick={() => setTrashOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] transition-colors whitespace-nowrap shrink-0"
            title="回收站与操作日志"
          >
            <History className="w-3.5 h-3.5 text-[#646A73]" />
            日志
            {(base.trash?.length ?? 0) > 0 && (
              <span className="font-mono text-[11px] text-[#C02E2E] tabular-nums">
                ({base.trash?.length})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setJsonModalOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5 text-[#646A73]" />
            数据 / Excel
          </button>

          {/* Mobile "更多" menu exposing AI & workspace tools */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMobileMoreOpen((v) => !v);
              }}
              className="inline-flex items-center justify-center p-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] hover:bg-[#F5F6F7]"
              title="更多功能"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {mobileMoreOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="fixed right-3 top-[54px] z-[80] w-48 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_10px_28px_rgba(31,35,41,0.18)] py-1 text-[13px]"
              >
                {[
                  { label: '命令搜索 (⌘K)', icon: <Command className="w-3.5 h-3.5" />, run: () => { void refreshBaseSummaries(); setCommandPaletteOpen(true); } },
                  { label: '今日焦点', icon: <Target className="w-3.5 h-3.5 text-[#E5484D]" />, run: () => setTodayFocusOpen(true) },
                  { label: '成员管理', icon: <Users className="w-3.5 h-3.5" />, run: () => setMembersOpen(true) },
                  { label: 'AI 录表', icon: <Sparkles className="w-3.5 h-3.5 text-[#245BDB]" />, run: () => setAiRecordOpen(true) },
                  { label: 'AI 问答', icon: <MessageSquareText className="w-3.5 h-3.5 text-[#245BDB]" />, run: () => setNlQueryOpen(true) },
                  { label: 'AI 清洗', icon: <Wand2 className="w-3.5 h-3.5 text-[#245BDB]" />, run: () => setAiCleanOpen(true) },
                  { label: '查找替换', icon: <Replace className="w-3.5 h-3.5" />, run: () => setFindReplaceOpen(true) },
                  { label: '自动化', icon: <Zap className="w-3.5 h-3.5 text-[#3370FF]" />, run: () => setAutomationsOpen(true) },
                  { label: '回收站与日志', icon: <History className="w-3.5 h-3.5" />, run: () => setTrashOpen(true) },
                  { label: '数据 / Excel', icon: <Database className="w-3.5 h-3.5" />, run: () => setJsonModalOpen(true) },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      item.run();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-[#1F2329] hover:bg-[#F5F6F7]"
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleAddRecord()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#3370FF] text-white text-[12.5px] font-medium hover:bg-[#245BDB] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            添加记录
          </button>
        </div>
      </header>

      {/* 2. Main Body: Left Sidebar + Right Workspace */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* Mobile Backdrop */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 top-[52px] z-30 bg-black/25 lg:hidden"
          />
        )}
        {/* Left Sidebar: Tables Switcher (drawer on < lg) */}
        {sidebarOpen && (
          <aside className="fixed lg:static top-[52px] bottom-0 left-0 z-40 w-[236px] shrink-0 bg-[#F7F8FA] border-r border-[#DEE0E3] flex flex-col select-none shadow-lg lg:shadow-none">
            <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2">
              <span className="text-[12px] font-medium text-[#646A73]">
                数据表（{base.tables.length}）
              </span>
              <button
                type="button"
                onClick={handleCreateTable}
                title="新建数据表"
                className="p-1 rounded hover:bg-[#EBEDF0] text-[#646A73] hover:text-[#3370FF] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-2 space-y-0.5">
              {base.tables.map((tbl) => {
                const isActive = tbl.id === activeTable.id;
                const isRenaming = editingTableId === tbl.id;

                return (
                  <div
                    key={tbl.id}
                    onClick={() => {
                      commit((prev) => ({ ...prev, activeTableId: tbl.id }), false);
                      setSelectedRecordIds(new Set());
                      setDetailRecordId(null);
                      setSearchQuery('');
                    }}
                    onDoubleClick={() => {
                      setEditingTableId(tbl.id);
                      setTableNameDraft(tbl.name);
                    }}
                    className={`group flex items-center gap-2 px-2.5 py-2 rounded-md cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#EBF2FF] text-[#245BDB] font-medium'
                        : 'text-[#1F2329] hover:bg-[#ECEEF1]'
                    }`}
                  >
                    <TableIcon
                      icon={tbl.icon}
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#3370FF]' : 'text-[#646A73]'
                      }`}
                    />
                    {isRenaming ? (
                      <input
                        autoFocus
                        type="text"
                        value={tableNameDraft}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setTableNameDraft(e.target.value)}
                        onBlur={() => {
                          const trimmed = tableNameDraft.trim();
                          if (trimmed) {
                            commit((prev) => ({
                              ...prev,
                              tables: prev.tables.map((t) =>
                                t.id === tbl.id ? { ...t, name: trimmed } : t
                              ),
                            }));
                          }
                          setEditingTableId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                          } else if (e.key === 'Escape') {
                            setEditingTableId(null);
                          }
                        }}
                        className="flex-1 min-w-0 bg-white border border-[#3370FF] rounded px-1 py-0.5 text-[13px] outline-none text-[#1F2329]"
                      />
                    ) : (
                      <span className="flex-1 text-[13px] truncate">{tbl.name}</span>
                    )}

                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isActive ? 'text-[#3370FF]/80' : 'text-[#8F959E]'
                      } group-hover:hidden`}
                    >
                      {tbl.records.length}
                    </span>

                    {base.tables.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteTable(tbl.id);
                        }}
                        title="删除数据表"
                        className="hidden group-hover:inline-flex p-0.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-white/80"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={handleCreateTable}
                className="mt-1 w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#646A73] hover:bg-[#ECEEF1] hover:text-[#1F2329] transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>新建数据表</span>
              </button>
              <button
                type="button"
                onClick={() => setAiModalOpen(true)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#245BDB] hover:bg-[#EBF2FF] transition-colors font-medium"
              >
                <Sparkles className="w-4 h-4" />
                <span>AI 智能建表</span>
              </button>
              <button
                type="button"
                onClick={() => setTemplatesOpen(true)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#4E5969] hover:bg-[#ECEEF1] hover:text-[#1F2329] transition-colors"
              >
                <LayoutGrid className="w-4 h-4" />
                <span>模板中心</span>
              </button>
              <div className="my-1.5 border-t border-[#EBEDF0]" />
              <button
                type="button"
                onClick={() => setTodayFocusOpen(true)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#4E5969] hover:bg-[#ECEEF1] hover:text-[#1F2329] transition-colors"
              >
                <Target className="w-4 h-4 text-[#E5484D]" />
                <span>今日焦点</span>
              </button>
              <button
                type="button"
                onClick={() => setMembersOpen(true)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#4E5969] hover:bg-[#ECEEF1] hover:text-[#1F2329] transition-colors"
              >
                <Users className="w-4 h-4" />
                <span>成员管理</span>
              </button>
            </div>

            <div className="p-3 border-t border-[#EBEDF0] text-[11.5px] text-[#8F959E] space-y-1.5">
              <div className="truncate font-medium text-[#646A73]">
                {activeTable.name}
              </div>
              <div className="leading-relaxed line-clamp-2">
                {activeTable.description}
              </div>
              <div className="pt-1 flex items-center justify-between text-[11px] text-[#8F959E]">
                <span>
                  {backendHealth?.mode === 'goatbase'
                    ? 'GoatBase 后端'
                    : '本地服务端存储'}
                </span>
                <span>
                  {syncState === 'saving'
                    ? '保存中…'
                    : syncState === 'error'
                      ? '离线缓存'
                      : '已同步'}
                </span>
              </div>
            </div>
          </aside>
        )}

        {/* Right Main Workspace */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-white overflow-hidden">
          {/* View Tab Bar (40px) */}
          <div className="h-[40px] shrink-0 px-3 border-b border-[#EBEDF0] flex items-center gap-1 overflow-x-auto bg-white">
            {activeTable.views.map((v) => {
              const active = v.id === activeView.id;
              const isEditing = editingViewId === v.id;
              return (
                <div
                  key={v.id}
                  draggable={!isEditing}
                  onDragStart={() => setDragViewId(v.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragViewId && dragViewId !== v.id) setDragOverViewId(v.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverViewId === v.id) setDragOverViewId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragViewId && dragViewId !== v.id) {
                      handleReorderViews(dragViewId, v.id);
                    }
                    setDragViewId(null);
                    setDragOverViewId(null);
                  }}
                  onDragEnd={() => {
                    setDragViewId(null);
                    setDragOverViewId(null);
                  }}
                  onClick={() => {
                    updateActiveTable((t) => ({ ...t, activeViewId: v.id }), false);
                    setOpenPopover(null);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingViewId(v.id);
                    setViewNameDraft(v.name);
                  }}
                  title="双击重命名，拖拽调整顺序"
                  className={`group relative h-full inline-flex items-center gap-1.5 px-3 text-[13px] cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-[#3370FF] font-semibold'
                      : 'text-[#646A73] hover:text-[#1F2329] hover:bg-[#F5F6F7]'
                  } ${dragOverViewId === v.id ? 'border-l-2 border-[#3370FF]' : ''}`}
                >
                  <ViewTypeIcon
                    type={v.type}
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-[#3370FF]' : 'text-[#8F959E]'
                    }`}
                  />
                  {isEditing ? (
                    <input
                      autoFocus
                      type="text"
                      value={viewNameDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setViewNameDraft(e.target.value)}
                      onBlur={() => {
                        handleRenameView(v.id, viewNameDraft);
                        setEditingViewId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleRenameView(v.id, viewNameDraft);
                          setEditingViewId(null);
                        } else if (e.key === 'Escape') {
                          setEditingViewId(null);
                        }
                      }}
                      className="w-24 px-1 py-0.5 text-[12.5px] bg-white border border-[#3370FF] rounded outline-none text-[#1F2329] font-normal"
                    />
                  ) : (
                    <span>{v.name}</span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDuplicateView(v.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 ml-0.5 p-0.5 rounded hover:bg-[#DEE0E3] text-[#8F959E] hover:text-[#1F2329]"
                    title="复制视图"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  {activeTable.views.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteView(v.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#DEE0E3] text-[#8F959E] hover:text-[#1F2329]"
                      title="删除视图"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full bg-[#3370FF]" />
                  )}
                </div>
              );
            })}

            {/* Add View Menu (fixed viewport positioning to prevent overflow-x clipping) */}
            <div className="relative ml-1 shrink-0">
              <button
                ref={addViewBtnRef}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (openPopover === 'addView') {
                    setOpenPopover(null);
                    setAddViewMenuPos(null);
                  } else {
                    const rect = addViewBtnRef.current?.getBoundingClientRect();
                    if (rect) {
                      const left = Math.min(
                        Math.max(8, rect.left),
                        window.innerWidth - 172
                      );
                      setAddViewMenuPos({ top: rect.bottom + 4, left });
                    }
                    setOpenPopover('addView');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12.5px] text-[#646A73] hover:text-[#3370FF] hover:bg-[#F5F6F7] whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                添加视图
              </button>
            </div>
          </div>

          {openPopover === 'addView' && addViewMenuPos && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ top: addViewMenuPos.top, left: addViewMenuPos.left }}
              className="fixed z-[70] w-40 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_10px_28px_rgba(31,35,41,0.16)] py-1 animate-fade-in-scale"
            >
              {VIEW_TYPE_LABELS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => {
                    handleAddView(item.type);
                    setAddViewMenuPos(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-[13px] text-[#1F2329] hover:bg-[#F5F6F7] text-left"
                >
                  <ViewTypeIcon
                    type={item.type}
                    className="w-3.5 h-3.5 text-[#3370FF]"
                  />
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Native Interactive Toolbar (hidden in Form view for clean focus) */}
          {activeView.type !== 'form' && (
            <div className="h-[44px] shrink-0 px-3 border-b border-[#EBEDF0] bg-white flex items-center justify-between gap-2 z-30">
              <div className="flex items-center gap-1 flex-wrap">
                {/* Field Configuration */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenPopover(openPopover === 'fields' ? null : 'fields');
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                      activeView.hiddenFieldIds.length > 0 || openPopover === 'fields'
                        ? 'bg-[#EBF2FF] text-[#245BDB]'
                        : 'text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329]'
                    }`}
                  >
                    <Rows3 className="w-3.5 h-3.5" />
                    字段配置
                    {activeView.hiddenFieldIds.length > 0 && (
                      <span className="font-mono text-[11px] tabular-nums">
                        ({activeView.hiddenFieldIds.length}隐藏)
                      </span>
                    )}
                  </button>
                  {openPopover === 'fields' && (
                    <FieldsPopover
                      fields={orderedFields}
                      view={activeView}
                      onToggleHide={(fieldId) => {
                        const set = new Set(activeView.hiddenFieldIds);
                        if (set.has(fieldId)) set.delete(fieldId);
                        else set.add(fieldId);
                        updateActiveView({ hiddenFieldIds: Array.from(set) });
                      }}
                      onToggleFreeze={() =>
                        updateActiveView({ freezeFirstCol: !activeView.freezeFirstCol })
                      }
                      onShowAll={() => updateActiveView({ hiddenFieldIds: [] })}
                      onOpenAddField={() => {
                        setOpenPopover(null);
                        setFieldModal({ mode: 'create' });
                      }}
                    />
                  )}
                </div>

                {/* Filter */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenPopover(openPopover === 'filter' ? null : 'filter');
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                      activeView.filters.length > 0 || openPopover === 'filter'
                        ? 'bg-[#EBF2FF] text-[#245BDB]'
                        : 'text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329]'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    筛选
                    {activeView.filters.length > 0 && (
                      <span className="font-mono text-[11px] tabular-nums">
                        ({activeView.filters.length})
                      </span>
                    )}
                  </button>
                  {openPopover === 'filter' && (
                    <FilterPopover
                      fields={orderedFields}
                      members={base.members}
                      filters={activeView.filters}
                      conjunction={activeView.filterConjunction}
                      onChangeFilters={(next: FilterRule[]) =>
                        updateActiveView({ filters: next })
                      }
                      onChangeConjunction={(next) =>
                        updateActiveView({ filterConjunction: next })
                      }
                    />
                  )}
                </div>

                {/* Group (Grid View) */}
                {activeView.type === 'grid' && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenPopover(openPopover === 'group' ? null : 'group');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                        activeView.groupByFieldId || openPopover === 'group'
                          ? 'bg-[#EBF2FF] text-[#245BDB]'
                          : 'text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329]'
                      }`}
                    >
                      <Group className="w-3.5 h-3.5" />
                      分组
                      {activeView.groupByFieldId && (
                        <span className="text-[11.5px]">
                          ·{' '}
                          {activeTable.fields.find(
                            (f) => f.id === activeView.groupByFieldId
                          )?.name ?? ''}
                        </span>
                      )}
                    </button>
                    {openPopover === 'group' && (
                      <GroupPopover
                        fields={orderedFields}
                        groupByFieldId={activeView.groupByFieldId}
                        onSelectGroup={(fid) => {
                          updateActiveView({ groupByFieldId: fid });
                          setOpenPopover(null);
                        }}
                      />
                    )}
                  </div>
                )}

                {/* Sort */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenPopover(openPopover === 'sort' ? null : 'sort');
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                      activeView.sorts.length > 0 || openPopover === 'sort'
                        ? 'bg-[#EBF2FF] text-[#245BDB]'
                        : 'text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329]'
                    }`}
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    排序
                    {activeView.sorts.length > 0 && (
                      <span className="font-mono text-[11px] tabular-nums">
                        ({activeView.sorts.length})
                      </span>
                    )}
                  </button>
                  {openPopover === 'sort' && (
                    <SortPopover
                      fields={orderedFields}
                      sorts={activeView.sorts}
                      onChangeSorts={(next: SortRule[]) =>
                        updateActiveView({ sorts: next })
                      }
                    />
                  )}
                </div>

                {/* Row Height & Conditional Formatting (Grid only) */}
                {activeView.type === 'grid' && (
                  <>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenPopover(
                            openPopover === 'rowHeight' ? null : 'rowHeight'
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                          openPopover === 'rowHeight'
                            ? 'bg-[#EBF2FF] text-[#245BDB]'
                            : 'text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329]'
                        }`}
                      >
                        行高
                      </button>
                      {openPopover === 'rowHeight' && (
                        <RowHeightPopover
                          value={activeView.rowHeight}
                          onChange={(next: RowHeightMode) => {
                            updateActiveView({ rowHeight: next });
                            setOpenPopover(null);
                          }}
                        />
                      )}
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenPopover(
                            openPopover === 'condFormat' ? null : 'condFormat'
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                          (activeView.conditionalFormats?.length ?? 0) > 0 ||
                          openPopover === 'condFormat'
                            ? 'bg-[#EBF2FF] text-[#245BDB]'
                            : 'text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329]'
                        }`}
                      >
                        <Paintbrush className="w-3.5 h-3.5" />
                        填色
                        {(activeView.conditionalFormats?.length ?? 0) > 0 && (
                          <span className="font-mono text-[11px] tabular-nums">
                            ({activeView.conditionalFormats?.length})
                          </span>
                        )}
                      </button>
                      {openPopover === 'condFormat' && (
                        <ConditionalFormatPopover
                          fields={orderedFields}
                          rules={activeView.conditionalFormats ?? []}
                          onChangeRules={(next: ConditionalFormatRule[]) =>
                            updateActiveView({ conditionalFormats: next })
                          }
                        />
                      )}
                    </div>
                  </>
                )}

                {/* Batch AI Fill button when active table has AI fields */}
                {activeView.type === 'grid' && aiFields.length > 0 && (
                  <button
                    type="button"
                    onClick={handleBatchFillAI}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                      batchAIProgress
                        ? 'bg-[#FEECEC] text-[#C02E2E] hover:bg-[#FCDADA]'
                        : 'text-[#245BDB] hover:bg-[#EBF2FF]'
                    }`}
                  >
                    {batchAIProgress ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        填充中 {batchAIProgress.done}/{batchAIProgress.total}
                        <Square className="w-3 h-3 ml-0.5 fill-current" />
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        AI 批量填充
                      </>
                    )}
                  </button>
                )}

                <span className="hidden lg:inline-block w-px h-4 bg-[#EBEDF0] mx-0.5" />
                <button
                  type="button"
                  onClick={() => setFindReplaceOpen(true)}
                  title="查找与替换 (Ctrl+F)"
                  className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[12.5px] text-[#646A73] hover:bg-[#F5F6F7] hover:text-[#1F2329] whitespace-nowrap transition-colors"
                >
                  <Replace className="w-3.5 h-3.5" />
                  替换
                </button>
                <button
                  type="button"
                  onClick={() => setAiRecordOpen(true)}
                  title="粘贴文本由 AI 提取并新增记录"
                  className="hidden lg:inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[12.5px] text-[#245BDB] hover:bg-[#EBF2FF] whitespace-nowrap transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI 录表
                </button>
                <button
                  type="button"
                  onClick={() => setNlQueryOpen(true)}
                  title="自然语言筛选与问答"
                  className="hidden lg:inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[12.5px] text-[#245BDB] hover:bg-[#EBF2FF] whitespace-nowrap transition-colors"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  AI 问答
                </button>
                <button
                  type="button"
                  onClick={() => setAiCleanOpen(true)}
                  title="AI 批量清洗字段内容"
                  className="hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[12.5px] text-[#245BDB] hover:bg-[#EBF2FF] whitespace-nowrap transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  AI 清洗
                </button>
              </div>

              {/* Right Controls: Undo / Redo + Live Search */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={past.length === 0}
                  onClick={undo}
                  title="撤销 (Ctrl+Z)"
                  className="p-1.5 rounded-md text-[#646A73] hover:bg-[#F5F6F7] disabled:opacity-30 transition-colors"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={future.length === 0}
                  onClick={redo}
                  title="重做 (Ctrl+Y)"
                  className="p-1.5 rounded-md text-[#646A73] hover:bg-[#F5F6F7] disabled:opacity-30 transition-colors"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>

                <span className="w-px h-4 bg-[#EBEDF0] mx-1" />

                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-[#8F959E] absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜索记录..."
                    className="w-40 sm:w-48 pl-8 pr-7 py-1 rounded-md bg-[#F5F6F7] focus:bg-white border border-transparent focus:border-[#3370FF] text-[12.5px] text-[#1F2329] outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 text-[#8F959E] hover:text-[#1F2329]"
                      aria-label="清空搜索"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Active View Canvas */}
          {activeView.type === 'grid' && (
            <GridView
              fields={orderedFields}
              visibleFields={visibleFields}
              records={filteredRecords}
              view={activeView}
              members={base.members}
              allTables={base.tables}
              selectedRecordIds={selectedRecordIds}
              aiLoadingKeys={aiLoadingKeys}
              onTriggerAI={handleTriggerAI}
              onToggleSelectRecord={(id) => {
                setSelectedRecordIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
              onToggleSelectAll={() => {
                const all =
                  filteredRecords.length > 0 &&
                  filteredRecords.every((r) => selectedRecordIds.has(r.id));
                if (all) setSelectedRecordIds(new Set());
                else setSelectedRecordIds(new Set(filteredRecords.map((r) => r.id)));
              }}
              onClearSelection={() => setSelectedRecordIds(new Set())}
              onUpdateCell={handleUpdateCell}
              onBatchUpdateCells={handleBatchUpdateCells}
              onAddRecord={handleAddRecord}
              onDeleteRecords={handleDeleteRecords}
              onDuplicateRecords={handleDuplicateRecords}
              onOpenDetail={(id) => setDetailRecordId(id)}
              onResizeField={handleResizeField}
              onReorderFields={handleReorderFields}
              onReorderRecords={handleReorderRecords}
              onAddSubtask={(parentId) => handleAddSubtask(parentId)}
              onOpenAddField={() => setFieldModal({ mode: 'create' })}
              onOpenEditField={(field) => setFieldModal({ mode: 'edit', field })}
              onDeleteField={handleDeleteField}
              onHideField={(fieldId) => {
                if (!activeView.hiddenFieldIds.includes(fieldId)) {
                  updateActiveView({
                    hiddenFieldIds: [...activeView.hiddenFieldIds, fieldId],
                  });
                }
              }}
              onSortByField={(fieldId, dir) =>
                updateActiveView({
                  sorts: [{ id: uid('srt'), fieldId, direction: dir }],
                })
              }
              onGroupByField={(fieldId) =>
                updateActiveView({ groupByFieldId: fieldId })
              }
              onChangeAggregation={(fieldId: string, agg: AggregationType) =>
                updateActiveView({
                  aggregations: { ...activeView.aggregations, [fieldId]: agg },
                })
              }
              onAddOption={handleAddOption}
              onBatchUpdateStatus={handleBatchUpdateStatus}
              onAppendFilledRecords={handleAppendFilledRecords}
              onInsertRecordRelative={handleInsertRecordRelative}
            />
          )}

          {activeView.type === 'kanban' && (
            <KanbanView
              fields={orderedFields}
              records={filteredRecords}
              view={activeView}
              members={base.members}
              allTables={base.tables}
              onUpdateCell={handleUpdateCell}
              onAddRecord={handleAddRecord}
              onOpenDetail={(id) => setDetailRecordId(id)}
              onChangeKanbanGroupField={(fieldId) =>
                updateActiveView({ kanbanGroupByFieldId: fieldId })
              }
            />
          )}

          {activeView.type === 'gallery' && (
            <GalleryView
              fields={orderedFields}
              records={filteredRecords}
              view={activeView}
              members={base.members}
              allTables={base.tables}
              onAddRecord={() => handleAddRecord()}
              onOpenDetail={(id) => setDetailRecordId(id)}
            />
          )}

          {activeView.type === 'gantt' && (
            <GanttView
              fields={orderedFields}
              records={filteredRecords}
              view={activeView}
              members={base.members}
              onUpdateCell={handleUpdateCell}
              onAddRecord={handleAddRecord}
              onOpenDetail={(id) => setDetailRecordId(id)}
            />
          )}

          {activeView.type === 'calendar' && (
            <CalendarView
              baseId={base.id}
              tableId={activeTable.id}
              inboundToken={base.inboundToken}
              fields={orderedFields}
              records={filteredRecords}
              view={activeView}
              members={base.members}
              onUpdateCell={handleUpdateCell}
              onAddRecord={handleAddRecord}
              onOpenDetail={(id) => setDetailRecordId(id)}
              onUpdateViewConfig={updateActiveView}
            />
          )}

          {activeView.type === 'dashboard' && (
            <DashboardView
              fields={orderedFields}
              records={filteredRecords}
              view={activeView}
              members={base.members}
              onUpdateWidgets={(widgets) => updateActiveView({ dashboardWidgets: widgets })}
              onOpenDetail={(id) => setDetailRecordId(id)}
              onJumpToGridFilter={(fieldId, value) => {
                const gridView = activeTable.views.find((v) => v.type === 'grid');
                if (gridView) {
                  updateActiveTable((t) => ({
                    ...t,
                    activeViewId: gridView.id,
                    views: t.views.map((v) =>
                      v.id === gridView.id
                        ? {
                            ...v,
                            filters: [
                              ...v.filters,
                              { id: uid('flt'), fieldId, operator: 'equals', value },
                            ],
                          }
                        : v
                    ),
                  }));
                  showToast('已在表格视图中添加钻取筛选');
                }
              }}
            />
          )}

          {activeView.type === 'form' && (
            <FormView
              fields={orderedFields}
              view={activeView}
              members={base.members}
              onSubmitRecord={(vals) => {
                handleAddRecord(vals);
              }}
              onUpdateFormMeta={(patch) => updateActiveView(patch)}
              onJumpToGrid={() => {
                const gridView = activeTable.views.find((v) => v.type === 'grid');
                if (gridView) {
                  updateActiveTable(
                    (t) => ({ ...t, activeViewId: gridView.id }),
                    false
                  );
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      {fieldModal && (
        <FieldEditorModal
          mode={fieldModal.mode}
          initialField={fieldModal.mode === 'edit' ? fieldModal.field : undefined}
          activeTable={activeTable}
          allTables={base.tables}
          members={base.members}
          sampleRecord={derivedRecords[0]}
          onSave={handleSaveField}
          onClose={() => setFieldModal(null)}
        />
      )}

      {detailRecord && (
        <RecordDetailDrawer
          record={detailRecord}
          fields={orderedFields}
          members={base.members}
          allTables={base.tables}
          allRecords={derivedRecords}
          onAddSubtask={handleAddSubtask}
          onSelectRecord={(rid) => setDetailRecordId(rid)}
          aiLoadingKeys={aiLoadingKeys}
          onTriggerAI={handleTriggerAI}
          currentIndex={detailRecordIndex}
          totalCount={filteredRecords.length}
          onPrev={() => {
            if (detailRecordIndex > 0) {
              setDetailRecordId(filteredRecords[detailRecordIndex - 1].id);
            }
          }}
          onNext={() => {
            if (detailRecordIndex < filteredRecords.length - 1) {
              setDetailRecordId(filteredRecords[detailRecordIndex + 1].id);
            }
          }}
          onClose={() => setDetailRecordId(null)}
          onUpdateCell={handleUpdateCell}
          onAddOption={handleAddOption}
          onAddComment={handleAddComment}
          onDuplicate={(id) => handleDuplicateRecords([id])}
          onDelete={(id) => handleDeleteRecords([id])}
        />
      )}

      {jsonModalOpen && (
        <JsonModal
          base={base}
          activeTable={activeTable}
          backendHealth={backendHealth}
          aiStatus={aiStatus}
          onImportBase={async (nextBase) => {
            try {
              const res = await importBaseApi(nextBase);
              setBase(res.base);
              setSelectedRecordIds(new Set());
              setDetailRecordId(null);
              showToast(
                res.mode === 'goatbase'
                  ? '已导入并同步至 GoatBase'
                  : '已导入 JSON 数据'
              );
            } catch (err) {
              showToast(err instanceof Error ? err.message : '导入失败');
            }
          }}
          onImportCSVAsTable={(newTbl) => {
            commit((prev) => ({
              ...prev,
              activeTableId: newTbl.id,
              tables: [...prev.tables, newTbl],
              activityLogs: appendLog(
                prev,
                'CSV 导入建表',
                `导入新表「${newTbl.name}」（${newTbl.records.length} 条记录）`,
                newTbl.id
              ),
            }));
            setSelectedRecordIds(new Set());
            setDetailRecordId(null);
            showToast(`已导入「${newTbl.name}」（${newTbl.records.length} 条）`);
          }}
          onAppendCSVRecords={(newRecords) => {
            commit((prev) => ({
              ...prev,
              tables: prev.tables.map((t) =>
                t.id === prev.activeTableId
                  ? { ...t, records: [...t.records, ...newRecords] }
                  : t
              ),
              activityLogs: appendLog(
                prev,
                'CSV 追加记录',
                `向「${activeTable.name}」追加了 ${newRecords.length} 条记录`,
                activeTable.id
              ),
            }));
            showToast(`已追加 ${newRecords.length} 条记录`);
          }}
          onResetDemo={async () => {
            try {
              localStorage.removeItem(STORAGE_KEY);
              const res = await resetBaseApi();
              setBase(res.base);
              setPast([]);
              setFuture([]);
              setSelectedRecordIds(new Set());
              setDetailRecordId(null);
              showToast('已恢复初始示例数据');
            } catch {
              setBase(structuredClone(SEED_BASE));
              showToast('已重置本地示例数据');
            }
          }}
          onClose={() => setJsonModalOpen(false)}
        />
      )}

      {baseSwitcherOpen && (
        <BaseSwitcherModal
          bases={baseSummaries}
          activeBaseId={base.id}
          onSelectBase={handleSelectBase}
          onCreateBase={handleCreateBase}
          onDeleteBase={handleDeleteBase}
          onClose={() => setBaseSwitcherOpen(false)}
        />
      )}

      {automationsOpen && (
        <AutomationsModal
          baseId={base.id}
          inboundToken={base.inboundToken}
          tables={base.tables}
          activeTableId={activeTable.id}
          automations={base.automations ?? []}
          onChangeAutomations={(next: AutomationRule[]) =>
            commit((prev) => ({ ...prev, automations: next }), false)
          }
          onInboundTokenRotated={(nextToken) =>
            commit((prev) => ({ ...prev, inboundToken: nextToken }), false)
          }
          onClose={() => setAutomationsOpen(false)}
        />
      )}

      {trashOpen && (
        <TrashLogsModal
          trash={base.trash ?? []}
          logs={base.activityLogs ?? []}
          onRestoreItem={handleRestoreTrashItem}
          onPermanentDeleteItem={handlePermanentDeleteTrashItem}
          onEmptyTrash={handleEmptyTrash}
          onClose={() => setTrashOpen(false)}
        />
      )}

      {aiModalOpen && (
        <AICreateTableModal
          aiStatus={aiStatus}
          members={base.members}
          onConfirmTable={(newTbl) => {
            commit((prev) => ({
              ...prev,
              activeTableId: newTbl.id,
              tables: [...prev.tables, newTbl],
            }));
            setSelectedRecordIds(new Set());
            setDetailRecordId(null);
            showToast(`已通过 AI 创建「${newTbl.name}」`);
          }}
          onClose={() => setAiModalOpen(false)}
        />
      )}

      {templatesOpen && (
        <TemplatesModal
          onSelectTemplate={(newTbl) => {
            commit((prev) => ({
              ...prev,
              activeTableId: newTbl.id,
              tables: [...prev.tables, newTbl],
              activityLogs: appendLog(
                prev,
                '模板建表',
                `从模板创建数据表「${newTbl.name}」`,
                newTbl.id
              ),
            }));
            setSelectedRecordIds(new Set());
            setDetailRecordId(null);
            showToast(`已从模板创建「${newTbl.name}」`);
          }}
          onClose={() => setTemplatesOpen(false)}
        />
      )}

      {findReplaceOpen && (
        <FindReplaceModal
          fields={orderedFields}
          records={activeTable.records}
          onBatchUpdateCells={handleBatchUpdateCells}
          onClose={() => setFindReplaceOpen(false)}
        />
      )}

      {aiRecordOpen && (
        <AITextToRecordModal
          tableName={activeTable.name}
          fields={orderedFields}
          onInsertRecord={(vals) => {
            handleAddRecord(vals);
            showToast('已通过 AI 提取并新增记录');
          }}
          onClose={() => setAiRecordOpen(false)}
        />
      )}

      {nlQueryOpen && (
        <NLQueryModal
          tableName={activeTable.name}
          fields={orderedFields}
          records={derivedRecords}
          members={base.members}
          allTables={base.tables}
          onApplyRules={(filters, sorts) => {
            updateActiveView({
              ...(filters.length > 0 ? { filters } : {}),
              ...(sorts.length > 0 ? { sorts } : {}),
            });
            showToast('已应用 AI 生成的筛选与排序规则');
          }}
          onClose={() => setNlQueryOpen(false)}
        />
      )}

      {commandPaletteOpen && (
        <CommandPaletteModal
          open={commandPaletteOpen}
          base={base}
          activeTable={activeTable}
          bases={baseSummaries}
          onClose={() => setCommandPaletteOpen(false)}
          onSelectTable={(tableId) => {
            commit((prev) => ({ ...prev, activeTableId: tableId }), false);
            setSelectedRecordIds(new Set());
            setDetailRecordId(null);
          }}
          onSelectView={(viewId) => {
            updateActiveTable((t) => ({ ...t, activeViewId: viewId }), false);
          }}
          onSwitchBase={(targetBaseId) => {
            void handleSelectBase(targetBaseId);
          }}
          onOpenRecord={(tableId, recordId) => {
            commit((prev) => ({ ...prev, activeTableId: tableId }), false);
            setDetailRecordId(recordId);
          }}
          onCreateTable={handleCreateTable}
          onOpenTemplates={() => setTemplatesOpen(true)}
          onOpenAutomations={() => setAutomationsOpen(true)}
          onOpenBackups={() => setJsonModalOpen(true)}
          onOpenFindReplace={() => setFindReplaceOpen(true)}
          onOpenAIClean={() => setAiCleanOpen(true)}
          onOpenTodayFocus={() => setTodayFocusOpen(true)}
          onOpenMembers={() => setMembersOpen(true)}
          onOpenAITextToRecord={() => setAiRecordOpen(true)}
          onOpenNLQuery={() => setNlQueryOpen(true)}
        />
      )}

      {todayFocusOpen && (
        <TodayFocusModal
          base={base}
          onToggleRecordComplete={(tableId, recordId, fieldId, nextValue) => {
            const now = new Date().toISOString();
            commit((prev) => ({
              ...prev,
              tables: prev.tables.map((t) =>
                t.id !== tableId
                  ? t
                  : {
                      ...t,
                      records: t.records.map((r) =>
                        r.id === recordId
                          ? { ...r, values: { ...r.values, [fieldId]: nextValue }, updatedAt: now }
                          : r
                      ),
                    }
              ),
            }));
          }}
          onJumpToRecord={(tableId, recordId) => {
            commit((prev) => ({ ...prev, activeTableId: tableId }), false);
            setDetailRecordId(recordId);
          }}
          onClose={() => setTodayFocusOpen(false)}
        />
      )}

      {membersOpen && (
        <MembersModal
          members={base.members}
          onChangeMembers={(next) => {
            commit((prev) => ({
              ...prev,
              members: next,
              activityLogs: appendLog(prev, '更新成员', `当前成员共 ${next.length} 人`),
            }));
          }}
          onClose={() => setMembersOpen(false)}
        />
      )}

      {aiCleanOpen && (
        <AICleanModal
          tableName={activeTable.name}
          fields={orderedFields}
          records={derivedRecords}
          members={base.members}
          allTables={base.tables}
          onBatchUpdateCells={handleBatchUpdateCells}
          onClose={() => setAiCleanOpen(false)}
        />
      )}

      <OfflineIndicator />

      {/* Subtle Toast Feedback */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-lg bg-[#1F2329] text-white text-[12.5px] font-medium shadow-[0_6px_18px_rgba(31,35,41,0.22)] animate-fade-in-scale pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
