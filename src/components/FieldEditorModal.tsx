import React, { useMemo, useState } from 'react';
import { GripVertical, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type {
  AITaskMode,
  DataTable,
  FieldSchema,
  FieldType,
  FieldValidation,
  LookupMode,
  NumberFormat,
  OptionColorKey,
  SelectOption,
  TableRecord,
  TeamMember,
} from '../types';
import {
  AI_MODE_LABELS,
  FIELD_TYPE_META,
  LOOKUP_MODE_LABELS,
  OPTION_COLOR_KEYS,
  OPTION_COLOR_MAP,
} from '../types';
import { FieldTypeIcon } from './FieldIcon';
import { getDisplayText, isDateRange, uid } from '../utils/tableEngine';
import { evaluateFormula, FORMULA_SNIPPETS } from '../utils/formulaEngine';
import { generateAIFormulaApi } from '../services/api';

interface FieldEditorModalProps {
  mode: 'create' | 'edit';
  initialField?: FieldSchema;
  activeTable: DataTable;
  allTables: DataTable[];
  members: TeamMember[];
  sampleRecord?: TableRecord;
  onSave: (field: FieldSchema) => void;
  onClose: () => void;
}

const ALL_FIELD_TYPES: FieldType[] = [
  'text',
  'longText',
  'select',
  'multiSelect',
  'owner',
  'date',
  'dateRange',
  'number',
  'rating',
  'progress',
  'checkbox',
  'url',
  'email',
  'phone',
  'attachment',
  'relation',
  'lookup',
  'formula',
  'autoNumber',
  'createdAt',
  'updatedAt',
  'ai',
];

export function FieldEditorModal({
  mode,
  initialField,
  activeTable,
  allTables,
  members,
  sampleRecord,
  onSave,
  onClose,
}: FieldEditorModalProps) {
  const [name, setName] = useState(initialField?.name ?? '');
  const [type, setType] = useState<FieldType>(initialField?.type ?? 'text');
  const [numberFormat, setNumberFormat] = useState<NumberFormat>(
    initialField?.numberFormat ?? 'plain'
  );
  const [options, setOptions] = useState<SelectOption[]>(
    initialField?.options ?? [
      { id: uid('opt'), label: '选项 1', color: 'blue' },
      { id: uid('opt'), label: '选项 2', color: 'emerald' },
    ]
  );

  // Relation state
  const otherTables = allTables.filter((t) => t.id !== activeTable.id);
  const [relationTableId, setRelationTableId] = useState<string>(
    initialField?.relationTableId ?? otherTables[0]?.id ?? activeTable.id
  );
  const [relationBidirectional, setRelationBidirectional] = useState<boolean>(
    Boolean(initialField?.relationBidirectional)
  );

  // Lookup state
  const relationFields = activeTable.fields.filter((f) => f.type === 'relation');
  const [lookupRelationFieldId, setLookupRelationFieldId] = useState<string>(
    initialField?.lookupRelationFieldId ?? relationFields[0]?.id ?? ''
  );
  const selectedRelField = relationFields.find((f) => f.id === lookupRelationFieldId);
  const lookupTargetTable = allTables.find(
    (t) => t.id === selectedRelField?.relationTableId
  );
  const [lookupTargetFieldId, setLookupTargetFieldId] = useState<string>(
    initialField?.lookupTargetFieldId ?? lookupTargetTable?.fields[0]?.id ?? ''
  );
  const [lookupMode, setLookupMode] = useState<LookupMode>(
    initialField?.lookupMode ?? 'concat'
  );

  // Formula state
  const [formula, setFormula] = useState<string>(initialField?.formula ?? '');
  const [aiFormulaAsk, setAiFormulaAsk] = useState('');
  const [aiFormulaLoading, setAiFormulaLoading] = useState(false);

  // AI field state
  const [aiMode, setAiMode] = useState<AITaskMode>(initialField?.aiConfig?.mode ?? 'summary');
  const [aiSources, setAiSources] = useState<string[]>(
    initialField?.aiConfig?.sourceFieldIds ??
      activeTable.fields
        .filter((f) => f.id !== initialField?.id && (f.isPrimary || f.type === 'longText' || f.type === 'text'))
        .slice(0, 2)
        .map((f) => f.id)
  );
  const [aiPrompt, setAiPrompt] = useState<string>(
    initialField?.aiConfig?.prompt ?? AI_MODE_LABELS.summary.defaultPrompt
  );

  const [autoNumberPrefix, setAutoNumberPrefix] = useState(
    initialField?.autoNumberPrefix ?? ''
  );
  const [autoNumberPad, setAutoNumberPad] = useState<string>(
    initialField?.autoNumberPad ? String(initialField.autoNumberPad) : ''
  );
  const [valRequired, setValRequired] = useState(Boolean(initialField?.validation?.required));
  const [valUnique, setValUnique] = useState(Boolean(initialField?.validation?.unique));
  const [valMin, setValMin] = useState(
    initialField?.validation?.min !== undefined ? String(initialField.validation.min) : ''
  );
  const [valMax, setValMax] = useState(
    initialField?.validation?.max !== undefined ? String(initialField.validation.max) : ''
  );
  const [dragOptId, setDragOptId] = useState<string | null>(null);
  const [dragOverOptId, setDragOverOptId] = useState<string | null>(null);

  const [error, setError] = useState('');

  const needsOptions = type === 'select' || type === 'multiSelect';

  const formulaPreview = useMemo(() => {
    if (type !== 'formula' || !formula.trim()) return null;
    const byName = new Map(activeTable.fields.map((f) => [f.name, f]));
    return evaluateFormula(formula, (refName) => {
      const f = byName.get(refName);
      if (!f || !sampleRecord) return '';
      const raw = sampleRecord.values[f.id];
      if (f.type === 'number' || f.type === 'progress' || f.type === 'rating') {
        return Number(raw) || 0;
      }
      if (f.type === 'dateRange' && isDateRange(raw)) return raw.start || '';
      if (f.type === 'select' || f.type === 'multiSelect' || f.type === 'owner') {
        return getDisplayText(raw, f, members, allTables);
      }
      return raw ?? '';
    });
  }, [type, formula, activeTable.fields, sampleRecord, members, allTables]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入字段名称');
      return;
    }
    if (type === 'lookup' && !lookupRelationFieldId) {
      setError('请先在当前表中创建一个「关联记录」字段');
      return;
    }
    if (type === 'formula' && formulaPreview?.error) {
      setError(`公式存在语法错误：${formulaPreview.error}`);
      return;
    }

    const defaultWidth =
      type === 'longText' || type === 'ai'
        ? 220
        : type === 'dateRange'
          ? 196
          : type === 'multiSelect' || type === 'relation' || type === 'lookup'
            ? 172
            : type === 'progress' || type === 'formula'
              ? 148
              : type === 'rating'
                ? 118
                : type === 'checkbox'
                  ? 92
                  : 132;

    const field: FieldSchema = {
      id: initialField?.id ?? uid('f'),
      name: trimmed,
      type,
      width: initialField?.width ?? defaultWidth,
      isPrimary: initialField?.isPrimary,
      ...(needsOptions
        ? {
            options: options
              .map((o) => ({ ...o, label: o.label.trim() }))
              .filter((o) => o.label.length > 0),
          }
        : {}),
      ...(type === 'number' || type === 'formula' || type === 'lookup'
        ? { numberFormat }
        : {}),
      ...(type === 'relation'
        ? {
            relationTableId,
            relationBidirectional,
            reverseFieldId: initialField?.reverseFieldId,
          }
        : {}),
      ...(type === 'lookup'
        ? { lookupRelationFieldId, lookupTargetFieldId, lookupMode }
        : {}),
      ...(type === 'formula' ? { formula: formula.trim() } : {}),
      ...(type === 'autoNumber'
        ? {
            autoNumberPrefix: autoNumberPrefix.trim() || undefined,
            autoNumberPad: autoNumberPad.trim()
              ? Math.max(0, Math.min(10, Math.round(Number(autoNumberPad) || 0)))
              : undefined,
          }
        : {}),
      ...(() => {
        const validation: FieldValidation = {};
        if (valRequired) validation.required = true;
        if (valUnique) validation.unique = true;
        if (type === 'number' || type === 'progress' || type === 'rating') {
          if (valMin.trim() !== '' && Number.isFinite(Number(valMin))) {
            validation.min = Number(valMin);
          }
          if (valMax.trim() !== '' && Number.isFinite(Number(valMax))) {
            validation.max = Number(valMax);
          }
        }
        return Object.keys(validation).length > 0 ? { validation } : {};
      })(),
      ...(type === 'ai'
        ? {
            aiConfig: {
              mode: aiMode,
              sourceFieldIds: aiSources,
              prompt: aiPrompt.trim() || AI_MODE_LABELS[aiMode].defaultPrompt,
            },
          }
        : {}),
    };
    onSave(field);
    onClose();
  };

  const addOption = () => {
    const color: OptionColorKey =
      OPTION_COLOR_KEYS[options.length % OPTION_COLOR_KEYS.length];
    setOptions([...options, { id: uid('opt'), label: `新选项 ${options.length + 1}`, color }]);
  };

  const cycleColor = (id: string) => {
    setOptions(
      options.map((o) => {
        if (o.id !== id) return o;
        const idx = OPTION_COLOR_KEYS.indexOf(o.color);
        const nextColor = OPTION_COLOR_KEYS[(idx + 1) % OPTION_COLOR_KEYS.length];
        return { ...o, color: nextColor };
      })
    );
  };

  const toggleAiSource = (fid: string) => {
    setAiSources((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
          <h3 className="text-[15px] font-semibold text-[#1F2329]">
            {mode === 'create' ? '添加字段' : '编辑字段'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
          <div>
            <label className="block text-[12.5px] font-medium text-[#1F2329] mb-1.5">
              字段名称
            </label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="例如：所属部门、优先级评分、AI 摘要"
              className="w-full px-3 py-2 text-[13.5px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none"
            />
            {error && <p className="mt-1 text-[12px] text-[#C02E2E]">{error}</p>}
          </div>

          <div>
            <label className="block text-[12.5px] font-medium text-[#1F2329] mb-1.5">
              字段类型
            </label>
            <div className="grid grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
              {ALL_FIELD_TYPES.map((ft) => {
                const active = type === ft;
                const disabled = Boolean(initialField?.isPrimary && ft !== 'text');
                return (
                  <button
                    key={ft}
                    type="button"
                    disabled={disabled}
                    onClick={() => setType(ft)}
                    title={FIELD_TYPE_META[ft].desc}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-md border text-left transition-colors ${
                      active
                        ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB]'
                        : disabled
                          ? 'border-[#EBEDF0] text-[#BBBFC4] cursor-not-allowed'
                          : 'border-[#DEE0E3] hover:bg-[#F5F6F7] text-[#1F2329]'
                    }`}
                  >
                    <FieldTypeIcon
                      type={ft}
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-[#3370FF]' : 'text-[#8F959E]'
                      }`}
                    />
                    <span className="text-[12px] font-medium truncate">
                      {FIELD_TYPE_META[ft].label}
                    </span>
                  </button>
                );
              })}
            </div>
            {mode === 'edit' && initialField && !initialField.isPrimary && type !== initialField.type && (
              <div className="mt-2 px-3 py-2 rounded-md bg-[#FFF5E5] border border-[#FFE0A6] text-[12px] text-[#B25E09]">
                保存后将把已有记录从「{FIELD_TYPE_META[initialField.type].label}」平滑转换为「{FIELD_TYPE_META[type].label}」
                {(type === 'select' || type === 'multiSelect') && '，并自动从现有值中提取去重选项'}。
              </div>
            )}
          </div>

          {(type === 'number' || type === 'formula' || type === 'lookup') && (
            <div>
              <label className="block text-[12.5px] font-medium text-[#1F2329] mb-1.5">
                数值格式（可选）
              </label>
              <div className="flex items-center gap-1.5 p-1 bg-[#F5F6F7] rounded-md">
                {(
                  [
                    { k: 'plain', label: '常规' },
                    { k: 'currency', label: '人民币 (¥)' },
                    { k: 'percent', label: '百分比 (%)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.k}
                    type="button"
                    onClick={() => setNumberFormat(item.k)}
                    className={`flex-1 py-1.5 text-[12px] font-medium rounded transition-colors ${
                      numberFormat === item.k
                        ? 'bg-white text-[#1F2329] shadow-xs'
                        : 'text-[#646A73] hover:text-[#1F2329]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {type === 'relation' && (
            <div className="space-y-2.5 p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0]">
              <div>
                <label className="block text-[12.5px] font-medium text-[#1F2329] mb-1.5">
                  关联目标数据表
                </label>
                <select
                  value={relationTableId}
                  onChange={(e) => setRelationTableId(e.target.value)}
                  className="w-full px-3 py-2 text-[13px] rounded-md border border-[#DEE0E3] bg-white focus:border-[#3370FF] outline-none"
                >
                  {allTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}（{t.records.length} 条记录）
                    </option>
                  ))}
                </select>
              </div>
              {relationTableId !== activeTable.id && (
                <label className="flex items-center gap-2 text-[12.5px] text-[#1F2329] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={relationBidirectional}
                    onChange={(e) => setRelationBidirectional(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#3370FF]"
                  />
                  启用双向关联（同步在目标表自动创建反向关联列）
                </label>
              )}
            </div>
          )}

          {type === 'lookup' && (
            <div className="space-y-3 p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0]">
              {relationFields.length === 0 ? (
                <p className="text-[12.5px] text-[#B25E09]">
                  当前表尚未创建「关联记录」字段，请先新增一个关联字段后再配置查找引用。
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-[12px] text-[#646A73] mb-1">
                      选择关联字段
                    </label>
                    <select
                      value={lookupRelationFieldId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setLookupRelationFieldId(nextId);
                        const rel = relationFields.find((f) => f.id === nextId);
                        const tbl = allTables.find((t) => t.id === rel?.relationTableId);
                        setLookupTargetFieldId(tbl?.fields[0]?.id ?? '');
                      }}
                      className="w-full px-2.5 py-1.5 text-[13px] rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                    >
                      {relationFields.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[12px] text-[#646A73] mb-1">
                        引用目标字段
                      </label>
                      <select
                        value={lookupTargetFieldId}
                        onChange={(e) => setLookupTargetFieldId(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-[13px] rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                      >
                        {(lookupTargetTable?.fields ?? []).map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] text-[#646A73] mb-1">
                        汇总方式
                      </label>
                      <select
                        value={lookupMode}
                        onChange={(e) => setLookupMode(e.target.value as LookupMode)}
                        className="w-full px-2.5 py-1.5 text-[13px] rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                      >
                        {(Object.keys(LOOKUP_MODE_LABELS) as LookupMode[]).map((k) => (
                          <option key={k} value={k}>
                            {LOOKUP_MODE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {type === 'formula' && (
            <div className="space-y-2.5 p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0]">
              <label className="block text-[12px] font-medium text-[#1F2329]">
                公式表达式（用 {'{字段名}'} 引用本表字段）
              </label>
              <textarea
                rows={3}
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                placeholder='例如：IF({完成进度}=100, "已完成", "推进中")'
                className="w-full px-3 py-2 font-mono text-[12.5px] rounded-md bg-white border border-[#DEE0E3] focus:border-[#3370FF] outline-none resize-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {activeTable.fields
                  .filter((f) => f.id !== initialField?.id)
                  .slice(0, 8)
                  .map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFormula((prev) => `${prev}{${f.name}}`)}
                      className="px-2 py-0.5 rounded bg-white border border-[#DEE0E3] hover:border-[#3370FF] hover:text-[#3370FF] text-[11.5px] text-[#646A73] transition-colors"
                    >
                      +{f.name}
                    </button>
                  ))}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#EBEDF0]">
                {FORMULA_SNIPPETS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    title={s.hint}
                    onClick={() => setFormula(s.snippet)}
                    className="px-2 py-0.5 rounded bg-[#EBF2FF] text-[#245BDB] hover:bg-[#3370FF] hover:text-white text-[11px] font-medium transition-colors"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {formulaPreview && (
                <div className="pt-1 text-[12px] flex items-center justify-between gap-2">
                  <span className="text-[#646A73]">首行预览：</span>
                  <span
                    className={`font-mono truncate ${
                      formulaPreview.error ? 'text-[#C02E2E]' : 'text-[#245BDB] font-medium'
                    }`}
                  >
                    {formulaPreview.error
                      ? formulaPreview.error
                      : String(formulaPreview.value || '（空）')}
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-[#EBEDF0] flex items-center gap-1.5">
                <input
                  type="text"
                  value={aiFormulaAsk}
                  onChange={(e) => setAiFormulaAsk(e.target.value)}
                  placeholder="用中文描述需求让 AI 生成公式，例如：进度100显示已完成否则显示推进中"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-[12px] rounded bg-white border border-[#DEE0E3] focus:border-[#3370FF] outline-none"
                />
                <button
                  type="button"
                  disabled={aiFormulaLoading || !aiFormulaAsk.trim()}
                  onClick={async () => {
                    setAiFormulaLoading(true);
                    setError('');
                    try {
                      const expr = await generateAIFormulaApi(
                        aiFormulaAsk.trim(),
                        activeTable.fields
                          .filter((f) => f.id !== initialField?.id)
                          .map((f) => f.name)
                      );
                      setFormula(expr);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'AI 生成公式失败');
                    } finally {
                      setAiFormulaLoading(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#3370FF] text-white text-[12px] font-medium hover:bg-[#245BDB] disabled:opacity-45 shrink-0"
                >
                  {aiFormulaLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  AI 写公式
                </button>
              </div>
            </div>
          )}

          {type === 'ai' && (
            <div className="space-y-3 p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0]">
              <div>
                <label className="block text-[12px] font-medium text-[#1F2329] mb-1.5">
                  AI 处理模式
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(AI_MODE_LABELS) as AITaskMode[]).map((k) => {
                    const active = aiMode === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          setAiMode(k);
                          setAiPrompt(AI_MODE_LABELS[k].defaultPrompt);
                        }}
                        className={`px-2.5 py-2 rounded-md border text-left transition-colors ${
                          active
                            ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB]'
                            : 'border-[#DEE0E3] bg-white text-[#1F2329] hover:bg-[#F5F6F7]'
                        }`}
                      >
                        <div className="text-[12.5px] font-medium">
                          {AI_MODE_LABELS[k].label}
                        </div>
                        <div className="text-[11px] opacity-75 truncate">
                          {AI_MODE_LABELS[k].desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1F2329] mb-1.5">
                  参考源字段（可多选）
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {activeTable.fields
                    .filter((f) => f.id !== initialField?.id && f.type !== 'ai' && f.type !== 'attachment')
                    .map((f) => {
                      const active = aiSources.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => toggleAiSource(f.id)}
                          className={`px-2 py-1 rounded-md border text-[12px] transition-colors ${
                            active
                              ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB] font-medium'
                              : 'border-[#DEE0E3] bg-white text-[#646A73] hover:text-[#1F2329]'
                          }`}
                        >
                          {f.name}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1F2329] mb-1">
                  提示词指令
                </label>
                <textarea
                  rows={2}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-[12.5px] rounded-md bg-white border border-[#DEE0E3] focus:border-[#3370FF] outline-none resize-none"
                />
              </div>
              <p className="text-[11.5px] text-[#8F959E]">
                由服务端环境变量 AI_BASE_URL / AI_MODEL（兼容 OpenAI 与本地 Ollama）驱动。
              </p>
            </div>
          )}

          {type === 'autoNumber' && (
            <div className="p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-2.5">
              <div className="text-[12.5px] font-medium text-[#1F2329]">自动编号格式</div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11.5px] text-[#646A73] mb-1">前缀（可选）</label>
                  <input
                    type="text"
                    value={autoNumberPrefix}
                    onChange={(e) => setAutoNumberPrefix(e.target.value)}
                    placeholder="例如：TASK-2026-"
                    className="w-full px-2.5 py-1.5 text-[12.5px] rounded-md border border-[#DEE0E3] bg-white focus:border-[#3370FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] text-[#646A73] mb-1">补零位数（0–10）</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={autoNumberPad}
                    onChange={(e) => setAutoNumberPad(e.target.value)}
                    placeholder="例如：3 -> 001"
                    className="w-full px-2.5 py-1.5 text-[12.5px] rounded-md border border-[#DEE0E3] bg-white focus:border-[#3370FF] outline-none"
                  />
                </div>
              </div>
              <div className="text-[11.5px] text-[#646A73]">
                预览：<span className="font-mono text-[#245BDB] font-medium">
                  {autoNumberPrefix}
                  {Number(autoNumberPad) > 0
                    ? '1'.padStart(Math.min(10, Math.round(Number(autoNumberPad))), '0')
                    : '1'}
                </span>
              </div>
            </div>
          )}

          {needsOptions && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[12.5px] font-medium text-[#1F2329]">
                  选项列表（可拖拽排序）
                </label>
                <button
                  type="button"
                  onClick={addOption}
                  className="inline-flex items-center gap-1 text-[12px] text-[#3370FF] hover:text-[#245BDB] font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增选项
                </button>
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                {options.map((opt) => (
                  <div
                    key={opt.id}
                    draggable
                    onDragStart={() => setDragOptId(opt.id)}
                    onDragOver={(e) => {
                      if (!dragOptId || dragOptId === opt.id) return;
                      e.preventDefault();
                      setDragOverOptId(opt.id);
                    }}
                    onDrop={() => {
                      if (dragOptId && dragOptId !== opt.id) {
                        const from = options.findIndex((o) => o.id === dragOptId);
                        const to = options.findIndex((o) => o.id === opt.id);
                        if (from >= 0 && to >= 0) {
                          const next = [...options];
                          const [moved] = next.splice(from, 1);
                          next.splice(to, 0, moved);
                          setOptions(next);
                        }
                      }
                      setDragOptId(null);
                      setDragOverOptId(null);
                    }}
                    onDragEnd={() => {
                      setDragOptId(null);
                      setDragOverOptId(null);
                    }}
                    className={`flex items-center gap-2 rounded-md p-0.5 transition-colors ${
                      dragOverOptId === opt.id ? 'bg-[#EBF2FF] border-t-2 border-[#3370FF]' : ''
                    }`}
                  >
                    <GripVertical className="w-3.5 h-3.5 text-[#B4B9C1] cursor-grab shrink-0" />
                    <button
                      type="button"
                      onClick={() => cycleColor(opt.id)}
                      title="点击切换颜色"
                      className={`w-5 h-5 rounded-full shrink-0 border border-black/5 ${
                        OPTION_COLOR_MAP[opt.color].dot
                      }`}
                    />
                    <input
                      type="text"
                      value={opt.label}
                      onChange={(e) =>
                        setOptions(
                          options.map((o) =>
                            o.id === opt.id ? { ...o, label: e.target.value } : o
                          )
                        )
                      }
                      className="flex-1 px-2.5 py-1.5 text-[13px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setOptions(options.filter((o) => o.id !== opt.id))}
                      className="p-1.5 rounded-md text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!['formula', 'lookup', 'autoNumber', 'createdAt', 'updatedAt'].includes(type) && (
            <div className="p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-2">
              <div className="text-[12.5px] font-medium text-[#1F2329]">数据校验规则（可选）</div>
              <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-[#1F2329]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={valRequired}
                    onChange={(e) => setValRequired(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#3370FF]"
                  />
                  必填
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={valUnique}
                    onChange={(e) => setValUnique(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#3370FF]"
                  />
                  不允许重复值
                </label>
              </div>
              {(type === 'number' || type === 'progress' || type === 'rating') && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <input
                    type="number"
                    value={valMin}
                    onChange={(e) => setValMin(e.target.value)}
                    placeholder="最小值（留空不限）"
                    className="px-2.5 py-1.5 text-[12px] rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                  />
                  <input
                    type="number"
                    value={valMax}
                    onChange={(e) => setValMax(e.target.value)}
                    placeholder="最大值（留空不限）"
                    className="px-2.5 py-1.5 text-[12px] rounded-md border border-[#DEE0E3] bg-white outline-none focus:border-[#3370FF]"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md text-[13px] font-medium text-[#646A73] hover:bg-[#EBEDF0] transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-md text-[13px] font-medium text-white bg-[#3370FF] hover:bg-[#245BDB] transition-colors"
          >
            {mode === 'create' ? '确认添加' : '保存修改'}
          </button>
        </div>
      </form>
    </div>
  );
}
