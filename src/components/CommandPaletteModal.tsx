import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Command,
  FileSpreadsheet,
  FolderOpen,
  History,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  Table2,
  Users,
  Wand2,
  Workflow,
  X,
  Zap,
  Clock,
} from 'lucide-react';
import type { BaseSummary, BitableBase, DataTable, TableView } from '../types';
import { getDisplayText } from '../utils/tableEngine';

export interface CommandPaletteAction {
  id: string;
  label: string;
  hint?: string;
  group: 'action' | 'view' | 'table' | 'base' | 'record';
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  base: BitableBase;
  activeTable: DataTable;
  bases: BaseSummary[];
  onClose: () => void;
  onSelectTable: (tableId: string) => void;
  onSelectView: (viewId: string) => void;
  onSwitchBase: (baseId: string) => void;
  onOpenRecord: (tableId: string, recordId: string) => void;
  onCreateTable: () => void;
  onOpenTemplates: () => void;
  onOpenAutomations: () => void;
  onOpenBackups: () => void;
  onOpenFindReplace: () => void;
  onOpenAIClean: () => void;
  onOpenTodayFocus: () => void;
  onOpenMembers: () => void;
  onOpenAITextToRecord: () => void;
  onOpenNLQuery: () => void;
}

const VIEW_LABEL: Record<TableView['type'], string> = {
  grid: '表格',
  kanban: '看板',
  gallery: '画册',
  gantt: '甘特图',
  calendar: '日历',
  dashboard: '仪表盘',
  form: '表单',
};

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  base,
  activeTable,
  bases,
  onClose,
  onSelectTable,
  onSelectView,
  onSwitchBase,
  onOpenRecord,
  onCreateTable,
  onOpenTemplates,
  onOpenAutomations,
  onOpenBackups,
  onOpenFindReplace,
  onOpenAIClean,
  onOpenTodayFocus,
  onOpenMembers,
  onOpenAITextToRecord,
  onOpenNLQuery,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  const items = useMemo<CommandPaletteAction[]>(() => {
    const q = query.trim().toLowerCase();
    const match = (...parts: Array<string | undefined>) => {
      if (!q) return true;
      return parts.some((p) => (p ?? '').toLowerCase().includes(q));
    };

    const list: CommandPaletteAction[] = [];

    const quickActions: CommandPaletteAction[] = [
      {
        id: 'act_focus',
        label: '今日焦点',
        hint: '查看逾期、今日到期与未来 7 天记录',
        group: 'action',
        icon: <Clock className="w-4 h-4 text-[#F08C00]" />,
        onSelect: () => { onOpenTodayFocus(); onClose(); },
      },
      {
        id: 'act_new_table',
        label: '新建数据表',
        hint: '在当前多维表格中添加一张空表',
        group: 'action',
        icon: <Plus className="w-4 h-4 text-[#3370FF]" />,
        onSelect: () => { onCreateTable(); onClose(); },
      },
      {
        id: 'act_ai_record',
        label: 'AI 智能录表',
        hint: '粘贴文本自动提取字段新增记录',
        group: 'action',
        icon: <Sparkles className="w-4 h-4 text-[#5B62E6]" />,
        onSelect: () => { onOpenAITextToRecord(); onClose(); },
      },
      {
        id: 'act_ai_clean',
        label: 'AI 批量清洗与分类',
        hint: '按自然语言规则批量规范化字段值',
        group: 'action',
        icon: <Wand2 className="w-4 h-4 text-[#8250DF]" />,
        onSelect: () => { onOpenAIClean(); onClose(); },
      },
      {
        id: 'act_nl_query',
        label: 'AI 问答筛选',
        hint: '用中文提问并一键生成筛选/排序',
        group: 'action',
        icon: <Sparkles className="w-4 h-4 text-[#3370FF]" />,
        onSelect: () => { onOpenNLQuery(); onClose(); },
      },
      {
        id: 'act_find_replace',
        label: '查找与替换',
        hint: '在当前数据表中批量替换文本',
        group: 'action',
        icon: <Search className="w-4 h-4 text-[#646A73]" />,
        onSelect: () => { onOpenFindReplace(); onClose(); },
      },
      {
        id: 'act_templates',
        label: '打开模板库',
        hint: '一键导入项目管理、CRM、读书笔记等模板',
        group: 'action',
        icon: <LayoutGrid className="w-4 h-4 text-[#1FA862]" />,
        onSelect: () => { onOpenTemplates(); onClose(); },
      },
      {
        id: 'act_automations',
        label: '自动化规则',
        hint: '定时提醒、AI 简报与 Webhook 联动',
        group: 'action',
        icon: <Workflow className="w-4 h-4 text-[#0891B2]" />,
        onSelect: () => { onOpenAutomations(); onClose(); },
      },
      {
        id: 'act_members',
        label: '成员管理',
        hint: '添加、编辑与管理协作成员',
        group: 'action',
        icon: <Users className="w-4 h-4 text-[#3370FF]" />,
        onSelect: () => { onOpenMembers(); onClose(); },
      },
      {
        id: 'act_backups',
        label: '导入导出 / 快照备份 / WebDAV',
        hint: 'Excel、ZIP 全库导出与孤儿附件清理',
        group: 'action',
        icon: <History className="w-4 h-4 text-[#646A73]" />,
        onSelect: () => { onOpenBackups(); onClose(); },
      },
    ];

    for (const act of quickActions) {
      if (match(act.label, act.hint)) list.push(act);
    }

    // Views in active table
    for (const v of activeTable.views) {
      if (match(v.name, VIEW_LABEL[v.type], '视图')) {
        list.push({
          id: `view_${v.id}`,
          label: `切换视图：${v.name}`,
          hint: `${activeTable.name} · ${VIEW_LABEL[v.type]}视图`,
          group: 'view',
          icon:
            v.type === 'calendar' ? (
              <Calendar className="w-4 h-4 text-[#3370FF]" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-[#646A73]" />
            ),
          onSelect: () => {
            onSelectView(v.id);
            onClose();
          },
        });
      }
    }

    // Tables in current base
    for (const tbl of base.tables) {
      if (match(tbl.name, tbl.description, '数据表')) {
        list.push({
          id: `tbl_${tbl.id}`,
          label: tbl.name,
          hint: `数据表 · ${tbl.records.length} 条记录`,
          group: 'table',
          icon: <Table2 className="w-4 h-4 text-[#3370FF]" />,
          onSelect: () => {
            onSelectTable(tbl.id);
            onClose();
          },
        });
      }
    }

    // Other bases
    if (q) {
      for (const b of bases) {
        if (b.id === base.id) continue;
        if (match(b.title, '空间')) {
          list.push({
            id: `base_${b.id}`,
            label: b.title,
            hint: `切换空间 · ${b.tableCount} 张表 / ${b.recordCount} 条记录`,
            group: 'base',
            icon: <FolderOpen className="w-4 h-4 text-[#F08C00]" />,
            onSelect: () => {
              onSwitchBase(b.id);
              onClose();
            },
          });
        }
      }
    }

    // Cross-table record search (when query non-empty, or top 6 of active table)
    let recordMatches = 0;
    const maxRecords = q ? 20 : 6;
    const orderedTables = [activeTable, ...base.tables.filter((t) => t.id !== activeTable.id)];
    for (const tbl of orderedTables) {
      const primary = tbl.fields.find((f) => f.isPrimary) ?? tbl.fields[0];
      if (!primary) continue;
      for (const rec of tbl.records) {
        if (recordMatches >= maxRecords) break;
        const title = getDisplayText(rec.values[primary.id], primary, base.members) || '未命名记录';
        const secondaryText = q
          ? tbl.fields
              .slice(0, 6)
              .map((f) => getDisplayText(rec.values[f.id], f, base.members))
              .join(' ')
          : '';
        if (!q || title.toLowerCase().includes(q) || secondaryText.toLowerCase().includes(q)) {
          recordMatches++;
          list.push({
            id: `rec_${tbl.id}_${rec.id}`,
            label: title,
            hint: `${tbl.name} · 记录详情`,
            group: 'record',
            icon: <Zap className="w-4 h-4 text-[#86909C]" />,
            onSelect: () => {
              onOpenRecord(tbl.id, rec.id);
              onClose();
            },
          });
        }
      }
      if (recordMatches >= maxRecords) break;
    }

    return list;
  }, [
    activeTable,
    base,
    bases,
    onClose,
    onCreateTable,
    onOpenAIClean,
    onOpenAITextToRecord,
    onOpenAutomations,
    onOpenBackups,
    onOpenFindReplace,
    onOpenMembers,
    onOpenNLQuery,
    onOpenRecord,
    onOpenTemplates,
    onOpenTodayFocus,
    onSelectTable,
    onSelectView,
    onSwitchBase,
    query,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const groupLabels: Record<CommandPaletteAction['group'], string> = {
    action: '快捷操作',
    view: '当前表视图',
    table: '数据表',
    base: '切换多维表格',
    record: '匹配记录',
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIdx]) {
      e.preventDefault();
      items[activeIdx].onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#1F2329]/40 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[600px] bg-white rounded-xl border border-[#DEE0E3] shadow-[0_20px_50px_rgba(31,35,41,0.18)] overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 h-12 border-b border-[#EBEDF0]">
          <Search className="w-4 h-4 text-[#86909C] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索记录、数据表、视图，或执行快捷命令…"
            className="flex-1 text-[14px] text-[#1F2329] placeholder:text-[#86909C] outline-none bg-transparent"
          />
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-[#86909C] bg-[#F5F6F7] border border-[#DEE0E3] rounded px-1.5 py-0.5">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#86909C] hover:text-[#1F2329] rounded hover:bg-[#F2F3F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto py-1.5">
          {items.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[#86909C]">
              未找到与 “{query}” 匹配的内容或命令
            </div>
          ) : (
            items.map((item, idx) => {
              const showGroupHeader = idx === 0 || items[idx - 1].group !== item.group;
              const isSelected = idx === activeIdx;
              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <div className="px-4 pt-2 pb-1 text-[11px] font-semibold text-[#86909C] uppercase tracking-wide">
                      {groupLabels[item.group]}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#EBF2FF]' : 'hover:bg-[#F5F6F7]'
                    }`}
                  >
                    <span className="shrink-0 flex items-center justify-center w-7 h-7 rounded-lg bg-[#F5F6F7] border border-[#EBEDF0]">
                      {item.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-[#1F2329] truncate">
                        {item.label}
                      </div>
                      {item.hint && (
                        <div className="text-[11.5px] text-[#86909C] truncate">{item.hint}</div>
                      )}
                    </div>
                    {isSelected && (
                      <span className="text-[11px] font-mono text-[#3370FF] shrink-0">↵</span>
                    )}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#EBEDF0] bg-[#FAFBFB] flex items-center justify-between text-[11.5px] text-[#86909C]">
          <span className="inline-flex items-center gap-1.5">
            <Command className="w-3.5 h-3.5" />
            <span>↑ ↓ 选择 · Enter 执行 · Ctrl/⌘ + K 随时呼出</span>
          </span>
          <span className="font-mono tabular-nums">{items.length} 项</span>
        </div>
      </div>
    </div>
  );
};
