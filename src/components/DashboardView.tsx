import React, { useMemo, useState } from 'react';
import { BarChart3, Plus, Trash2, X } from 'lucide-react';
import type {
  DashboardMetric,
  DashboardWidget,
  DashboardWidgetType,
  FieldSchema,
  TableRecord,
  TableView,
  TeamMember,
} from '../types';
import { OPTION_COLOR_MAP } from '../types';
import { isEmptyCell, uid } from '../utils/tableEngine';

interface DashboardViewProps {
  fields: FieldSchema[];
  records: TableRecord[];
  view: TableView;
  members: TeamMember[];
  onUpdateWidgets: (widgets: DashboardWidget[]) => void;
  onOpenDetail: (recordId: string) => void;
}

const CHART_PALETTE = [
  '#3370FF',
  '#1FA862',
  '#F08C00',
  '#8250DF',
  '#0891B2',
  '#E5484D',
  '#5B62E6',
  '#86909C',
];

const WIDGET_TYPE_LABELS: Record<DashboardWidgetType, string> = {
  kpi: 'KPI 指标卡',
  bar: '横向柱状图',
  donut: '环形占比图',
  progress: '分组进度条',
};

const METRIC_LABELS: Record<DashboardMetric, string> = {
  count: '记录数量',
  sum: '字段求和',
  avg: '字段平均',
  checkedRate: '勾选占比 (%)',
};

function computeMetricValue(
  recs: TableRecord[],
  metric: DashboardMetric,
  field?: FieldSchema
): number {
  if (metric === 'count' || !field) return recs.length;
  if (metric === 'checkedRate') {
    if (recs.length === 0) return 0;
    const checked = recs.filter((r) => Boolean(r.values[field.id])).length;
    return Math.round((checked / recs.length) * 1000) / 10;
  }
  const nums = recs
    .map((r) => r.values[field.id])
    .filter((v) => !isEmptyCell(v) && !Number.isNaN(Number(v)))
    .map((v) => Number(v));
  if (nums.length === 0) return 0;
  const sum = nums.reduce((a, b) => a + b, 0);
  if (metric === 'sum') return Math.round(sum * 100) / 100;
  return Math.round((sum / nums.length) * 10) / 10;
}

function formatMetric(value: number, metric: DashboardMetric, field?: FieldSchema): string {
  if (metric === 'checkedRate') return `${value}%`;
  if (field?.numberFormat === 'currency' && metric !== 'count') {
    return `¥${value.toLocaleString('zh-CN')}`;
  }
  if (
    (field?.numberFormat === 'percent' || field?.type === 'progress') &&
    metric !== 'count'
  ) {
    return `${value}%`;
  }
  return value.toLocaleString('zh-CN');
}

interface BucketRow {
  key: string;
  label: string;
  color: string;
  value: number;
  records: TableRecord[];
}

function groupRecords(
  records: TableRecord[],
  groupField: FieldSchema | undefined,
  valueField: FieldSchema | undefined,
  metric: DashboardMetric,
  members: TeamMember[]
): BucketRow[] {
  if (!groupField) return [];
  const buckets = new Map<string, { label: string; color: string; records: TableRecord[] }>();

  if (groupField.type === 'select' && groupField.options) {
    groupField.options.forEach((opt, i) => {
      buckets.set(opt.id, {
        label: opt.label,
        color: OPTION_COLOR_MAP[opt.color]?.bar ?? CHART_PALETTE[i % CHART_PALETTE.length],
        records: [],
      });
    });
  } else if (groupField.type === 'owner') {
    members.forEach((m) => {
      buckets.set(m.id, { label: m.name, color: m.color, records: [] });
    });
  }

  for (const r of records) {
    const raw = r.values[groupField.id];
    if (isEmptyCell(raw)) {
      if (!buckets.has('__empty__')) {
        buckets.set('__empty__', { label: '未填写', color: '#C9CDD4', records: [] });
      }
      buckets.get('__empty__')!.records.push(r);
      continue;
    }
    const key = String(raw);
    if (!buckets.has(key)) {
      const idx = buckets.size;
      buckets.set(key, {
        label: key,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
        records: [],
      });
    }
    buckets.get(key)!.records.push(r);
  }

  return Array.from(buckets.entries())
    .filter(([, b]) => b.records.length > 0)
    .map(([key, b]) => ({
      key,
      label: b.label,
      color: b.color,
      records: b.records,
      value: computeMetricValue(b.records, metric, valueField),
    }));
}

