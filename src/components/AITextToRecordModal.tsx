import React, { useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import type { CellValue, FieldSchema } from '../types';
import { extractRecordWithAIApi } from '../services/api';

interface AITextToRecordModalProps {
  tableName: string;
  fields: FieldSchema[];
  onInsertRecord: (values: Record<string, CellValue>) => void;
  onClose: () => void;
}

export function AITextToRecordModal({
  tableName,
  fields,
  onInsertRecord,
  onClose,
}: AITextToRecordModalProps) {
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewValues, setPreviewValues] = useState<Record<string, CellValue> | null>(null);

  const handleExtract = async () => {
    if (!rawText.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await extractRecordWithAIApi(rawText.trim(), fields);
      setPreviewValues(res.values);
    } catch (err) {
      setError(err instanceof Error ? err.message : '识别失败');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = () => {
    if (!previewValues) return;
    onInsertRecord(previewValues);
    onClose();
  };

  const editableFields = fields.filter((f) => previewValues && previewValues[f.id] !== undefined);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white rounded-xl border border-[#DEE0E3] shadow-[0_14px_40px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-[15px] font-semibold text-[#1F2329]">
              一段话智能录表 · {tableName}
            </h3>
          </div>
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
              粘贴任意非结构化文本（会议纪要、账单短信、聊天记录等）
            </label>
            <textarea
              autoFocus
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="例如：周五前要完成移动端支付联调，目前进度大概 60%，优先级比较高，预算 3500 元。"
              className="w-full px-3 py-2 text-[13px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none resize-none"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-[#8F959E]">
                将自动映射到当前表的字段与选项
              </span>
              <button
                type="button"
                disabled={loading || rawText.trim().length < 2}
                onClick={handleExtract}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#3370FF] text-white text-[12.5px] font-medium hover:bg-[#245BDB] disabled:opacity-45"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                识别并提取
              </button>
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md bg-[#FEECEC] text-[#C02E2E] text-[12.5px]">
              {error}
            </div>
          )}

          {previewValues && (
            <div className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-2.5">
              <div className="text-[12px] font-semibold text-[#1F2329]">
                提取结果预览（可核对后插入）
              </div>
              {editableFields.length === 0 ? (
                <p className="text-[12.5px] text-[#8F959E]">
                  未识别出匹配的字段值，请补充更多细节后重试。
                </p>
              ) : (
                <div className="space-y-2">
                  {editableFields.map((f) => {
                    const val = previewValues[f.id];
                    let display = String(val ?? '');
                    if (f.type === 'select') {
                      display = f.options?.find((o) => o.id === val)?.label ?? display;
                    } else if (f.type === 'multiSelect' && Array.isArray(val)) {
                      display = val
                        .map((id) => f.options?.find((o) => o.id === id)?.label ?? String(id))
                        .join('、');
                    } else if (f.type === 'checkbox') {
                      display = val ? '是（已勾选）' : '否';
                    }
                    return (
                      <div key={f.id} className="flex items-start justify-between gap-3 text-[12.5px]">
                        <span className="text-[#646A73] shrink-0 w-24 truncate">{f.name}</span>
                        <span className="text-[#1F2329] font-medium text-right break-all">
                          {display}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md text-[13px] text-[#646A73] hover:bg-[#EBEDF0]"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!previewValues || editableFields.length === 0}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#1FA862] text-white text-[13px] font-medium hover:bg-[#199153] disabled:opacity-45"
          >
            <Check className="w-3.5 h-3.5" />
            插入为新记录
          </button>
        </div>
      </div>
    </div>
  );
}
