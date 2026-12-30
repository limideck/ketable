import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  CellValue,
  FieldSchema,
  FormConditionRule,
  TableView,
  TeamMember,
} from '../types';
import { FieldTypeIcon } from './FieldIcon';
import { MemberAvatar, SelectTag } from './CellRenderer';
import { isDateRange, isEmptyCell, uid } from '../utils/tableEngine';

interface FormViewProps {
  fields: FieldSchema[];
  view: TableView;
  members: TeamMember[];
  standalone?: boolean;
  onSubmitRecord: (values: Record<string, CellValue>) => void;
  onUpdateFormMeta: (patch: Partial<TableView>) => void;
  onJumpToGrid: () => void;
}

const EXCLUDED_FORM_TYPES = new Set<FieldSchema['type']>([
  'attachment',
  'formula',
  'lookup',
  'ai',
  'relation',
  'autoNumber',
  'createdAt',
  'updatedAt',
]);

function matchesFormCondition(
  rule: FormConditionRule,
  values: Record<string, CellValue>
): boolean {
  const raw = values[rule.whenFieldId];
  if (rule.operator === 'isNotEmpty') {
    return !isEmptyCell(raw);
  }
  const str = raw === null || raw === undefined ? '' : String(raw);
  if (rule.operator === 'equals') return str === rule.value;
  if (rule.operator === 'notEquals') return str !== rule.value;
  return true;
}