export function DashboardView({
  fields,
  records,
  view,
  members,
  onUpdateWidgets,
  onOpenDetail,
}: DashboardViewProps) {
  const widgets = view.dashboardWidgets ?? [];
  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];
  const groupableFields = fields.filter(
    (f) => f.type === 'select' || f.type === 'owner' || f.type === 'checkbox'
  );
  const numericFields = fields.filter(
    (f) =>
      f.type === 'number' ||
      f.type === 'progress' ||
      f.type === 'rating' ||
      f.type === 'formula' ||
      f.type === 'lookup'
  );
  const checkboxFields = fields.filter((f) => f.type === 'checkbox');

  const [addingOpen, setAddingOpen] = useState(false);
  const [hoverTip, setHoverTip] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<{ title: string; records: TableRecord[] } | null>(
    null
  );

  // Add widget draft state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftType, setDraftType] = useState<DashboardWidgetType>('bar');
  const [draftMetric, setDraftMetric] = useState<DashboardMetric>('count');
  const [draftFieldId, setDraftFieldId] = useState<string>(groupableFields[0]?.id ?? '');
  const [draftValueFieldId, setDraftValueFieldId] = useState<string>(numericFields[0]?.id ?? '');
  const [draftSpan, setDraftSpan] = useState<3 | 4 | 6 | 12>(6);

  const handleOpenAdd = () => {
    setDraftTitle('');
    setDraftType('bar');
    setDraftMetric('count');
    setDraftFieldId(groupableFields[0]?.id ?? '');
    setDraftValueFieldId(numericFields[0]?.id ?? '');
    setDraftSpan(6);
    setAddingOpen(true);
  };

  const handleCreateWidget = (e: React.FormEvent) => {
    e.preventDefault();
    const title = draftTitle.trim() || WIDGET_TYPE_LABELS[draftType];
    const next: DashboardWidget = {
      id: uid('w'),
      title,
      type: draftType,
      metric: draftMetric,
      fieldId:
        draftType === 'kpi'
          ? draftMetric === 'checkedRate'
            ? draftFieldId || checkboxFields[0]?.id
            : draftMetric === 'count'
              ? undefined
              : draftValueFieldId || numericFields[0]?.id
          : draftFieldId || groupableFields[0]?.id,
      valueFieldId:
        draftType !== 'kpi' && (draftMetric === 'sum' || draftMetric === 'avg')
          ? draftValueFieldId || numericFields[0]?.id
          : undefined,
      span: draftType === 'kpi' ? 3 : draftSpan,
    };
    onUpdateWidgets([...widgets, next]);
    setAddingOpen(false);
  };

  const handleDeleteWidget = (id: string) => {
    onUpdateWidgets(widgets.filter((w) => w.id !== id));
  };

  const spanClass = (span: number) => {
    if (span === 3) return 'col-span-12 sm:col-span-6 lg:col-span-3';
    if (span === 4) return 'col-span-12 md:col-span-6 lg:col-span-4';
    if (span === 12) return 'col-span-12';
    return 'col-span-12 lg:col-span-6';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F5F6F7] p-5">
      <div className="max-w-[1360px] mx-auto space-y-4">
        {/* Dashboard header bar */}
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-[#1F2329]">数据概览仪表盘</h3>
            <p className="text-[12px] text-[#8F959E] mt-0.5">
              实时统计当前筛选视图下的 <span className="font-mono tabular-nums">{records.length}</span> 条记录（含公式与查找引用字段），点击图表色块可下钻查看明细
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            添加图表
          </button>
        </div>

        {widgets.length === 0 ? (
          <div className="py-20 text-center bg-white rounded-xl border border-dashed border-[#C9CDD4]">
            <BarChart3 className="w-8 h-8 text-[#8F959E] mx-auto mb-2" />
            <p className="text-[14px] font-medium text-[#1F2329]">尚未配置仪表盘组件</p>
            <p className="text-[12.5px] text-[#8F959E] mt-1">点击右上角「添加图表」创建 KPI 卡片、柱状图或环形图。</p>
          </div>
        ) : (
          <div className="grid grid-cols-12 gap-4">
            {widgets.map((w) => {
              const targetField = fields.find((f) => f.id === w.fieldId);
              const valField = fields.find((f) => f.id === (w.valueFieldId ?? w.fieldId));

              return (
                <div
                  key={w.id}
                  className={`${spanClass(w.span)} group bg-white rounded-xl border border-[#E4E6E9] p-4 flex flex-col`}
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <span className="text-[13px] font-medium text-[#646A73] truncate">
                      {w.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteWidget(w.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC] transition-all shrink-0"
                      title="删除图表"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {w.type === 'kpi' && (
                    <KPIWidgetContent
                      records={records}
                      metric={w.metric}
                      field={targetField}
                    />
                  )}

                  {w.type === 'bar' && (
                    <BarWidgetContent
                      records={records}
                      groupField={targetField}
                      valueField={w.metric === 'count' ? undefined : valField}
                      metric={w.metric}
                      members={members}
                      onDrill={(bucket) =>
                        setDrilldown({
                          title: `${w.title} · ${bucket.label}`,
                          records: bucket.records,
                        })
                      }
                      onHover={setHoverTip}
                    />
                  )}

                  {w.type === 'donut' && (
                    <DonutWidgetContent
                      records={records}
                      groupField={targetField}
                      valueField={w.metric === 'count' ? undefined : valField}
                      metric={w.metric}
                      members={members}
                      onDrill={(bucket) =>
                        setDrilldown({
                          title: `${w.title} · ${bucket.label}`,
                          records: bucket.records,
                        })
                      }
                      onHover={setHoverTip}
                    />
                  )}

                  {w.type === 'progress' && (
                    <ProgressWidgetContent
                      records={records}
                      groupField={targetField}
                      valueField={valField}
                      members={members}
                      onDrill={(bucket) =>
                        setDrilldown({
                          title: `${w.title} · ${bucket.label}`,
                          records: bucket.records,
                        })
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hover Tooltip Bar (lightweight subtle pill) */}
      {hoverTip && (
        <div className="fixed bottom-5 right-5 z-40 px-3 py-1.5 rounded-md bg-[#1F2329] text-white text-[12px] font-mono shadow-lg pointer-events-none">
          {hoverTip}
        </div>
      )}

      {/* Drill-down Records Modal */}
      {drilldown && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrilldown(null);
          }}
        >
          <div className="w-full max-w-lg bg-white rounded-xl border border-[#DEE0E3] shadow-xl overflow-hidden animate-fade-in-scale">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
              <div className="text-[14px] font-semibold text-[#1F2329]">
                {drilldown.title}（{drilldown.records.length} 条）
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="p-1 rounded hover:bg-[#F5F6F7] text-[#646A73]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[#F2F3F5]">
              {drilldown.records.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setDrilldown(null);
                    onOpenDetail(r.id);
                  }}
                  className="w-full px-5 py-3 text-left hover:bg-[#F7F9FC] flex items-center justify-between text-[13px] transition-colors"
                >
                  <span className="truncate font-medium text-[#1F2329]">
                    {primaryField ? String(r.values[primaryField.id] || '无标题') : r.id}
                  </span>
                  <span className="text-[12px] text-[#3370FF] shrink-0 ml-3">查看详情</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add Widget Modal */}
      {addingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAddingOpen(false);
          }}
        >
          <form
            onSubmit={handleCreateWidget}
            className="w-full max-w-md bg-white rounded-xl border border-[#DEE0E3] shadow-xl overflow-hidden animate-fade-in-scale"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
              <h4 className="text-[15px] font-semibold text-[#1F2329]">添加图表组件</h4>
              <button
                type="button"
                onClick={() => setAddingOpen(false)}
                className="p-1 rounded hover:bg-[#F5F6F7] text-[#646A73]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-[13px]">
              <div>
                <label className="block text-[12px] font-medium text-[#646A73] mb-1">图表标题</label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="例如：各状态任务分布"
                  className="w-full px-3 py-1.5 rounded-md border border-[#DEE0E3] focus:border-[#3370FF] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#646A73] mb-1">图表类型</label>
                  <select
                    value={draftType}
                    onChange={(e) => setDraftType(e.target.value as DashboardWidgetType)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                  >
                    {(Object.keys(WIDGET_TYPE_LABELS) as DashboardWidgetType[]).map((t) => (
                      <option key={t} value={t}>
                        {WIDGET_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#646A73] mb-1">统计口径</label>
                  <select
                    value={draftMetric}
                    onChange={(e) => setDraftMetric(e.target.value as DashboardMetric)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                  >
                    {(Object.keys(METRIC_LABELS) as DashboardMetric[]).map((m) => (
                      <option key={m} value={m}>
                        {METRIC_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {draftType !== 'kpi' && (
                <div>
                  <label className="block text-[12px] font-medium text-[#646A73] mb-1">分组字段</label>
                  <select
                    value={draftFieldId}
                    onChange={(e) => setDraftFieldId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                  >
                    {groupableFields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(draftMetric === 'sum' || draftMetric === 'avg') && (
                <div>
                  <label className="block text-[12px] font-medium text-[#646A73] mb-1">数值字段</label>
                  <select
                    value={draftValueFieldId}
                    onChange={(e) => setDraftValueFieldId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                  >
                    {numericFields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {draftType === 'kpi' && draftMetric === 'checkedRate' && (
                <div>
                  <label className="block text-[12px] font-medium text-[#646A73] mb-1">复选框字段</label>
                  <select
                    value={draftFieldId}
                    onChange={(e) => setDraftFieldId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                  >
                    {checkboxFields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {draftType !== 'kpi' && (
                <div>
                  <label className="block text-[12px] font-medium text-[#646A73] mb-1">卡片宽度</label>
                  <div className="flex gap-2">
                    {([6, 12] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setDraftSpan(sp)}
                        className={`flex-1 py-1.5 rounded-md border text-[12.5px] font-medium transition-colors ${
                          draftSpan === sp
                            ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB]'
                            : 'border-[#DEE0E3] text-[#646A73] hover:bg-[#F5F6F7]'
                        }`}
                      >
                        {sp === 6 ? '半宽 (1/2)' : '整行宽'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0]">
              <button
                type="button"
                onClick={() => setAddingOpen(false)}
                className="px-3.5 py-1.5 rounded-md text-[13px] text-[#646A73] hover:bg-[#EBEDF0]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB]"
              >
                确认添加
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function KPIWidgetContent({
  records,
  metric,
  field,
}: {
  records: TableRecord[];
  metric: DashboardMetric;
  field?: FieldSchema;
}) {
  const value = useMemo(() => computeMetricValue(records, metric, field), [records, metric, field]);
  const display = formatMetric(value, metric, field);
  return (
    <div className="mt-auto">
      <div className="font-mono text-[28px] font-semibold tracking-tight text-[#1F2329] tabular-nums leading-tight">
        {display}
      </div>
      <div className="mt-1 text-[11.5px] text-[#8F959E]">
        {METRIC_LABELS[metric]}
        {field ? ` · ${field.name}` : ''}
      </div>
    </div>
  );
}

function BarWidgetContent({
  records,
  groupField,
  valueField,
  metric,
  members,
  onDrill,
  onHover,
}: {
  records: TableRecord[];
  groupField?: FieldSchema;
  valueField?: FieldSchema;
  metric: DashboardMetric;
  members: TeamMember[];
  onDrill: (bucket: BucketRow) => void;
  onHover: (tip: string | null) => void;
}) {
  const rows = useMemo(
    () => groupRecords(records, groupField, valueField, metric, members),
    [records, groupField, valueField, metric, members]
  );
  const maxVal = Math.max(1, ...rows.map((r) => r.value));

  if (rows.length === 0) {
    return <p className="text-[12.5px] text-[#8F959E] py-6 text-center">暂无可聚合数据</p>;
  }

  return (
    <div className="space-y-3">
      {rows.map((b) => {
        const pct = Math.max(3, Math.round((b.value / maxVal) * 100));
        const valText = formatMetric(b.value, metric, valueField);
        return (
          <button
            key={b.key}
            type="button"
            onClick={() => onDrill(b)}
            onMouseEnter={() => onHover(`${b.label}: ${valText} (${b.records.length} 条记录)`)}
            onMouseLeave={() => onHover(null)}
            className="w-full text-left group/row space-y-1"
          >
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="text-[#1F2329] font-medium truncate group-hover/row:text-[#3370FF] transition-colors">
                {b.label}
              </span>
              <span className="font-mono text-[#646A73] tabular-nums shrink-0 ml-2">
                {valText}
              </span>
            </div>
            <div className="h-2.5 w-full rounded bg-[#F0F1F3] overflow-hidden">
              <div
                className="h-full rounded transition-all duration-300 group-hover/row:opacity-85"
                style={{ width: `${pct}%`, backgroundColor: b.color }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}

function DonutWidgetContent({
  records,
  groupField,
  valueField,
  metric,
  members,
  onDrill,
  onHover,
}: {
  records: TableRecord[];
  groupField?: FieldSchema;
  valueField?: FieldSchema;
  metric: DashboardMetric;
  members: TeamMember[];
  onDrill: (bucket: BucketRow) => void;
  onHover: (tip: string | null) => void;
}) {
  const rows = useMemo(
    () => groupRecords(records, groupField, valueField, metric, members),
    [records, groupField, valueField, metric, members]
  );
  const total = rows.reduce((acc, r) => acc + Math.max(0, r.value), 0);

  if (rows.length === 0 || total === 0) {
    return <p className="text-[12.5px] text-[#8F959E] py-6 text-center">暂无分布数据</p>;
  }

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 py-1">
      <div className="relative w-[136px] h-[136px] shrink-0">
        <svg viewBox="0 0 136 136" className="w-full h-full -rotate-90">
          {rows.map((b) => {
            const fraction = Math.max(0, b.value) / total;
            const dash = fraction * circumference;
            const currentOffset = offsetAcc;
            offsetAcc += dash;
            const valText = formatMetric(b.value, metric, valueField);
            return (
              <circle
                key={b.key}
                cx={68}
                cy={68}
                r={radius}
                fill="none"
                stroke={b.color}
                strokeWidth={20}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-currentOffset}
                className="cursor-pointer hover:opacity-80 transition-opacity"
                onClick={() => onDrill(b)}
                onMouseEnter={() =>
                  onHover(`${b.label}: ${valText} (${Math.round(fraction * 100)}%)`)
                }
                onMouseLeave={() => onHover(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-mono text-[16px] font-semibold text-[#1F2329] tabular-nums">
            {total >= 10000 ? `${(total / 10000).toFixed(1)}w` : total.toLocaleString('zh-CN')}
          </span>
          <span className="text-[10.5px] text-[#8F959E]">合计</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2 min-w-0">
        {rows.map((b) => {
          const pct = Math.round((Math.max(0, b.value) / total) * 100);
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => onDrill(b)}
              className="w-full flex items-center justify-between gap-2 text-[12.5px] hover:bg-[#F5F6F7] px-2 py-1 rounded transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: b.color }}
                />
                <span className="truncate text-[#1F2329]">{b.label}</span>
              </span>
              <span className="font-mono text-[#646A73] tabular-nums shrink-0">
                {pct}%
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ProgressWidgetContent({
  records,
  groupField,
  valueField,
  members,
  onDrill,
}: {
  records: TableRecord[];
  groupField?: FieldSchema;
  valueField?: FieldSchema;
  members: TeamMember[];
  onDrill: (bucket: BucketRow) => void;
}) {
  const rows = useMemo(
    () => groupRecords(records, groupField, valueField, 'avg', members),
    [records, groupField, valueField, members]
  );

  if (rows.length === 0) {
    return <p className="text-[12.5px] text-[#8F959E] py-6 text-center">暂无进度数据</p>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
      {rows.map((b) => {
        const pct = Math.max(0, Math.min(100, Math.round(b.value)));
        const barColor =
          pct >= 100 ? '#1FA862' : pct >= 60 ? '#3370FF' : pct >= 30 ? '#F08C00' : '#86909C';
        return (
          <button
            key={b.key}
            type="button"
            onClick={() => onDrill(b)}
            className="text-left space-y-1.5 hover:bg-[#FAFBFD] p-2 -m-2 rounded-lg transition-colors"
          >
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="font-medium text-[#1F2329] truncate">
                {b.label}
                <span className="text-[#8F959E] font-normal ml-1.5">({b.records.length})</span>
              </span>
              <span className="font-mono text-[#1F2329] tabular-nums">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#EBEDF0] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: barColor }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}
