import React, { useMemo } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Target,
  X,
} from 'lucide-react';
import type { BitableBase, CellValue, DataTable, FieldSchema, TableRecord } from '../types';
import { getDisplayText, isDateRange } from '../utils/tableEngine';

interface TodayFocusModalProps {
  base: BitableBase;
  onToggleRecordComplete: (
    tableId: string,
    recordId: string,
    fieldId: string,
    nextValue: CellValue
  ) => void;
  onJumpToRecord: (tableId: string, recordId: string) => void;
  onClose: () => void;
}

interface FocusItem {
  table: DataTable;
  record: TableRecord;
  title: string;
  dateStr: string;
  dateFieldName: string;
  bucket: 'overdue' | 'today' | 'upcoming';
  daysDiff: number;
  doneField?: FieldSchema;
  isDone: boolean;
  nextToggleValue: CellValue;
}

function getLocalTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffDaysFromToday(dateStr: string, todayStr: string): number {
  const [ay, am, ad] = dateStr.slice(0, 10).split('-').map(Number);
  const [by, bm, bd] = todayStr.split('-').map(Number);
  const a = new Date(ay, am - 1, ad).getTime();
  const b = new Date(by, bm - 1, bd).getTime();
  return Math.round((a - b) / 86400000);
}

function findDoneToggleInfo(
  table: DataTable,
  record: TableRecord
): { doneField?: FieldSchema; isDone: boolean; nextToggleValue: CellValue } {
  const checkboxField = table.fields.find((f) => f.type === 'checkbox');
  if (checkboxField) {
    const checked = Boolean(record.values[checkboxField.id]);
    return {
      doneField: checkboxField,
      isDone: checked,
      nextToggleValue: !checked,
    };
  }
  const statusField = table.fields.find(
    (f) =>
      f.type === 'select' &&
      (f.options ?? []).some((o) => /完成|已结|done|closed|已上线/i.test(o.label))
  );
  if (statusField && statusField.options) {
    const doneOpt = statusField.options.find((o) =>
      /完成|已结|done|closed|已上线/i.test(o.label)
    );
    const todoOpt =
      statusField.options.find((o) => o.id !== doneOpt?.id) ?? statusField.options[0];
    const current = record.values[statusField.id];
    const isDone = Boolean(doneOpt && current === doneOpt.id);
    return {
      doneField: statusField,
      isDone,
      nextToggleValue: isDone ? todoOpt?.id ?? null : doneOpt?.id ?? null,
    };
  }
  return { doneField: undefined, isDone: false, nextToggleValue: null };
}

