import React, { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  CellValue,
  FieldSchema,
  TableRecord,
  TableView,
  TeamMember,
} from '../types';
import { OPTION_COLOR_MAP } from '../types';
import {
  addDays,
  diffDays,
  isDateRange,
  parseLocalDate,
  toISODate,
} from '../utils/tableEngine';
import { MemberAvatar } from './CellRenderer';

interface GanttViewProps {
  fields: FieldSchema[];
  records: TableRecord[];
  view: TableView;
  members: TeamMember[];
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => void;
  onAddRecord: (preset?: Record<string, CellValue>) => void;
  onOpenDetail: (recordId: string) => void;
}

const LEFT_LIST_WIDTH = 280;
const ROW_HEIGHT = 44;

export function GanttView({
  fields,
  records,
  view,
  members,
  onUpdateCell,
  onAddRecord,
  onOpenDetail,
}: GanttViewProps) {
  const [zoom, setZoom] = useState<'day' | 'week'>('day');
  const dayWidth = zoom === 'day' ? 38 : 22;

  const dragRef = useRef<{
    recordId: string;
    mode: 'move' | 'start' | 'end';
    originX: number;
    origStart: string;
    origEnd: string;
  } | null>(null);

  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];
  const dateField =
    fields.find((f) => f.id === view.ganttDateFieldId) ??
    fields.find((f) => f.type === 'dateRange');
  const colorField =
    fields.find((f) => f.id === view.ganttColorFieldId) ??
    fields.find((f) => f.type === 'select');
  const ownerField = fields.find((f) => f.type === 'owner');
  const progressField = fields.find((f) => f.type === 'progress');

  const [dragTooltip, setDragTooltip] = useState<{ label: string; x: number; y: number } | null>(null);
  const todayStr = useMemo(() => toISODate(new Date()), []);

  const { rangeStart, totalDays, dayHeaders } = useMemo(() => {
    let minDate = '2026-12-12';
    let maxDate = '2027-01-18';

    if (dateField) {
      for (const r of records) {
        const v = r.values[dateField.id];
        if (isDateRange(v)) {
          if (v.start && v.start < minDate) minDate = v.start;
          if (v.end && v.end > maxDate) maxDate = v.end;
        }
      }
    }

    const paddedStart = addDays(minDate, -3);
    const paddedEnd = addDays(maxDate, 7);
    const count = Math.max(30, diffDays(paddedStart, paddedEnd) + 1);

    const headers: Array<{ iso: string; day: number; month: number; isWeekend: boolean; isToday: boolean; weekday: string }> = [];
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    for (let i = 0; i < count; i++) {
      const iso = addDays(paddedStart, i);
      const dt = parseLocalDate(iso);
      const wd = dt.getDay();
      headers.push({
        iso,
        day: dt.getDate(),
        month: dt.getMonth() + 1,
        isWeekend: wd === 0 || wd === 6,
        isToday: iso === todayStr,
        weekday: weekdays[wd],
      });
    }

    return { rangeStart: paddedStart, totalDays: count, dayHeaders: headers };
  }, [dateField, records]);

  if (!dateField) {
    return (
      <div className="flex-1 flex items-center justify-center bg-white text-center p-8">
        <div>
          <p className="text-[14px] font-medium text-[#1F2329]">
            当前数据表缺少「日期区间」字段
          </p>
          <p className="mt-1 text-[12.5px] text-[#8F959E]">
            请在表格视图中新增一个日期区间字段以启用甘特图排期。
          </p>
        </div>
      </div>
    );
  }

  const startBarDrag = (
    e: React.MouseEvent,
    recordId: string,
    mode: 'move' | 'start' | 'end',
    origStart: string,
    origEnd: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      recordId,
      mode,
      originX: e.clientX,
      origStart,
      origEnd,
    };

    let moved = false;

    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.originX;
      const deltaDays = Math.round(dx / dayWidth);
      if (deltaDays === 0) return;
      moved = true;

      let nextStart = dragRef.current.origStart;
      let nextEnd = dragRef.current.origEnd;

      if (dragRef.current.mode === 'move') {
        nextStart = addDays(dragRef.current.origStart, deltaDays);
        nextEnd = addDays(dragRef.current.origEnd, deltaDays);
      } else if (dragRef.current.mode === 'start') {
        const candidate = addDays(dragRef.current.origStart, deltaDays);
        nextStart = candidate <= dragRef.current.origEnd ? candidate : dragRef.current.origEnd;
      } else if (dragRef.current.mode === 'end') {
        const candidate = addDays(dragRef.current.origEnd, deltaDays);
        nextEnd = candidate >= dragRef.current.origStart ? candidate : dragRef.current.origStart;
      }

      const dur = Math.max(1, diffDays(nextStart, nextEnd) + 1);
      setDragTooltip({
        label: `${nextStart.slice(5)} ~ ${nextEnd.slice(5)}（${dur} 天）`,
        x: Math.min(ev.clientX + 12, window.innerWidth - 190),
        y: Math.max(12, ev.clientY - 36),
      });

      onUpdateCell(dragRef.current.recordId, dateField.id, {
        start: nextStart,
        end: nextEnd,
      });
    };

    const onUp = () => {
      const wasMoved = moved;
      const targetId = dragRef.current?.recordId;
      dragRef.current = null;
      setDragTooltip(null);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      if (!wasMoved && targetId) {
        onOpenDetail(targetId);
      }
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const todayOffset = diffDays(rangeStart, todayStr);
  const timelineWidth = totalDays * dayWidth;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Sub-header controls */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#EBEDF0] bg-[#FAFBFB] shrink-0">
        <div className="text-[12.5px] text-[#646A73]">
          排期字段：<span className="font-medium text-[#1F2329]">{dateField.name}</span>
          <span className="mx-2 text-[#DEE0E3]">|</span>
          <span>可横向拖拽时间条或拉动两端调整排期</span>
        </div>
        <div className="flex items-center gap-1 p-0.5 bg-[#EFF0F1] rounded-md">
          <button
            type="button"
            onClick={() => setZoom('day')}
            className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors ${
              zoom === 'day'
                ? 'bg-white text-[#1F2329] shadow-xs'
                : 'text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            按日
          </button>
          <button
            type="button"
            onClick={() => setZoom('week')}
            className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors ${
              zoom === 'week'
                ? 'bg-white text-[#1F2329] shadow-xs'
                : 'text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            紧凑
          </button>
        </div>
      </div>

      {/* Main Split Gantt Area */}
      <div className="flex-1 flex overflow-auto relative">
        {/* Left Sticky Task List */}
        <div
          style={{ width: LEFT_LIST_WIDTH }}
          className="sticky left-0 z-30 shrink-0 bg-white border-r border-[#DEE0E3] shadow-[2px_0_6px_-2px_rgba(31,35,41,0.06)] flex flex-col"
        >
          <div className="sticky top-0 z-40 h-[52px] px-3 flex items-center justify-between bg-[#F7F8FA] border-b border-[#DEE0E3] text-[12.5px] font-medium text-[#1F2329]">
            <span>任务列表</span>
            <span className="text-[11.5px] font-mono text-[#8F959E] tabular-nums">
              {records.length} 条
            </span>
          </div>

          {records.map((rec) => {
            const title = primaryField
              ? String(rec.values[primaryField.id] || '无标题任务')
              : '无标题任务';
            const owner = ownerField
              ? members.find((m) => m.id === rec.values[ownerField.id])
              : undefined;

            return (
              <div
                key={rec.id}
                style={{ height: ROW_HEIGHT }}
                onClick={() => onOpenDetail(rec.id)}
                className="flex items-center justify-between gap-2 px-3 border-b border-[#EBEDF0] hover:bg-[#F7F9FC] cursor-pointer transition-colors"
              >
                <span className="text-[13px] text-[#1F2329] truncate">{title}</span>
                {owner && <MemberAvatar member={owner} size="xs" />}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() =>
              onAddRecord({
                [dateField.id]: { start: todayStr, end: addDays(todayStr, 5) },
              })
            }
            className="flex items-center gap-1.5 px-3 h-[38px] text-[12.5px] text-[#646A73] hover:text-[#3370FF] hover:bg-[#F7F8FA] border-b border-[#EBEDF0] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            添加排期任务
          </button>
        </div>

        {/* Right Timeline Grid */}
        <div style={{ width: timelineWidth }} className="relative shrink-0 flex flex-col">
          {/* Calendar Header */}
          <div className="sticky top-0 z-20 flex h-[52px] bg-[#F7F8FA] border-b border-[#DEE0E3] select-none">
            {dayHeaders.map((d, idx) => {
              const showMonth = idx === 0 || d.day === 1;
              return (
                <div
                  key={d.iso}
                  style={{ width: dayWidth }}
                  className={`shrink-0 border-r border-[#EBEDF0] flex flex-col items-center justify-end pb-1.5 text-[11px] font-mono tabular-nums ${
                    d.isToday
                      ? 'bg-[#EBF2FF] text-[#3370FF] font-semibold'
                      : d.isWeekend
                        ? 'bg-[#F1F2F4] text-[#8F959E]'
                        : 'text-[#646A73]'
                  }`}
                >
                  {showMonth && (
                    <span className="text-[10px] font-sans text-[#8F959E] leading-none mb-0.5 whitespace-nowrap">
                      {d.month}月
                    </span>
                  )}
                  <span className="leading-none">{d.day}</span>
                  {zoom === 'day' && (
                    <span className="text-[9.5px] font-sans opacity-70 mt-0.5 leading-none">
                      {d.weekday}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Grid Rows + Bars */}
          <div className="relative flex-1">
            {/* Background vertical columns */}
            <div className="absolute inset-0 flex pointer-events-none">
              {dayHeaders.map((d) => (
                <div
                  key={d.iso}
                  style={{ width: dayWidth }}
                  className={`shrink-0 h-full border-r border-[#F0F1F3] ${
                    d.isWeekend ? 'bg-[#FAFBFB]' : ''
                  }`}
                />
              ))}
            </div>

            {/* Today vertical indicator line */}
            {todayOffset >= 0 && todayOffset < totalDays && (
              <div
                style={{ left: todayOffset * dayWidth + dayWidth / 2 }}
                className="absolute top-0 bottom-0 w-px bg-[#3370FF] z-10 pointer-events-none"
              >
                <span className="absolute -top-0 -translate-x-1/2 px-1 py-0.5 rounded bg-[#3370FF] text-white text-[9px] font-medium leading-none">
                  今
                </span>
              </div>
            )}

            {/* Task Bars */}
            {records.map((rec) => {
              const rangeVal = rec.values[dateField.id];
              const hasRange =
                isDateRange(rangeVal) && rangeVal.start && rangeVal.end;
              const startOffset = hasRange ? diffDays(rangeStart, rangeVal.start) : 0;
              const spanDays = hasRange
                ? Math.max(1, diffDays(rangeVal.start, rangeVal.end) + 1)
                : 0;
              const barLeft = startOffset * dayWidth;
              const barWidth = spanDays * dayWidth;

              const colorOptId = colorField ? rec.values[colorField.id] : null;
              const colorOpt =
                colorField?.options?.find((o) => o.id === colorOptId);
              const barColor = colorOpt
                ? OPTION_COLOR_MAP[colorOpt.color]?.bar
                : '#3370FF';

              const title = primaryField
                ? String(rec.values[primaryField.id] || '无标题任务')
                : '无标题任务';
              const pct = progressField
                ? Math.max(0, Math.min(100, Number(rec.values[progressField.id]) || 0))
                : 0;

              return (
                <div
                  key={rec.id}
                  style={{ height: ROW_HEIGHT }}
                  className="relative border-b border-[#EBEDF0]"
                >
                  {hasRange && rangeVal.start === rangeVal.end ? (
                    <div
                      onMouseDown={(e) =>
                        startBarDrag(e, rec.id, 'move', rangeVal.start, rangeVal.end)
                      }
                      style={{ left: barLeft + dayWidth / 2 - 10 }}
                      title={`里程碑：${title} (${rangeVal.start})`}
                      className="group absolute top-[12px] w-5 h-5 flex items-center justify-center cursor-grab active:cursor-grabbing z-10"
                    >
                      <span
                        style={{ backgroundColor: barColor }}
                        className="w-3.5 h-3.5 rotate-45 rounded-[2px] border-2 border-white shadow-sm block group-hover:scale-115 transition-transform"
                      />
                      <span className="absolute left-6 whitespace-nowrap text-[11px] font-medium text-[#1F2329] bg-white/95 border border-[#EBEDF0] rounded px-1.5 py-0.5 shadow-xs">
                        ◆ {title}
                      </span>
                    </div>
                  ) : hasRange ? (
                    <div
                      onMouseDown={(e) =>
                        startBarDrag(e, rec.id, 'move', rangeVal.start, rangeVal.end)
                      }
                      style={{
                        left: barLeft + 2,
                        width: Math.max(24, barWidth - 4),
                        backgroundColor: barColor,
                      }}
                      title={`${title} (${rangeVal.start} ~ ${rangeVal.end})`}
                      className="group absolute top-2 bottom-2 rounded-md shadow-xs cursor-grab active:cursor-grabbing flex items-center px-2.5 overflow-hidden select-none z-10 hover:brightness-95 transition-[filter]"
                    >
                      {/* Progress fill overlay */}
                      {progressField && pct > 0 && pct < 100 && (
                        <div
                          style={{ width: `${pct}%` }}
                          className="absolute inset-y-0 left-0 bg-black/15 pointer-events-none"
                        />
                      )}

                      <span className="relative text-[11.5px] font-medium text-white truncate">
                        {title}
                      </span>

                      {/* Left Resize Handle */}
                      <div
                        onMouseDown={(e) =>
                          startBarDrag(e, rec.id, 'start', rangeVal.start, rangeVal.end)
                        }
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/35"
                      />
                      {/* Right Resize Handle */}
                      <div
                        onMouseDown={(e) =>
                          startBarDrag(e, rec.id, 'end', rangeVal.start, rangeVal.end)
                        }
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/35"
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {dragTooltip && (
        <div
          style={{ left: dragTooltip.x, top: dragTooltip.y }}
          className="fixed z-[90] px-2.5 py-1 rounded-md bg-[#1F2329] text-white text-[11.5px] font-mono shadow-lg pointer-events-none"
        >
          {dragTooltip.label}
        </div>
      )}
    </div>
  );
}
