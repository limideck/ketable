import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Link2, Plus } from 'lucide-react';
import type {
  CellValue,
  DateRangeValue,
  FieldSchema,
  TableRecord,
  TableView,
  TeamMember,
} from '../types';
import { OPTION_COLOR_MAP } from '../types';
import { addDays, diffDays, isDateRange, toISODate } from '../utils/tableEngine';
import { MemberAvatar } from './CellRenderer';

interface CalendarViewProps {
  baseId?: string;
  tableId?: string;
  inboundToken?: string;
  fields: FieldSchema[];
  records: TableRecord[];
  view: TableView;
  members: TeamMember[];
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => void;
  onAddRecord: (preset?: Record<string, CellValue>) => void;
  onOpenDetail: (recordId: string) => void;
  onUpdateViewConfig: (patch: Partial<TableView>) => void;
}

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function startOfWeekMonday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getMonthGridDays(year: number, month: number): Date[] {
  const firstOfMonth = new Date(year, month, 1);
  const start = startOfWeekMonday(firstOfMonth);
  const lastOfMonth = new Date(year, month + 1, 0);
  const endWeekStart = startOfWeekMonday(lastOfMonth);
  const totalDays = Math.round((endWeekStart.getTime() - start.getTime()) / 86400000) + 7;
  const count = Math.max(35, totalDays);
  return Array.from({ length: count }, (_, i) => {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);
    return dt;
  });
}

function getWeekDays(anchor: Date): Date[] {
  const start = startOfWeekMonday(anchor);
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);
    return dt;
  });
}