export function TodayFocusModal({
  base,
  onToggleRecordComplete,
  onJumpToRecord,
  onClose,
}: TodayFocusModalProps) {
  const todayStr = useMemo(() => getLocalTodayISO(), []);

  const groups = useMemo(() => {
    const overdue: FocusItem[] = [];
    const today: FocusItem[] = [];
    const upcoming: FocusItem[] = [];

    for (const table of base.tables) {
      const dateFields = table.fields.filter(
        (f) => f.type === 'date' || f.type === 'dateRange'
      );
      if (dateFields.length === 0) continue;
      const primaryField = table.fields.find((f) => f.isPrimary) ?? table.fields[0];

      // Pick the most relevant date field per record (prefer end date of dateRange or first non-empty date)
      for (const record of table.records) {
        let bestDate = '';
        let bestFieldName = '';
        for (const df of dateFields) {
          const val = record.values[df.id];
          let d = '';
          if (isDateRange(val)) d = val.end || val.start || '';
          else if (typeof val === 'string') d = val.slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
            bestDate = d;
            bestFieldName = df.name;
            break;
          }
        }
        if (!bestDate) continue;
        const diff = diffDaysFromToday(bestDate, todayStr);
        if (diff > 7) continue;

        const { doneField, isDone, nextToggleValue } = findDoneToggleInfo(table, record);
        const title = primaryField
          ? getDisplayText(record.values[primaryField.id], primaryField, base.members, base.tables) ||
            '未命名记录'
          : '未命名记录';

        const item: FocusItem = {
          table,
          record,
          title,
          dateStr: bestDate,
          dateFieldName: bestFieldName,
          bucket: diff < 0 ? 'overdue' : diff === 0 ? 'today' : 'upcoming',
          daysDiff: diff,
          doneField,
          isDone,
          nextToggleValue,
        };

        if (diff < 0) {
          if (!isDone) overdue.push(item);
        } else if (diff === 0) {
          today.push(item);
        } else {
          upcoming.push(item);
        }
      }
    }

    overdue.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
    today.sort((a, b) => Number(a.isDone) - Number(b.isDone));
    upcoming.sort((a, b) => a.dateStr.localeCompare(b.dateStr));

    return { overdue, today, upcoming };
  }, [base, todayStr]);

  const totalPending =
    groups.overdue.length +
    groups.today.filter((i) => !i.isDone).length +
    groups.upcoming.filter((i) => !i.isDone).length;

  const renderSection = (
    title: string,
    icon: React.ReactNode,
    items: FocusItem[],
    toneClass: string,
    emptyText: string
  ) => (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className={`inline-flex items-center gap-1.5 text-[13px] font-semibold ${toneClass}`}>
          {icon}
          {title}
          <span className="font-mono text-[11.5px] opacity-80">({items.length})</span>
        </h4>
      </div>
      {items.length === 0 ? (
        <p className="text-[12px] text-[#8F959E] px-3 py-2.5 rounded-lg bg-[#F7F8FA] border border-dashed border-[#DEE0E3]">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-1.5">
          {items.map((item) => (
            <div
              key={`${item.table.id}:${item.record.id}`}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-[#EBEDF0] bg-white hover:border-[#C9D8FF] hover:bg-[#FAFBFD] transition-colors"
            >
              {item.doneField ? (
                <button
                  type="button"
                  onClick={() =>
                    onToggleRecordComplete(
                      item.table.id,
                      item.record.id,
                      item.doneField!.id,
                      item.nextToggleValue
                    )
                  }
                  className="shrink-0 text-[#8F959E] hover:text-[#3370FF] transition-colors"
                  title={item.isDone ? '标记为未完成' : '标记为已完成'}
                >
                  {item.isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-[#1FA862]" />
                  ) : (
                    <Circle className="w-4 h-4" />
                  )}
                </button>
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-[#3370FF] shrink-0 mx-1.5" />
              )}

              <div className="flex-1 min-w-0">
                <div
                  className={`text-[13px] truncate ${
                    item.isDone ? 'text-[#8F959E] line-through' : 'text-[#1F2329] font-medium'
                  }`}
                >
                  {item.title}
                </div>
                <div className="text-[11.5px] text-[#8F959E] flex items-center gap-2 mt-0.5">
                  <span className="truncate">{item.table.name}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {item.dateStr}
                    {item.daysDiff < 0
                      ? `（已逾期 ${Math.abs(item.daysDiff)} 天）`
                      : item.daysDiff === 0
                        ? '（今天）'
                        : `（${item.daysDiff} 天后）`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onJumpToRecord(item.table.id, item.record.id);
                  onClose();
                }}
                className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#245BDB] hover:bg-[#EBF2FF]"
              >
                打开
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale flex flex-col max-h-[84vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0] shrink-0">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[#3370FF]" />
            <div>
              <h3 className="text-[15px] font-semibold text-[#1F2329]">
                今日焦点
              </h3>
              <p className="text-[11.5px] text-[#8F959E]">
                汇总「{base.title}」跨表逾期、今日与近 7 天事项 · 待办 {totalPending} 项
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {renderSection(
            '已逾期未完成',
            <AlertCircle className="w-4 h-4" />,
            groups.overdue,
            'text-[#C02E2E]',
            '太棒了，当前没有逾期未完成的事项。'
          )}
          {renderSection(
            `今日到期（${todayStr}）`,
            <CalendarClock className="w-4 h-4" />,
            groups.today,
            'text-[#245BDB]',
            '今天暂无到期的记录。'
          )}
          {renderSection(
            '未来 7 天',
            <Clock className="w-4 h-4" />,
            groups.upcoming,
            'text-[#1F2329]',
            '未来 7 天暂无即将到期的记录。'
          )}
        </div>
      </div>
    </div>
  );
}