export function FormView({
  fields,
  view,
  members,
  standalone = false,
  onSubmitRecord,
  onUpdateFormMeta,
  onJumpToGrid,
}: FormViewProps) {
  const [values, setValues] = useState<Record<string, CellValue>>({});
  const [submitted, setSubmitted] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const hiddenIds = new Set(view.formHiddenFieldIds ?? []);
  const requiredIds = new Set(view.formRequiredFieldIds ?? []);
  const conditions = view.formConditions ?? [];
  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];

  const formFields = useMemo(
    () => fields.filter((f) => !EXCLUDED_FORM_TYPES.has(f.type)),
    [fields]
  );

  const isFieldRequired = (field: FieldSchema) =>
    Boolean(field.isPrimary) || requiredIds.has(field.id);

  const isFieldVisibleByCondition = (fieldId: string) => {
    const fieldRules = conditions.filter((c) => c.targetFieldId === fieldId);
    if (fieldRules.length === 0) return true;
    return fieldRules.every((r) => matchesFormCondition(r, values));
  };

  const toggleFieldVisible = (fieldId: string) => {
    if (fieldId === primaryField?.id) return;
    const next = new Set(hiddenIds);
    if (next.has(fieldId)) next.delete(fieldId);
    else next.add(fieldId);
    onUpdateFormMeta({ formHiddenFieldIds: Array.from(next) });
  };

  const toggleFieldRequired = (fieldId: string) => {
    if (fieldId === primaryField?.id) return;
    const next = new Set(requiredIds);
    if (next.has(fieldId)) next.delete(fieldId);
    else next.add(fieldId);
    onUpdateFormMeta({ formRequiredFieldIds: Array.from(next) });
  };

  const addCondition = () => {
    const triggerField = formFields.find((f) => f.type === 'select' || f.type === 'checkbox') ?? formFields[0];
    const targetField = formFields.find((f) => !f.isPrimary && f.id !== triggerField?.id);
    if (!triggerField || !targetField) return;
    const next: FormConditionRule[] = [
      ...conditions,
      {
        id: uid('fc'),
        targetFieldId: targetField.id,
        whenFieldId: triggerField.id,
        operator: triggerField.type === 'select' ? 'equals' : 'isNotEmpty',
        value: triggerField.options?.[0]?.id ?? '',
      },
    ];
    onUpdateFormMeta({ formConditions: next });
  };

  const updateCondition = (id: string, patch: Partial<FormConditionRule>) => {
    onUpdateFormMeta({
      formConditions: conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const removeCondition = (id: string) => {
    onUpdateFormMeta({
      formConditions: conditions.filter((c) => c.id !== id),
    });
  };

  const standaloneUrl = useMemo(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('form', view.id);
    return url.toString();
  }, [view.id]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(standaloneUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    const visibleNow = formFields.filter(
      (f) => !hiddenIds.has(f.id) && isFieldVisibleByCondition(f.id)
    );
    const missing = visibleNow.filter(
      (f) => isFieldRequired(f) && isEmptyCell(values[f.id])
    );
    if (missing.length > 0) {
      setValidationError(`请填写必填项：${missing.map((m) => m.name).join('、')}`);
      return;
    }

    onSubmitRecord(values);
    setSubmitted(true);
    setValues({});
  };

  return (
    <div className={`flex-1 flex min-h-0 bg-[#F5F6F7] overflow-hidden ${standalone ? 'h-screen w-screen' : ''}`}>
      {/* Main Form Canvas */}
      <div className="flex-1 overflow-y-auto py-8 px-4 sm:px-8">
        {!standalone && (
          <div className="max-w-[640px] mx-auto mb-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] transition-colors"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1FA862]" />
                  已复制独立链接
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#646A73]" />
                  复制独立表单链接
                </>
              )}
            </button>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#245BDB] hover:bg-[#EBF2FF] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              新窗口预览
            </a>
          </div>
        )}

        <div className="max-w-[640px] mx-auto bg-white rounded-xl border border-[#E4E6E9] shadow-[0_2px_12px_rgba(31,35,41,0.05)] overflow-hidden">
          <div className="h-2 bg-[#3370FF]" />

          {submitted ? (
            <div className="px-8 py-14 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-[#1FA862] mx-auto" />
              <h3 className="text-[18px] font-semibold text-[#1F2329]">提交成功</h3>
              <p className="text-[13.5px] text-[#646A73]">
                记录已实时写入当前数据表，感谢填写。
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="px-4 py-2 rounded-md border border-[#DEE0E3] bg-white text-[13px] font-medium text-[#1F2329] hover:bg-[#F5F6F7]"
                >
                  继续填写
                </button>
                {!standalone && (
                  <button
                    type="button"
                    onClick={onJumpToGrid}
                    className="px-4 py-2 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB]"
                  >
                    查看表格记录
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-8 space-y-6">
              <div className="space-y-2 pb-4 border-b border-[#EBEDF0]">
                {standalone ? (
                  <>
                    <h1 className="text-[22px] font-semibold text-[#1F2329]">
                      {view.formTitle ?? '信息收集表'}
                    </h1>
                    <p className="text-[13.5px] text-[#646A73]">
                      {view.formDescription ?? '填写后将自动同步到数据表中'}
                    </p>
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      value={view.formTitle ?? '信息收集表'}
                      onChange={(e) => onUpdateFormMeta({ formTitle: e.target.value })}
                      className="w-full text-[22px] font-semibold text-[#1F2329] outline-none bg-transparent hover:bg-[#F7F8FA] focus:bg-[#F7F8FA] rounded px-1 -mx-1"
                    />
                    <input
                      type="text"
                      value={view.formDescription ?? '填写后将自动同步到数据表中'}
                      onChange={(e) =>
                        onUpdateFormMeta({ formDescription: e.target.value })
                      }
                      className="w-full text-[13.5px] text-[#646A73] outline-none bg-transparent hover:bg-[#F7F8FA] focus:bg-[#F7F8FA] rounded px-1 -mx-1"
                    />
                  </>
                )}
              </div>

              <div className="space-y-5">
                {formFields
                  .filter(
                    (f) => !hiddenIds.has(f.id) && isFieldVisibleByCondition(f.id)
                  )
                  .map((field) => {
                    const val = values[field.id];
                    const req = isFieldRequired(field);
                    return (
                      <div key={field.id} className="space-y-1.5">
                        <label className="flex items-center gap-1.5 text-[13px] font-medium text-[#1F2329]">
                          <span>{field.name}</span>
                          {req && <span className="text-[#E5484D]">*</span>}
                        </label>

                        {field.type === 'text' ||
                        field.type === 'url' ||
                        field.type === 'email' ||
                        field.type === 'phone' ? (
                          <input
                            type={
                              field.type === 'url'
                                ? 'url'
                                : field.type === 'email'
                                  ? 'email'
                                  : field.type === 'phone'
                                    ? 'tel'
                                    : 'text'
                            }
                            value={typeof val === 'string' ? val : ''}
                            onChange={(e) =>
                              setValues({ ...values, [field.id]: e.target.value })
                            }
                            placeholder={`请输入${field.name}`}
                            className="w-full px-3 py-2 text-[13.5px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none"
                          />
                        ) : field.type === 'longText' ? (
                          <textarea
                            rows={4}
                            value={typeof val === 'string' ? val : ''}
                            onChange={(e) =>
                              setValues({ ...values, [field.id]: e.target.value })
                            }
                            placeholder={`请输入${field.name}（支持多行）`}
                            className="w-full px-3 py-2 text-[13.5px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none resize-y"
                          />
                        ) : field.type === 'rating' ? (
                          <div className="flex items-center gap-1.5 py-1">
                            {[1, 2, 3, 4, 5].map((n) => {
                              const score = Number(val) || 0;
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() =>
                                    setValues({ ...values, [field.id]: n === score ? 0 : n })
                                  }
                                  className="hover:scale-110 transition-transform"
                                >
                                  <Star
                                    className={`w-5 h-5 ${
                                      n <= score ? 'fill-[#F5B041] text-[#F5B041]' : 'text-[#D0D3D6]'
                                    }`}
                                  />
                                </button>
                              );
                            })}
                          </div>
                        ) : field.type === 'number' ? (
                          <input
                            type="number"
                            value={val !== undefined && val !== null ? String(val) : ''}
                            onChange={(e) =>
                              setValues({
                                ...values,
                                [field.id]: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            placeholder={`请输入${field.name}`}
                            className="w-full px-3 py-2 text-[13.5px] font-mono tabular-nums rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none"
                          />
                        ) : field.type === 'progress' ? (
                          <div className="flex items-center gap-3">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={Number(val) || 0}
                              onChange={(e) =>
                                setValues({ ...values, [field.id]: Number(e.target.value) })
                              }
                              className="flex-1 accent-[#3370FF]"
                            />
                            <span className="w-10 text-right font-mono text-[13px] tabular-nums text-[#1F2329]">
                              {Number(val) || 0}%
                            </span>
                          </div>
                        ) : field.type === 'date' ? (
                          <input
                            type="date"
                            value={typeof val === 'string' ? val : ''}
                            onChange={(e) =>
                              setValues({ ...values, [field.id]: e.target.value })
                            }
                            className="w-full px-3 py-2 text-[13.5px] font-mono rounded-md border border-[#DEE0E3] focus:border-[#3370FF] outline-none"
                          />
                        ) : field.type === 'dateRange' ? (
                          <div className="grid grid-cols-2 gap-3">
                            <input
                              type="date"
                              value={isDateRange(val) ? val.start : ''}
                              onChange={(e) => {
                                const prev = isDateRange(val) ? val : { start: '', end: '' };
                                setValues({
                                  ...values,
                                  [field.id]: {
                                    start: e.target.value,
                                    end: prev.end || e.target.value,
                                  },
                                });
                              }}
                              className="w-full px-3 py-2 text-[13px] font-mono rounded-md border border-[#DEE0E3] focus:border-[#3370FF] outline-none"
                            />
                            <input
                              type="date"
                              value={isDateRange(val) ? val.end : ''}
                              onChange={(e) => {
                                const prev = isDateRange(val) ? val : { start: '', end: '' };
                                setValues({
                                  ...values,
                                  [field.id]: {
                                    start: prev.start || e.target.value,
                                    end: e.target.value,
                                  },
                                });
                              }}
                              className="w-full px-3 py-2 text-[13px] font-mono rounded-md border border-[#DEE0E3] focus:border-[#3370FF] outline-none"
                            />
                          </div>
                        ) : field.type === 'select' ? (
                          <div className="flex flex-wrap gap-2">
                            {field.options?.map((opt) => {
                              const active = val === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    setValues({
                                      ...values,
                                      [field.id]: active ? null : opt.id,
                                    })
                                  }
                                  className={`rounded-md p-0.5 border transition-colors ${
                                    active
                                      ? 'border-[#3370FF] ring-2 ring-[#3370FF]/20'
                                      : 'border-transparent hover:border-[#DEE0E3]'
                                  }`}
                                >
                                  <SelectTag option={opt} />
                                </button>
                              );
                            })}
                          </div>
                        ) : field.type === 'multiSelect' ? (
                          <div className="flex flex-wrap gap-2">
                            {field.options?.map((opt) => {
                              const arr = Array.isArray(val) ? (val as string[]) : [];
                              const active = arr.includes(opt.id);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    setValues({
                                      ...values,
                                      [field.id]: active
                                        ? arr.filter((x) => x !== opt.id)
                                        : [...arr, opt.id],
                                    })
                                  }
                                  className={`rounded-md p-0.5 border transition-colors ${
                                    active
                                      ? 'border-[#3370FF] ring-2 ring-[#3370FF]/20'
                                      : 'border-transparent hover:border-[#DEE0E3]'
                                  }`}
                                >
                                  <SelectTag option={opt} />
                                </button>
                              );
                            })}
                          </div>
                        ) : field.type === 'owner' ? (
                          <div className="flex flex-wrap gap-2">
                            {members.map((m) => {
                              const active = val === m.id;
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() =>
                                    setValues({
                                      ...values,
                                      [field.id]: active ? null : m.id,
                                    })
                                  }
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[12.5px] transition-colors ${
                                    active
                                      ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB]'
                                      : 'border-[#DEE0E3] hover:bg-[#F7F8FA] text-[#1F2329]'
                                  }`}
                                >
                                  <MemberAvatar member={m} size="xs" />
                                  {m.name}
                                </button>
                              );
                            })}
                          </div>
                        ) : field.type === 'checkbox' ? (
                          <label className="inline-flex items-center gap-2 cursor-pointer text-[13px] text-[#646A73]">
                            <input
                              type="checkbox"
                              checked={Boolean(val)}
                              onChange={(e) =>
                                setValues({ ...values, [field.id]: e.target.checked })
                              }
                              className="w-4 h-4 accent-[#3370FF]"
                            />
                            是
                          </label>
                        ) : null}
                      </div>
                    );
                  })}
              </div>

              {validationError && (
                <p className="text-[12.5px] text-[#C02E2E] bg-[#FEECEC] px-3 py-2 rounded-md">
                  {validationError}
                </p>
              )}

              <div className="pt-3 flex justify-end">
                <button
                  type="submit"
                  className="px-6 py-2 rounded-md bg-[#3370FF] text-white text-[13.5px] font-medium hover:bg-[#245BDB] transition-colors"
                >
                  提交表单
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Right Sidebar: Toggle Form Fields, Required, Conditions */}
      {!standalone && (
        <aside className="hidden lg:flex w-72 shrink-0 bg-white border-l border-[#DEE0E3] flex-col">
          <div className="px-4 py-3 border-b border-[#EBEDF0] text-[13px] font-semibold text-[#1F2329]">
            表单字段与逻辑配置
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <div className="space-y-1">
              {formFields.map((f) => {
                const hidden = hiddenIds.has(f.id);
                const locked = Boolean(f.isPrimary);
                const req = isFieldRequired(f);
                return (
                  <div
                    key={f.id}
                    className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-md text-[12.5px] transition-colors ${
                      locked ? 'bg-[#F7F8FA]' : 'hover:bg-[#F5F6F7]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                      <FieldTypeIcon type={f.type} />
                      <span
                        className={`truncate ${
                          hidden ? 'text-[#8F959E]' : 'text-[#1F2329]'
                        }`}
                      >
                        {f.name}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => toggleFieldRequired(f.id)}
                      className={`px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0 ${
                        req
                          ? 'bg-[#FEECEC] text-[#C02E2E]'
                          : 'text-[#8F959E] hover:bg-[#EBEDF0]'
                      } ${locked ? 'cursor-default' : ''}`}
                    >
                      {req ? '必填' : '选填'}
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => toggleFieldVisible(f.id)}
                      className="p-1 rounded hover:bg-[#EBEDF0] shrink-0 disabled:opacity-35"
                      title={hidden ? '显示字段' : '隐藏字段'}
                    >
                      {hidden ? (
                        <EyeOff className="w-3.5 h-3.5 text-[#C9CDD4]" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 text-[#3370FF]" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Conditional Visibility Rules */}
            <div className="pt-3 border-t border-[#EBEDF0] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#1F2329]">
                  条件显示规则
                </span>
                <button
                  type="button"
                  onClick={addCondition}
                  className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[#3370FF] hover:underline"
                >
                  <Plus className="w-3 h-3" />
                  新增
                </button>
              </div>
              {conditions.length === 0 ? (
                <p className="text-[11.5px] text-[#8F959E] leading-relaxed">
                  可设置“当某字段等于某值时才显示目标字段”。
                </p>
              ) : (
                <div className="space-y-2">
                  {conditions.map((cond) => {
                    const whenField = formFields.find((f) => f.id === cond.whenFieldId);
                    return (
                      <div
                        key={cond.id}
                        className="p-2 rounded-md bg-[#F7F8FA] border border-[#EBEDF0] space-y-1.5 text-[11.5px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[#646A73]">当</span>
                          <select
                            value={cond.whenFieldId}
                            onChange={(e) => {
                              const nf = formFields.find((f) => f.id === e.target.value);
                              updateCondition(cond.id, {
                                whenFieldId: e.target.value,
                                value: nf?.options?.[0]?.id ?? '',
                              });
                            }}
                            className="flex-1 min-w-0 px-1 py-0.5 rounded border border-[#DEE0E3] bg-white"
                          >
                            {formFields.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => removeCondition(cond.id)}
                            className="p-0.5 text-[#8F959E] hover:text-[#C02E2E]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <select
                            value={cond.operator}
                            onChange={(e) =>
                              updateCondition(cond.id, {
                                operator: e.target.value as FormConditionRule['operator'],
                              })
                            }
                            className="w-20 px-1 py-0.5 rounded border border-[#DEE0E3] bg-white"
                          >
                            <option value="equals">等于</option>
                            <option value="notEquals">不等于</option>
                            <option value="isNotEmpty">已填写</option>
                          </select>
                          {cond.operator !== 'isNotEmpty' && whenField?.type === 'select' ? (
                            <select
                              value={cond.value}
                              onChange={(e) =>
                                updateCondition(cond.id, { value: e.target.value })
                              }
                              className="flex-1 min-w-0 px-1 py-0.5 rounded border border-[#DEE0E3] bg-white"
                            >
                              {whenField.options?.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          ) : cond.operator !== 'isNotEmpty' ? (
                            <input
                              type="text"
                              value={cond.value}
                              onChange={(e) =>
                                updateCondition(cond.id, { value: e.target.value })
                              }
                              placeholder="值"
                              className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-[#DEE0E3] bg-white"
                            />
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[#646A73]">显示</span>
                          <select
                            value={cond.targetFieldId}
                            onChange={(e) =>
                              updateCondition(cond.id, { targetFieldId: e.target.value })
                            }
                            className="flex-1 min-w-0 px-1 py-0.5 rounded border border-[#DEE0E3] bg-white"
                          >
                            {formFields
                              .filter((f) => !f.isPrimary)
                              .map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
