import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  ConditionalFormatRule,
  FieldSchema,
  FilterOperator,
  FilterRule,
  OptionColorKey,
  RowHeightMode,
  SortRule,
  TableView,
  TeamMember,
} from '../types';
import { OPTION_COLOR_KEYS, OPTION_COLOR_MAP } from '../types';
import { FieldTypeIcon } from './FieldIcon';
import { uid } from '../utils/tableEngine';

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  contains: '包含',
  notContains: '不包含',
  equals: '等于',
  notEquals: '不等于',
  isEmpty: '为空',
  isNotEmpty: '不为空',
  gt: '大于',
  lt: '小于',
};

export function FieldsPopover({
  fields,
  view,
  onToggleHide,
  onToggleFreeze,
  onShowAll,
  onOpenAddField,
}: {
  fields: FieldSchema[];
  view: TableView;
  onToggleHide: (fieldId: string) => void;
  onToggleFreeze: () => void;
  onShowAll: () => void;
  onOpenAddField: () => void;
}) {
  const hiddenSet = new Set(view.hiddenFieldIds);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-[calc(100%+6px)] z-50 w-64 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.14)] p-2 animate-fade-in-scale"
    >
      <div className="flex items-center justify-between px-2 py-1 mb-1">
        <span className="text-[12px] font-semibold text-[#1F2329]">字段显隐配置</span>
        <button
          type="button"
          onClick={onShowAll}
          className="text-[11.5px] text-[#3370FF] hover:underline"
        >
          全部显示
        </button>
      </div>

      <div className="max-h-60 overflow-y-auto space-y-0.5">
        {fields.map((field) => {
          const isHidden = hiddenSet.has(field.id);
          return (
            <button
              key={field.id}
              type="button"
              disabled={field.isPrimary}
              onClick={() => onToggleHide(field.id)}
              className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[12.5px] transition-colors ${
                field.isPrimary
                  ? 'text-[#1F2329] bg-[#F7F8FA] cursor-default'
                  : 'hover:bg-[#F5F6F7] text-[#1F2329]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <FieldTypeIcon type={field.type} />
                <span className={`truncate ${isHidden ? 'text-[#8F959E]' : ''}`}>
                  {field.name}
                </span>
              </span>
              {field.isPrimary ? (
                <Lock className="w-3 h-3 text-[#C9CDD4] shrink-0" />
              ) : isHidden ? (
                <EyeOff className="w-3.5 h-3.5 text-[#C9CDD4] shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-[#3370FF] shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-2 pt-2 border-t border-[#EBEDF0] space-y-1">
        <label className="flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[#F5F6F7] cursor-pointer text-[12.5px] text-[#1F2329]">
          <span>冻结首列</span>
          <input
            type="checkbox"
            checked={view.freezeFirstCol}
            onChange={onToggleFreeze}
            className="w-3.5 h-3.5 accent-[#3370FF]"
          />
        </label>
        <button
          type="button"
          onClick={onOpenAddField}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[12.5px] text-[#3370FF] hover:bg-[#EBF2FF] font-medium transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          新增字段
        </button>
      </div>
    </div>
  );
}

export function FilterPopover({
  fields,
  members,
  filters,
  conjunction,
  onChangeFilters,
  onChangeConjunction,
}: {
  fields: FieldSchema[];
  members: TeamMember[];
  filters: FilterRule[];
  conjunction: 'and' | 'or';
  onChangeFilters: (next: FilterRule[]) => void;
  onChangeConjunction: (next: 'and' | 'or') => void;
}) {
  const addRule = () => {
    const first = fields[0];
    if (!first) return;
    onChangeFilters([
      ...filters,
      {
        id: uid('flt'),
        fieldId: first.id,
        operator: first.type === 'select' ? 'equals' : 'contains',
        value: '',
      },
    ]);
  };

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    onChangeFilters(filters.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRule = (id: string) => {
    onChangeFilters(filters.filter((r) => r.id !== id));
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-[calc(100%+6px)] z-50 w-[440px] max-w-[92vw] bg-white border border-[#DEE0E3] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.14)] p-3 animate-fade-in-scale"
    >
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[12.5px] font-semibold text-[#1F2329]">
          设置筛选条件
        </span>
        {filters.length > 1 && (
          <div className="flex items-center gap-1 p-0.5 bg-[#F5F6F7] rounded text-[11.5px]">
            <button
              type="button"
              onClick={() => onChangeConjunction('and')}
              className={`px-2 py-0.5 rounded ${
                conjunction === 'and'
                  ? 'bg-white text-[#1F2329] font-medium shadow-xs'
                  : 'text-[#646A73]'
              }`}
            >
              全部满足
            </button>
            <button
              type="button"
              onClick={() => onChangeConjunction('or')}
              className={`px-2 py-0.5 rounded ${
                conjunction === 'or'
                  ? 'bg-white text-[#1F2329] font-medium shadow-xs'
                  : 'text-[#646A73]'
              }`}
            >
              任一满足
            </button>
          </div>
        )}
      </div>

      <div className="space-y-2 max-h-60 overflow-y-auto">
        {filters.length === 0 ? (
          <p className="py-3 text-center text-[12.5px] text-[#8F959E]">
            暂未添加筛选条件
          </p>
        ) : (
          filters.map((rule) => {
            const field = fields.find((f) => f.id === rule.fieldId);
            const hideValue =
              rule.operator === 'isEmpty' || rule.operator === 'isNotEmpty';
            const allowedOps: FilterOperator[] =
              field?.type === 'number' ||
              field?.type === 'progress' ||
              field?.type === 'rating' ||
              field?.type === 'autoNumber' ||
              field?.type === 'formula' ||
              field?.type === 'lookup'
                ? ['equals', 'notEquals', 'gt', 'lt', 'contains', 'isEmpty', 'isNotEmpty']
                : field?.type === 'select' || field?.type === 'owner'
                  ? ['equals', 'notEquals', 'isEmpty', 'isNotEmpty']
                  : ['contains', 'notContains', 'equals', 'notEquals', 'isEmpty', 'isNotEmpty'];

            return (
              <div key={rule.id} className="flex items-center gap-1.5">
                <select
                  value={rule.fieldId}
                  onChange={(e) => {
                    const nextField = fields.find((f) => f.id === e.target.value);
                    updateRule(rule.id, {
                      fieldId: e.target.value,
                      operator:
                        nextField?.type === 'select' || nextField?.type === 'owner'
                          ? 'equals'
                          : 'contains',
                      value: '',
                    });
                  }}
                  className="w-28 shrink-0 px-2 py-1.5 rounded border border-[#DEE0E3] text-[12.5px] outline-none focus:border-[#3370FF] bg-white"
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>

                <select
                  value={rule.operator}
                  onChange={(e) =>
                    updateRule(rule.id, {
                      operator: e.target.value as FilterOperator,
                    })
                  }
                  className="w-24 shrink-0 px-2 py-1.5 rounded border border-[#DEE0E3] text-[12.5px] outline-none focus:border-[#3370FF] bg-white"
                >
                  {allowedOps.map((op) => (
                    <option key={op} value={op}>
                      {OPERATOR_LABELS[op]}
                    </option>
                  ))}
                </select>

                {!hideValue && field?.type === 'select' ? (
                  <select
                    value={rule.value}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded border border-[#DEE0E3] text-[12.5px] outline-none focus:border-[#3370FF] bg-white"
                  >
                    <option value="">选择选项...</option>
                    {field.options?.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : !hideValue && field?.type === 'owner' ? (
                  <select
                    value={rule.value}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded border border-[#DEE0E3] text-[12.5px] outline-none focus:border-[#3370FF] bg-white"
                  >
                    <option value="">选择人员...</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                ) : !hideValue ? (
                  <input
                    type={
                      field?.type === 'number' || field?.type === 'progress'
                        ? 'number'
                        : 'text'
                    }
                    value={rule.value}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                    placeholder="输入筛选值..."
                    className="flex-1 min-w-0 px-2 py-1.5 rounded border border-[#DEE0E3] text-[12.5px] outline-none focus:border-[#3370FF]"
                  />
                ) : (
                  <div className="flex-1" />
                )}

                <button
                  type="button"
                  onClick={() => removeRule(rule.id)}
                  className="p-1.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="mt-3 pt-2 border-t border-[#EBEDF0] flex items-center justify-between">
        <button
          type="button"
          onClick={addRule}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#3370FF] hover:text-[#245BDB]"
        >
          <Plus className="w-3.5 h-3.5" />
          添加条件
        </button>
        {filters.length > 0 && (
          <button
            type="button"
            onClick={() => onChangeFilters([])}
            className="text-[12px] text-[#646A73] hover:text-[#C02E2E]"
          >
            清空全部
          </button>
        )}
      </div>
    </div>
  );
}

export function SortPopover({
  fields,
  sorts,
  onChangeSorts,
}: {
  fields: FieldSchema[];
  sorts: SortRule[];
  onChangeSorts: (next: SortRule[]) => void;
}) {
  const addSort = () => {
    const unused = fields.find((f) => !sorts.some((s) => s.fieldId === f.id));
    if (!unused) return;
    onChangeSorts([...sorts, { id: uid('srt'), fieldId: unused.id, direction: 'asc' }]);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-[calc(100%+6px)] z-50 w-72 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.14)] p-3 animate-fade-in-scale"
    >
      <div className="text-[12.5px] font-semibold text-[#1F2329] mb-2">
        设置排序规则
      </div>

      <div className="space-y-2">
        {sorts.length === 0 ? (
          <p className="py-2 text-center text-[12.5px] text-[#8F959E]">
            暂未设置排序规则
          </p>
        ) : (
          sorts.map((s) => (
            <div key={s.id} className="flex items-center gap-1.5">
              <select
                value={s.fieldId}
                onChange={(e) =>
                  onChangeSorts(
                    sorts.map((item) =>
                      item.id === s.id ? { ...item, fieldId: e.target.value } : item
                    )
                  )
                }
                className="flex-1 min-w-0 px-2 py-1.5 rounded border border-[#DEE0E3] text-[12.5px] outline-none focus:border-[#3370FF] bg-white"
              >
                {fields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  onChangeSorts(
                    sorts.map((item) =>
                      item.id === s.id
                        ? { ...item, direction: item.direction === 'asc' ? 'desc' : 'asc' }
                        : item
                    )
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#DEE0E3] text-[12px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] shrink-0"
              >
                {s.direction === 'asc' ? (
                  <>
                    <ArrowUp className="w-3 h-3 text-[#3370FF]" />
                    升序
                  </>
                ) : (
                  <>
                    <ArrowDown className="w-3 h-3 text-[#3370FF]" />
                    降序
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onChangeSorts(sorts.filter((item) => item.id !== s.id))}
                className="p-1.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="mt-3 pt-2 border-t border-[#EBEDF0] flex items-center justify-between">
        <button
          type="button"
          onClick={addSort}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#3370FF] hover:text-[#245BDB]"
        >
          <Plus className="w-3.5 h-3.5" />
          添加排序
        </button>
        {sorts.length > 0 && (
          <button
            type="button"
            onClick={() => onChangeSorts([])}
            className="text-[12px] text-[#646A73] hover:text-[#C02E2E]"
          >
            清空全部
          </button>
        )}
      </div>
    </div>
  );
}

export function GroupPopover({
  fields,
  groupByFieldId,
  onSelectGroup,
}: {
  fields: FieldSchema[];
  groupByFieldId: string | null;
  onSelectGroup: (fieldId: string | null) => void;
}) {
  const candidates = fields.filter(
    (f) => f.type === 'select' || f.type === 'owner' || f.type === 'checkbox'
  );

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-[calc(100%+6px)] z-50 w-52 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.14)] py-1.5 animate-fade-in-scale"
    >
      <div className="px-3 py-1 text-[11.5px] font-medium text-[#8F959E]">
        选择分组字段
      </div>
      <button
        type="button"
        onClick={() => onSelectGroup(null)}
        className={`w-full px-3 py-1.5 text-left text-[12.5px] hover:bg-[#F5F6F7] ${
          !groupByFieldId ? 'text-[#3370FF] font-medium bg-[#EBF2FF]/60' : 'text-[#1F2329]'
        }`}
      >
        不分组
      </button>
      {candidates.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onSelectGroup(f.id)}
          className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-[#F5F6F7] ${
            groupByFieldId === f.id
              ? 'text-[#3370FF] font-medium bg-[#EBF2FF]/60'
              : 'text-[#1F2329]'
          }`}
        >
          <FieldTypeIcon type={f.type} />
          <span className="truncate">{f.name}</span>
        </button>
      ))}
    </div>
  );
}

export function RowHeightPopover({
  value,
  onChange,
}: {
  value: RowHeightMode;
  onChange: (next: RowHeightMode) => void;
}) {
  const options: Array<{ k: RowHeightMode; label: string; desc: string }> = [
    { k: 'compact', label: '低（紧凑）', desc: '36px' },
    { k: 'medium', label: '中（默认）', desc: '44px' },
    { k: 'tall', label: '高（宽松）', desc: '68px' },
  ];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-[calc(100%+6px)] z-50 w-44 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.14)] py-1.5 animate-fade-in-scale"
    >
      {options.map((opt) => (
        <button
          key={opt.k}
          type="button"
          onClick={() => onChange(opt.k)}
          className={`w-full flex items-center justify-between px-3 py-1.5 text-[12.5px] hover:bg-[#F5F6F7] ${
            value === opt.k
              ? 'text-[#3370FF] font-medium bg-[#EBF2FF]/60'
              : 'text-[#1F2329]'
          }`}
        >
          <span>{opt.label}</span>
          <span className="text-[11px] font-mono text-[#8F959E]">{opt.desc}</span>
        </button>
      ))}
    </div>
  );
}

const COLOR_LABELS: Record<OptionColorKey, string> = {
  blue: '浅蓝',
  emerald: '浅绿',
  amber: '浅黄',
  rose: '浅红',
  indigo: '靛青',
  violet: '浅紫',
  cyan: '浅青',
  slate: '浅灰',
};

export function ConditionalFormatPopover({
  fields,
  rules,
  onChangeRules,
}: {
  fields: FieldSchema[];
  rules: ConditionalFormatRule[];
  onChangeRules: (next: ConditionalFormatRule[]) => void;
}) {
  const addRule = () => {
    const first = fields[0];
    if (!first) return;
    onChangeRules([
      ...rules,
      {
        id: uid('cf'),
        fieldId: first.id,
        operator: first.type === 'select' ? 'equals' : 'contains',
        value: '',
        bgColor: 'amber',
        scope: 'row',
      },
    ]);
  };

  const updateRule = (id: string, patch: Partial<ConditionalFormatRule>) => {
    onChangeRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRule = (id: string) => {
    onChangeRules(rules.filter((r) => r.id !== id));
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-[calc(100%+6px)] z-50 w-[500px] max-w-[94vw] bg-white border border-[#DEE0E3] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.14)] p-3 animate-fade-in-scale"
    >
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[12.5px] font-semibold text-[#1F2329]">
          条件格式高亮规则
        </span>
        <span className="text-[11.5px] text-[#8F959E]">
          按顺序匹配，高亮满足条件的行或单元格
        </span>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto">
        {rules.length === 0 ? (
          <p className="py-3 text-center text-[12.5px] text-[#8F959E]">
            暂无高亮规则，可点击下方按钮添加
          </p>
        ) : (
          rules.map((rule) => {
            const field = fields.find((f) => f.id === rule.fieldId);
            const hideValue =
              rule.operator === 'isEmpty' || rule.operator === 'isNotEmpty';
            const allowedOps: FilterOperator[] = [
              'contains',
              'notContains',
              'equals',
              'notEquals',
              'gt',
              'lt',
              'isEmpty',
              'isNotEmpty',
            ];

            return (
              <div
                key={rule.id}
                className="flex flex-wrap items-center gap-1.5 p-2 rounded-md bg-[#F7F8FA] border border-[#EBEDF0]"
              >
                <select
                  value={rule.fieldId}
                  onChange={(e) =>
                    updateRule(rule.id, { fieldId: e.target.value, value: '' })
                  }
                  className="w-24 px-1.5 py-1 rounded border border-[#DEE0E3] text-[12px] bg-white outline-none focus:border-[#3370FF]"
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>

                <select
                  value={rule.operator}
                  onChange={(e) =>
                    updateRule(rule.id, {
                      operator: e.target.value as FilterOperator,
                    })
                  }
                  className="w-20 px-1.5 py-1 rounded border border-[#DEE0E3] text-[12px] bg-white outline-none focus:border-[#3370FF]"
                >
                  {allowedOps.map((op) => (
                    <option key={op} value={op}>
                      {OPERATOR_LABELS[op]}
                    </option>
                  ))}
                </select>

                {!hideValue && field?.type === 'select' ? (
                  <select
                    value={rule.value}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                    className="w-24 px-1.5 py-1 rounded border border-[#DEE0E3] text-[12px] bg-white outline-none focus:border-[#3370FF]"
                  >
                    <option value="">选项…</option>
                    {field.options?.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : !hideValue ? (
                  <input
                    type="text"
                    value={rule.value}
                    onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                    placeholder="匹配值…"
                    className="w-24 px-2 py-1 rounded border border-[#DEE0E3] text-[12px] bg-white outline-none focus:border-[#3370FF]"
                  />
                ) : null}

                <select
                  value={rule.scope}
                  onChange={(e) =>
                    updateRule(rule.id, {
                      scope: e.target.value as 'row' | 'cell',
                    })
                  }
                  className="w-16 px-1.5 py-1 rounded border border-[#DEE0E3] text-[12px] bg-white outline-none focus:border-[#3370FF]"
                >
                  <option value="row">整行</option>
                  <option value="cell">单元格</option>
                </select>

                <div className="flex items-center gap-1 ml-auto">
                  {OPTION_COLOR_KEYS.map((ck) => {
                    const selected = rule.bgColor === ck;
                    return (
                      <button
                        key={ck}
                        type="button"
                        title={COLOR_LABELS[ck]}
                        onClick={() => updateRule(rule.id, { bgColor: ck })}
                        className={`w-4 h-4 rounded-sm border ${OPTION_COLOR_MAP[ck].bg} ${
                          selected
                            ? 'ring-2 ring-[#3370FF] border-[#3370FF]'
                            : 'border-[#D0D3D6]'
                        }`}
                      />
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => removeRule(rule.id)}
                    className="ml-1 p-1 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="mt-3 pt-2 border-t border-[#EBEDF0] flex items-center justify-between">
        <button
          type="button"
          onClick={addRule}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#3370FF] hover:text-[#245BDB]"
        >
          <Plus className="w-3.5 h-3.5" />
          添加高亮规则
        </button>
        {rules.length > 0 && (
          <button
            type="button"
            onClick={() => onChangeRules([])}
            className="text-[12px] text-[#646A73] hover:text-[#C02E2E]"
          >
            清空全部
          </button>
        )}
      </div>
    </div>
  );
}

