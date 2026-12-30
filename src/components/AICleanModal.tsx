import React, { useMemo, useState } from 'react';
import { Check, Loader2, Sparkles, Wand2, X } from 'lucide-react';
import type { CellValue, FieldSchema, TableRecord, TeamMember, DataTable } from '../types';
import { getDisplayText } from '../utils/tableEngine';
import { cleanFieldWithAIApi } from '../services/api';

interface AICleanModalProps {
  tableName: string;
  fields: FieldSchema[];
  records: TableRecord[];
  members: TeamMember[];
  allTables: DataTable[];
  onBatchUpdateCells: (
    updates: Array<{ recordId: string; fieldId: string; value: CellValue }>
  ) => void;
  onClose: () => void;
}

interface CleanPreviewRow {
  recordId: string;
  primaryTitle: string;
  oldDisplay: string;
  newDisplay: string;
  proposedValue: CellValue;
  checked: boolean;
}

const PRESET_RULES = [
  '去除多余空格和首尾标点，统一大小写格式',
  '将手机号统一整理为 11 位纯数字或 3-4-4 格式',
  '将日期文本统一规范为 YYYY-MM-DD',
  '将杂乱的标签/分类统一归一到最贴合的选项',
];

export function AICleanModal({
  tableName,
  fields,
  records,
  members,
  allTables,
  onBatchUpdateCells,
  onClose,
}: AICleanModalProps) {
  const editableFields = useMemo(
    () =>
      fields.filter(
        (f) =>
          f.type !== 'formula' &&
          f.type !== 'lookup' &&
          f.type !== 'autoNumber' &&
          f.type !== 'createdAt' &&
          f.type !== 'updatedAt' &&
          f.type !== 'attachment' &&
          f.type !== 'relation' &&
          f.type !== 'checkbox'
      ),
    [fields]
  );

  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];
  const [fieldId, setFieldId] = useState(editableFields[0]?.id ?? '');
  const [instruction, setInstruction] = useState(PRESET_RULES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previews, setPreviews] = useState<CleanPreviewRow[] | null>(null);

  const targetField = editableFields.find((f) => f.id === fieldId);

  const handlePreview = async () => {
    if (!targetField || !instruction.trim()) return;
    setLoading(true);
    setError('');
    setPreviews(null);
    try {
      const payloadRecords = records.slice(0, 60).map((r) => {
        const cur = getDisplayText(r.values[targetField.id], targetField, members, allTables);
        const ctx = primaryField
          ? `${primaryField.name}: ${getDisplayText(
              r.values[primaryField.id],
              primaryField,
              members,
              allTables
            )}`
          : '';
        return { id: r.id, currentValue: cur, contextText: ctx };
      });
      const res = await cleanFieldWithAIApi({
        instruction: instruction.trim(),
        field: targetField,
        records: payloadRecords,
      });

      const recMap = new Map(records.map((r) => [r.id, r]));
      const rows: CleanPreviewRow[] = res.changes
        .map((ch) => {
          const rec = recMap.get(ch.recordId);
          if (!rec) return null;
          const oldDisplay = getDisplayText(
            rec.values[targetField.id],
            targetField,
            members,
            allTables
          );
          const primaryTitle = primaryField
            ? getDisplayText(rec.values[primaryField.id], primaryField, members, allTables) ||
              '未命名记录'
            : ch.recordId;
          const changed = ch.displayValue.trim() !== oldDisplay.trim();
          return {
            recordId: ch.recordId,
            primaryTitle,
            oldDisplay: oldDisplay || '(空)',
            newDisplay: ch.displayValue || '(空)',
            proposedValue: ch.proposedValue,
            checked: changed,
          };
        })
        .filter((x): x is CleanPreviewRow => Boolean(x));

      setPreviews(rows);
      if (rows.length === 0) {
        setError('AI 未返回需要修改的字段值，可尝试调整清洗规则。');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 清洗失败');
    } finally {
      setLoading(false);
    }
  };

  const selectedCount = (previews ?? []).filter((p) => p.checked).length;

  const handleApply = () => {
    if (!targetField || !previews) return;
    const updates = previews
      .filter((p) => p.checked)
      .map((p) => ({
        recordId: p.recordId,
        fieldId: targetField.id,
        value: p.proposedValue,
      }));
    if (updates.length === 0) return;
    onBatchUpdateCells(updates);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale flex flex-col max-h-[86vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0] shrink-0">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[#3370FF]" />
            <div>
              <h3 className="text-[15px] font-semibold text-[#1F2329]">
                AI 批量清洗字段
              </h3>
              <p className="text-[11.5px] text-[#8F959E]">
                当前数据表「{tableName}」（最多预览前 60 条记录），确认对比结果后一键写入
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

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-[#646A73] mb-1">
                目标字段
              </label>
              <select
                value={fieldId}
                onChange={(e) => {
                  setFieldId(e.target.value);
                  setPreviews(null);
                }}
                className="w-full px-3 py-2 rounded-md border border-[#DEE0E3] bg-white text-[13px] outline-none focus:border-[#3370FF]"
              >
                {editableFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#646A73] mb-1">
                清洗规则（自然语言）
              </label>
              <textarea
                rows={2}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="例如：统一去除括号备注，把城市名标准化为标准简称…"
                className="w-full px-3 py-2 rounded-md border border-[#DEE0E3] bg-white text-[13px] outline-none focus:border-[#3370FF] resize-none"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {PRESET_RULES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setInstruction(preset)}
                    className="px-2 py-0.5 rounded bg-[#F5F6F7] hover:bg-[#EBF2FF] hover:text-[#245BDB] text-[11.5px] text-[#646A73] transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={loading || !targetField || !instruction.trim() || records.length === 0}
                onClick={handlePreview}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-45"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {loading ? '正在分析数据…' : '生成清洗预览'}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#FEECEC] border border-[#F5C2C7] text-[12.5px] text-[#C02E2E]">
              {error}
            </div>
          )}

          {previews && previews.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="font-semibold text-[#1F2329]">
                  清洗前后对比（已选 {selectedCount} / {previews.length}）
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const allChecked = previews.every((p) => p.checked);
                    setPreviews(previews.map((p) => ({ ...p, checked: !allChecked })));
                  }}
                  className="text-[#245BDB] hover:underline"
                >
                  {previews.every((p) => p.checked) ? '全不选' : '全选'}
                </button>
              </div>
              <div className="border border-[#EBEDF0] rounded-lg overflow-hidden">
                <table className="w-full text-[12.5px]">
                  <thead className="bg-[#F7F8FA] text-[#646A73] border-b border-[#EBEDF0]">
                    <tr>
                      <th className="w-9 px-2 py-2 text-center">选</th>
                      <th className="px-3 py-2 text-left font-medium">记录</th>
                      <th className="px-3 py-2 text-left font-medium">原值</th>
                      <th className="px-3 py-2 text-left font-medium">清洗后</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBEDF0]">
                    {previews.map((row, idx) => (
                      <tr key={row.recordId} className={row.checked ? 'bg-white' : 'bg-[#FAFBFD] opacity-65'}>
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.checked}
                            onChange={() =>
                              setPreviews((prev) =>
                                prev
                                  ? prev.map((p, i) =>
                                      i === idx ? { ...p, checked: !p.checked } : p
                                    )
                                  : prev
                              )
                            }
                            className="w-3.5 h-3.5 accent-[#3370FF]"
                          />
                        </td>
                        <td className="px-3 py-2 text-[#1F2329] truncate max-w-[140px]">
                          {row.primaryTitle}
                        </td>
                        <td className="px-3 py-2 text-[#8F959E] line-through break-all">
                          {row.oldDisplay}
                        </td>
                        <td className="px-3 py-2 text-[#157B48] font-medium break-all">
                          {row.newDisplay}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {previews && previews.length > 0 && (
          <div className="px-5 py-3 border-t border-[#EBEDF0] bg-[#FAFBFD] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[13px] text-[#4E5969] hover:bg-[#F5F6F7]"
            >
              取消
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-45"
            >
              <Check className="w-4 h-4" />
              应用选中修改（{selectedCount}）
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
