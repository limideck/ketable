import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  CellValue,
  DataTable,
  FieldSchema,
  TableRecord,
  TableView,
  TeamMember,
} from '../types';
import { OPTION_COLOR_MAP } from '../types';
import { isAttachmentList, isEmptyCell } from '../utils/tableEngine';
import { AttachmentThumb, CellDisplay } from './CellRenderer';

interface KanbanViewProps {
  fields: FieldSchema[];
  records: TableRecord[];
  view: TableView;
  members: TeamMember[];
  allTables: DataTable[];
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => void;
  onAddRecord: (preset?: Record<string, CellValue>) => void;
  onOpenDetail: (recordId: string) => void;
  onChangeKanbanGroupField: (fieldId: string) => void;
}

export function KanbanView({
  fields,
  records,
  view,
  members,
  allTables,
  onUpdateCell,
  onAddRecord,
  onOpenDetail,
  onChangeKanbanGroupField,
}: KanbanViewProps) {
  const [dragRecordId, setDragRecordId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];
  const groupableFields = fields.filter(
    (f) => f.type === 'select' || f.type === 'owner'
  );
  const groupField =
    groupableFields.find((f) => f.id === view.kanbanGroupByFieldId) ??
    groupableFields[0];

  const coverField = fields.find((f) => f.type === 'attachment');

  const cardFields = useMemo(() => {
    const visibleIds = view.kanbanVisibleFieldIds;
    return fields.filter((f) => {
      if (f.id === primaryField?.id) return false;
      if (f.id === groupField?.id) return false;
      if (f.id === coverField?.id) return false;
      if (visibleIds && visibleIds.length > 0) return visibleIds.includes(f.id);
      return true;
    });
  }, [fields, primaryField, groupField, coverField, view.kanbanVisibleFieldIds]);

  const columns = useMemo(() => {
    if (!groupField) return [];
    const cols: Array<{
      key: string;
      label: string;
      dotClass: string;
      bgTint: string;
      presetValue: CellValue;
      items: TableRecord[];
    }> = [];

    if (groupField.type === 'select' && groupField.options) {
      for (const opt of groupField.options) {
        const c = OPTION_COLOR_MAP[opt.color] ?? OPTION_COLOR_MAP.slate;
        cols.push({
          key: opt.id,
          label: opt.label,
          dotClass: c.dot,
          bgTint: c.bg,
          presetValue: opt.id,
          items: [],
        });
      }
    } else if (groupField.type === 'owner') {
      for (const m of members) {
        cols.push({
          key: m.id,
          label: m.name,
          dotClass: '',
          bgTint: 'bg-[#F2F3F5]',
          presetValue: m.id,
          items: [],
        });
      }
    }

    const emptyBucket: TableRecord[] = [];
    for (const r of records) {
      const val = r.values[groupField.id];
      if (isEmptyCell(val)) {
        emptyBucket.push(r);
        continue;
      }
      const match = cols.find((c) => c.key === String(val));
      if (match) match.items.push(r);
      else emptyBucket.push(r);
    }

    if (emptyBucket.length > 0) {
      cols.push({
        key: '__empty__',
        label: '未分类',
        dotClass: 'bg-[#C9CDD4]',
        bgTint: 'bg-[#F2F3F5]',
        presetValue: null,
        items: emptyBucket,
      });
    }

    return cols;
  }, [groupField, members, records]);

  if (!groupField) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#F5F6F7] text-center p-8">
        <div>
          <p className="text-[14px] font-medium text-[#1F2329]">
            当前数据表缺少可用于看板分组的单选或人员字段
          </p>
          <p className="mt-1 text-[12.5px] text-[#8F959E]">
            请在表格视图中添加「单选」字段后再切换到看板视图。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#F5F6F7]">
      {/* Sub-bar for grouping field switcher */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#F5F6F7] border-b border-[#EBEDF0]/80">
        <div className="flex items-center gap-2 text-[12.5px] text-[#646A73]">
          <span>分组依据：</span>
          <select
            value={groupField.id}
            onChange={(e) => onChangeKanbanGroupField(e.target.value)}
            className="px-2.5 py-1 rounded-md bg-white border border-[#DEE0E3] text-[#1F2329] text-[12.5px] font-medium outline-none focus:border-[#3370FF]"
          >
            {groupableFields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
        <span className="text-[12px] text-[#8F959E]">
          支持拖拽卡片跨列调整状态
        </span>
      </div>

      {/* Horizontal Kanban Lanes */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden p-4">
        <div className="flex items-start gap-3.5 h-full">
          {columns.map((col) => {
            const isOver = dragOverCol === col.key;
            return (
              <div
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(col.key);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.key) setDragOverCol(null);
                }}
                onDrop={() => {
                  if (dragRecordId) {
                    onUpdateCell(dragRecordId, groupField.id, col.presetValue);
                  }
                  setDragRecordId(null);
                  setDragOverCol(null);
                }}
                className={`w-[288px] shrink-0 max-h-full flex flex-col rounded-xl bg-[#ECEEF1]/75 border transition-colors ${
                  isOver
                    ? 'border-[#3370FF] bg-[#EBF2FF]/60'
                    : 'border-transparent'
                }`}
              >
                {/* Lane Header */}
                <div className="flex items-center justify-between px-3 py-2.5 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {col.dotClass && (
                      <span className={`w-2 h-2 rounded-full shrink-0 ${col.dotClass}`} />
                    )}
                    <span className="text-[13px] font-semibold text-[#1F2329] truncate">
                      {col.label}
                    </span>
                    <span className="text-[12px] font-mono text-[#8F959E] tabular-nums">
                      {col.items.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAddRecord({ [groupField.id]: col.presetValue })
                    }
                    className="p-1 rounded hover:bg-[#DEE0E3]/80 text-[#646A73] transition-colors"
                    title={`在「${col.label}」添加卡片`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Cards Stack */}
                <div className="flex-1 overflow-y-auto px-2.5 pb-2.5 space-y-2">
                  {col.items.map((record) => {
                    const rawCoverVal = coverField ? record.values[coverField.id] : undefined;
                    const firstCover = isAttachmentList(rawCoverVal) ? rawCoverVal[0] : undefined;
                    const title = primaryField
                      ? String(record.values[primaryField.id] || '无标题记录')
                      : '无标题记录';

                    return (
                      <div
                        key={record.id}
                        draggable
                        onDragStart={() => setDragRecordId(record.id)}
                        onDragEnd={() => {
                          setDragRecordId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => onOpenDetail(record.id)}
                        className={`group rounded-lg bg-white border border-[#E4E6E9] hover:border-[#3370FF]/50 shadow-[0_1px_2px_rgba(31,35,41,0.04)] hover:shadow-[0_4px_12px_rgba(31,35,41,0.08)] overflow-hidden cursor-pointer transition-all ${
                          dragRecordId === record.id ? 'opacity-50 scale-[0.98]' : ''
                        }`}
                      >
                        {firstCover && (
                          <div className="aspect-[16/9] w-full bg-[#F2F3F5] border-b border-[#EBEDF0]">
                            <AttachmentThumb item={firstCover} size="cover" />
                          </div>
                        )}
                        <div className="p-3 space-y-2.5">
                          <div className="text-[13.5px] font-medium text-[#1F2329] leading-snug line-clamp-2">
                            {title}
                          </div>

                          <div className="space-y-1.5">
                            {cardFields.map((field) => {
                              const val = record.values[field.id];
                              if (isEmptyCell(val) && field.type !== 'progress') {
                                return null;
                              }
                              return (
                                <div
                                  key={field.id}
                                  className="flex items-center justify-between gap-2 text-[12px]"
                                >
                                  <span className="text-[#8F959E] shrink-0">
                                    {field.name}
                                  </span>
                                  <div className="min-w-0 max-w-[160px] flex justify-end">
                                    <CellDisplay
                                      field={field}
                                      value={val}
                                      members={members}
                                      allTables={allTables}
                                      compact
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      onAddRecord({ [groupField.id]: col.presetValue })
                    }
                    className="w-full flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] text-[#646A73] hover:bg-white/80 hover:text-[#3370FF] transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    添加记录
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
