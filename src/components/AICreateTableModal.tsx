import React, { useState } from 'react';
import { AlertCircle, Check, Loader2, Sparkles, X } from 'lucide-react';
import type { DataTable, TeamMember } from '../types';
import { FIELD_TYPE_META } from '../types';
import type { AIStatus } from '../services/api';
import { createTableWithAIApi } from '../services/api';
import { FieldTypeIcon } from './FieldIcon';

interface AICreateTableModalProps {
  aiStatus: AIStatus | null;
  members: TeamMember[];
  onConfirmTable: (table: DataTable) => void;
  onClose: () => void;
}

const EXAMPLE_PROMPTS = [
  '个人读书与笔记管理表：含书名、作者、分类、阅读状态、评分、读完日期、核心摘录',
  '个人订阅与账单追踪表：含服务名称、扣费周期、金额、下次续费日、分类、是否自动续费',
  '自媒体选题排期表：含选题标题、平台、状态、发布日期、预计阅读量、备注脚本',
];

export function AICreateTableModal({
  aiStatus,
  members,
  onConfirmTable,
  onClose,
}: AICreateTableModalProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<DataTable | null>(null);

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    setPreview(null);
    try {
      const tbl = await createTableWithAIApi(trimmed, members);
      setPreview(tbl);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-[15px] font-semibold text-[#1F2329]">
              AI 智能建表
            </h3>
            {aiStatus?.configured && (
              <span className="text-[11.5px] text-[#646A73] font-mono">
                {aiStatus.model}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
            aria-label="关闭弹窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {!aiStatus?.configured && (
            <div className="rounded-lg bg-[#FFF5E5] border border-[#F08C00]/30 p-3.5 text-[12.5px] text-[#9A4E00] space-y-2">
              <div className="flex items-center gap-1.5 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                尚未在服务端配置 OpenAI 兼容模型接口
              </div>
              <p className="leading-relaxed">
                为保证密钥安全，模型地址与密钥仅通过服务端环境变量读取。请在 `.env` 中配置并重启服务（支持本地 Ollama、DeepSeek、SiliconFlow、OpenAI）：
              </p>
              <pre className="p-2.5 rounded bg-white/80 border border-[#F08C00]/20 font-mono text-[11.5px] text-[#1F2329] overflow-x-auto">
{`# 示例：本地 Ollama（无需 API Key）
AI_BASE_URL="http://localhost:11434/v1"
AI_MODEL="qwen2.5:7b"
AI_API_KEY=""`}
              </pre>
            </div>
          )}

          <form onSubmit={handleGenerate} className="space-y-3">
            <label className="block text-[12.5px] font-medium text-[#1F2329]">
              描述你想管理的数据表
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="例如：帮我建一个个人健身与体重记录表，包含日期、训练项目、时长、卡路里、当前体重、完成状态..."
              className="w-full px-3 py-2.5 text-[13px] rounded-lg border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none resize-none leading-relaxed"
            />
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_PROMPTS.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPrompt(ex)}
                  className="text-left text-[11.5px] px-2.5 py-1 rounded-md bg-[#F5F6F7] hover:bg-[#EBF2FF] hover:text-[#245BDB] text-[#646A73] transition-colors"
                >
                  {ex.slice(0, 18)}…
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-md bg-[#FEECEC] border border-[#E5484D]/25 px-3 py-2 text-[12.5px] text-[#C02E2E]">
                {error}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={loading || !prompt.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-45 transition-colors"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    正在生成结构与示例数据…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    {preview ? '重新生成' : '生成表结构预览'}
                  </>
                )}
              </button>
            </div>
          </form>

          {preview && (
            <div className="rounded-lg border border-[#DEE0E3] bg-[#FAFBFD] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#EBEDF0] bg-white">
                <div className="text-[14px] font-semibold text-[#1F2329]">
                  {preview.name}
                </div>
                {preview.description && (
                  <p className="text-[12px] text-[#646A73] mt-0.5">{preview.description}</p>
                )}
              </div>

              <div className="p-4 space-y-3">
                <div>
                  <div className="text-[11.5px] font-medium text-[#646A73] mb-2">
                    将创建 {preview.fields.length} 个字段与 {preview.records.length} 条示例记录
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {preview.fields.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-white border border-[#EBEDF0] text-[12.5px]"
                      >
                        <FieldTypeIcon type={f.type} />
                        <span className="truncate font-medium text-[#1F2329] flex-1">
                          {f.name}
                        </span>
                        <span className="text-[10.5px] text-[#8F959E] shrink-0">
                          {FIELD_TYPE_META[f.type].label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {preview.views.length > 1 && (
                  <div className="text-[11.5px] text-[#646A73]">
                    默认生成视图：{preview.views.map((v) => v.name).join(' / ')}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md text-[13px] font-medium text-[#646A73] hover:bg-[#EBEDF0]"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!preview}
            onClick={() => {
              if (preview) {
                onConfirmTable(preview);
                onClose();
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-40 transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            确认创建数据表
          </button>
        </div>
      </div>
    </div>
  );
}
