import React, { useState } from 'react';
import { Filter, Loader2, MessageSquareText, Sparkles, X } from 'lucide-react';
import type { DataTable, FieldSchema, FilterRule, SortRule, TableRecord, TeamMember } from '../types';
import { getDisplayText } from '../utils/tableEngine';
import { queryTableWithAIApi } from '../services/api';

interface NLQueryModalProps {
  tableName: string;
  fields: FieldSchema[];
  records: TableRecord[];
  members: TeamMember[];
  allTables: DataTable[];
  onApplyRules: (filters: FilterRule[], sorts: SortRule[]) => void;
  onClose: () => void;
}

const EXAMPLE_QUESTIONS = [
  '筛选出未完成且进度低于 80% 的任务',
  '按优先级或数字字段降序排列，总结目前进展',
  '当前表格里有多少条记录已经完成？',
];

export function NLQueryModal({
  tableName,
  fields,
  records,
  members,
  allTables,
  onApplyRules,
  onClose,
}: NLQueryModalProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    answer: string;
    filters: FilterRule[];
    sorts: SortRule[];
  } | null>(null);

  const runQuery = async (textToAsk?: string) => {
    const q = (textToAsk ?? question).trim();
    if (!q) return;
    setLoading(true);
    setError('');
    try {
      const sampleRecords = records.slice(0, 80).map((r) => {
        const obj: Record<string, string> = {};
        for (const f of fields.slice(0, 10)) {
          obj[f.name] = getDisplayText(r.values[f.id], f, members, allTables);
        }
        return obj;
      });
      const res = await queryTableWithAIApi({
        question: q,
        fields,
        sampleRecords,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 查询失败');
    } finally {
      setLoading(false);
    }
  };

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
            <MessageSquareText className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-[15px] font-semibold text-[#1F2329]">
              自然语言筛选与问答 · {tableName}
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

        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                autoFocus
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runQuery();
                }}
                placeholder="例如：帮我找出进行中且截止日期最近的记录"
                className="flex-1 px-3 py-2 text-[13px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none"
              />
              <button
                type="button"
                disabled={loading || !question.trim()}
                onClick={() => void runQuery()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-45 shrink-0"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                提问
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_QUESTIONS.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setQuestion(ex);
                    void runQuery(ex);
                  }}
                  className="px-2 py-0.5 rounded bg-[#F5F6F7] hover:bg-[#EBF2FF] hover:text-[#245BDB] text-[11.5px] text-[#646A73] transition-colors"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md bg-[#FEECEC] text-[#C02E2E] text-[12.5px]">
              {error}
            </div>
          )}

          {result && (
            <div className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-3">
              <p className="text-[13px] text-[#1F2329] leading-relaxed whitespace-pre-wrap">
                {result.answer}
              </p>

              {(result.filters.length > 0 || result.sorts.length > 0) && (
                <div className="pt-2.5 border-t border-[#EBEDF0] flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[#646A73]">
                    已生成 {result.filters.length} 条筛选规则、{result.sorts.length} 条排序规则
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyRules(result.filters, result.sorts);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#3370FF] text-white text-[12px] font-medium hover:bg-[#245BDB]"
                  >
                    <Filter className="w-3.5 h-3.5" />
                    应用到当前视图
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