export function CalendarView({
  baseId,
  tableId,
  inboundToken,
  fields,
  records,
  view,
  members,
  onUpdateCell,
  onAddRecord,
  onOpenDetail,
  onUpdateViewConfig,
}: CalendarViewProps) {
  const dateFields = fields.filter((f) => f.type === 'date' || f.type === 'dateRange');
  const activeDateField =
    dateFields.find((f) => f.id === view.calendarDateFieldId) ?? dateFields[0];
  const colorField = fields.find((f) => f.type === 'select');
  const ownerField = fields.find((f) => f.type === 'owner');
  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];

  const [mode, setMode] = useState<'month' | 'week'>(view.calendarMode ?? 'month');
  const [cursor, setCursor] = useState<Date>(() => {
    // Center on first record's date if present so seed data is immediately visible
    if (activeDateField) {
      for (const r of records) {
        const val = r.values[activeDateField.id];
        const iso = isDateRange(val) ? val.start : typeof val === 'string' ? val.slice(0, 10) : '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
          const [y, m, d] = iso.split('-').map(Number);
          return new Date(y, m - 1, d);
        }
      }
    }
    return new Date();
  });
  const [dragRecordId, setDragRecordId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [copiedIcs, setCopiedIcs] = useState(false);

  const todayIso = toISODate(new Date());

  const gridDays = useMemo(() => {
    return mode === 'month'
      ? getMonthGridDays(cursor.getFullYear(), cursor.getMonth())
      : getWeekDays(cursor);
  }, [cursor, mode]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, TableRecord[]>();
    if (!activeDateField) return map;

    const push = (iso: string, rec: TableRecord) => {
      if (!map.has(iso)) map.set(iso, []);
      map.get(iso)!.push(rec);
    };

    for (const r of records) {
      const val = r.values[activeDateField.id];
      if (activeDateField.type === 'dateRange' && isDateRange(val) && val.start) {
        const s = val.start;
        const e = val.end && val.end >= s ? val.end : s;
        // Map across visible range only to keep render fast
        const gridStart = toISODate(gridDays[0]);
        const gridEnd = toISODate(gridDays[gridDays.length - 1]);
        const clampStart = s < gridStart ? gridStart : s;
        const clampEnd = e > gridEnd ? gridEnd : e;
        if (clampStart <= clampEnd) {
          const span = Math.min(42, diffDays(clampStart, clampEnd));
          for (let i = 0; i <= span; i++) {
            push(addDays(clampStart, i), r);
          }
        }
      } else if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
        push(val.slice(0, 10), r);
      }
    }

    return map;
  }, [activeDateField, records, gridDays]);

  const handleShift = (dir: -1 | 1) => {
    const next = new Date(cursor);
    if (mode === 'month') {
      next.setMonth(cursor.getMonth() + dir);
    } else {
      next.setDate(cursor.getDate() + dir * 7);
    }
    setCursor(next);
  };

  const handleDropOnDate = (targetIso: string) => {
    if (!dragRecordId || !activeDateField) {
      setDragRecordId(null);
      setDragOverDate(null);
      return;
    }
    const rec = records.find((r) => r.id === dragRecordId);
    if (!rec) return;

    if (activeDateField.type === 'dateRange') {
      const cur = rec.values[activeDateField.id];
      let dur = 2;
      if (isDateRange(cur) && cur.start && cur.end) {
        dur = Math.max(0, diffDays(cur.start, cur.end));
      }
      const nextVal: DateRangeValue = {
        start: targetIso,
        end: addDays(targetIso, dur),
      };
      onUpdateCell(rec.id, activeDateField.id, nextVal);
    } else {
      onUpdateCell(rec.id, activeDateField.id, targetIso);
    }
    setDragRecordId(null);
    setDragOverDate(null);
  };

  const handleCreateOnDate = (targetIso: string) => {
    if (!activeDateField) {
      onAddRecord();
      return;
    }
    if (activeDateField.type === 'dateRange') {
      onAddRecord({ [activeDateField.id]: { start: targetIso, end: targetIso } });
    } else {
      onAddRecord({ [activeDateField.id]: targetIso });
    }
  };

  if (!activeDateField) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#F5F6F7] text-center p-8">
        <div>
          <p className="text-[14px] font-medium text-[#1F2329]">
            当前数据表缺少「日期」或「日期区间」字段
          </p>
          <p className="mt-1 text-[12.5px] text-[#8F959E]">
            请在表格视图添加日期字段后再使用日历视图。
          </p>
        </div>
      </div>
    );
  }

  const headerTitle =
    mode === 'month'
      ? `${cursor.getFullYear()} 年 ${cursor.getMonth() + 1} 月`
      : `${toISODate(gridDays[0]).slice(5).replace('-', '/')} – ${toISODate(gridDays[6]).slice(5).replace('-', '/')}`;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Calendar Top Sub-Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#EBEDF0] shrink-0">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-[#DEE0E3] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => handleShift(-1)}
              className="p-1.5 text-[#646A73] hover:bg-[#F5F6F7]"
              aria-label="上一周期"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursor(new Date())}
              className="px-2.5 py-1 text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] border-x border-[#EBEDF0]"
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => handleShift(1)}
              className="p-1.5 text-[#646A73] hover:bg-[#F5F6F7]"
              aria-label="下一周期"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <span className="text-[14px] font-semibold text-[#1F2329] ml-1 tabular-nums">
            {headerTitle}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-[12.5px] text-[#646A73]">
            <span>日期字段：</span>
            <select
              value={activeDateField.id}
              onChange={(e) => onUpdateViewConfig({ calendarDateFieldId: e.target.value })}
              className="px-2 py-1 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[12.5px] outline-none focus:border-[#3370FF]"
            >
              {dateFields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {baseId && tableId && inboundToken && activeDateField && (
            <button
              type="button"
              onClick={async () => {
                const origin = typeof window !== 'undefined' ? window.location.origin : '';
                const url = `${origin}/api/calendar/${encodeURIComponent(baseId)}/${encodeURIComponent(tableId)}.ics?fieldId=${encodeURIComponent(activeDateField.id)}&token=${encodeURIComponent(inboundToken)}`;
                await navigator.clipboard?.writeText(url).catch(() => {});
                setCopiedIcs(true);
                window.setTimeout(() => setCopiedIcs(false), 1800);
              }}
              title="复制 iCalendar (.ics) 订阅地址，可添加到 Apple / Google / Outlook 日历"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DEE0E3] bg-white hover:bg-[#EBF2FF] hover:text-[#245BDB] text-[12px] text-[#646A73] transition-colors shrink-0"
            >
              {copiedIcs ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1FA862]" />
                  已复制订阅
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  订阅 .ics
                </>
              )}
            </button>
          )}
          <div className="inline-flex rounded-md border border-[#DEE0E3] overflow-hidden text-[12.5px]">
            <button
              type="button"
              onClick={() => {
                setMode('month');
                onUpdateViewConfig({ calendarMode: 'month' });
              }}
              className={`px-3 py-1 font-medium transition-colors ${
                mode === 'month'
                  ? 'bg-[#EBF2FF] text-[#245BDB]'
                  : 'bg-white text-[#646A73] hover:bg-[#F5F6F7]'
              }`}
            >
              月
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('week');
                onUpdateViewConfig({ calendarMode: 'week' });
              }}
              className={`px-3 py-1 font-medium border-l border-[#DEE0E3] transition-colors ${
                mode === 'week'
                  ? 'bg-[#EBF2FF] text-[#245BDB]'
                  : 'bg-white text-[#646A73] hover:bg-[#F5F6F7]'
              }`}
            >
              周
            </button>
          </div>
        </div>
      </div>

      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-[#DEE0E3] bg-[#F7F8FA] shrink-0">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className="px-3 py-2 text-[12px] font-medium text-[#646A73] border-r border-[#EBEDF0] last:border-r-0"
          >
            {w}
          </div>
        ))}
      </div>

      {/* Calendar Cells */}
      <div className="flex-1 overflow-y-auto">
        <div
          className={`grid grid-cols-7 ${
            mode === 'month' ? 'auto-rows-[minmax(112px,1fr)]' : 'min-h-full auto-rows-[minmax(420px,1fr)]'
          }`}
        >
          {gridDays.map((day) => {
            const iso = toISODate(day);
            const isToday = iso === todayIso;
            const isOtherMonth =
              mode === 'month' && day.getMonth() !== cursor.getMonth();
            const isDropTarget = dragOverDate === iso;
            const dayEvents = eventsByDate.get(iso) ?? [];
            const maxVisible = mode === 'month' ? 3 : 20;

            return (
              <div
                key={iso}
                onDragOver={(e) => {
                  if (!dragRecordId) return;
                  e.preventDefault();
                  setDragOverDate(iso);
                }}
                onDragLeave={() => {
                  if (dragOverDate === iso) setDragOverDate(null);
                }}
                onDrop={() => handleDropOnDate(iso)}
                className={`group border-r border-b border-[#EBEDF0] p-1.5 flex flex-col transition-colors ${
                  isDropTarget
                    ? 'bg-[#EBF2FF]'
                    : isOtherMonth
                      ? 'bg-[#FAFBFD]'
                      : 'bg-white hover:bg-[#FAFBFD]'
                }`}
              >
                <div className="flex items-center justify-between mb-1 px-0.5">
                  <span
                    className={`inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-full font-mono text-[12px] tabular-nums ${
                      isToday
                        ? 'bg-[#3370FF] text-white font-semibold'
                        : isOtherMonth
                          ? 'text-[#B0B5BD]'
                          : 'text-[#1F2329]'
                    }`}
                  >
                    {day.getDate() === 1 ? `${day.getMonth() + 1}月1日` : day.getDate()}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCreateOnDate(iso)}
                    title={`在 ${iso} 新建记录`}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-[#8F959E] hover:text-[#3370FF] hover:bg-[#EBF2FF] transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1 flex-1 overflow-hidden">
                  {dayEvents.slice(0, maxVisible).map((rec) => {
                    const title = primaryField
                      ? String(rec.values[primaryField.id] || '无标题')
                      : '无标题';
                    const optId = colorField ? rec.values[colorField.id] : undefined;
                    const opt = colorField?.options?.find((o) => o.id === optId);
                    const c = opt
                      ? OPTION_COLOR_MAP[opt.color] ?? OPTION_COLOR_MAP.blue
                      : OPTION_COLOR_MAP.blue;
                    const ownerId = ownerField ? rec.values[ownerField.id] : undefined;
                    const owner = members.find((m) => m.id === ownerId);

                    return (
                      <div
                        key={rec.id}
                        draggable
                        onDragStart={() => setDragRecordId(rec.id)}
                        onDragEnd={() => {
                          setDragRecordId(null);
                          setDragOverDate(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDetail(rec.id);
                        }}
                        className={`flex items-center gap-1 px-1.5 py-[3px] rounded text-[11.5px] leading-[16px] cursor-pointer hover:opacity-85 transition-opacity ${c.bg} ${c.text}`}
                        title={`${title}（拖拽可调整日期）`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c.dot}`} />
                        <span className="truncate font-medium flex-1">{title}</span>
                        {owner && mode === 'week' && (
                          <MemberAvatar member={owner} size="xs" />
                        )}
                      </div>
                    );
                  })}
                  {dayEvents.length > maxVisible && (
                    <div className="px-1.5 text-[11px] font-mono text-[#8F959E]">
                      +{dayEvents.length - maxVisible} 条记录
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
