import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  CornerDownRight,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CellValue,
  DataTable,
  FieldSchema,
  SelectOption,
  TableRecord,
  TeamMember,
} from '../types';
import { FieldTypeIcon } from './FieldIcon';
import { CellDisplay, CellEditor, MemberAvatar } from './CellRenderer';
import { MarkdownPreview } from './MarkdownPreview';

interface RecordDetailDrawerProps {
  record: TableRecord;
  fields: FieldSchema[];
  members: TeamMember[];
  allTables: DataTable[];
  allRecords?: TableRecord[];
  onAddSubtask?: (parentId: string, title?: string) => void;
  onSelectRecord?: (recordId: string) => void;
  aiLoadingKeys?: Set<string>;
  onTriggerAI?: (recordId: string, field: FieldSchema) => void;
  currentIndex: number;
  totalCount: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onUpdateCell: (recordId: string, fieldId: string, value: CellValue) => void;
  onAddOption: (fieldId: string, option: SelectOption) => void;
  onAddComment: (recordId: string, content: string) => void;
  onDuplicate: (recordId: string) => void;
  onDelete: (recordId: string) => void;
}

export function RecordDetailDrawer({
  record,
  fields,
  members,
  allTables,
  allRecords = [],
  onAddSubtask,
  onSelectRecord,
  aiLoadingKeys,
  onTriggerAI,
  currentIndex,
  totalCount,
  onPrev,
  onNext,
  onClose,
  onUpdateCell,
  onAddOption,
  onAddComment,
  onDuplicate,
  onDelete,
}: RecordDetailDrawerProps) {
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [subtaskDraft, setSubtaskDraft] = useState('');

  const primaryField = fields.find((f) => f.isPrimary) ?? fields[0];
  const titleVal = primaryField ? String(record.values[primaryField.id] ?? '') : '';
  const childRecords = allRecords.filter((r) => r.parentId === record.id);
  const parentRecord = record.parentId
    ? allRecords.find((r) => r.id === record.parentId)
    : undefined;

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    onAddComment(record.id, trimmed);
    setCommentText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[540px] h-full bg-white shadow-[-8px_0_32px_rgba(31,35,41,0.12)] border-l border-[#DEE0E3] flex flex-col animate-slide-in-right">
        {/* Top Header */}
        <div className="flex items-center justify-between px-5 h-[52px] border-b border-[#EBEDF0] shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentIndex <= 0}
              onClick={onPrev}
              className="p-1.5 rounded-md text-[#646A73] hover:bg-[#F5F6F7] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              title="上一条"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={currentIndex >= totalCount - 1}
              onClick={onNext}
              className="p-1.5 rounded-md text-[#646A73] hover:bg-[#F5F6F7] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              title="下一条"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="ml-1 text-[12px] font-mono text-[#8F959E] tabular-nums">
              {currentIndex + 1} / {totalCount}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onDuplicate(record.id)}
              title="复制记录"
              className="p-1.5 rounded-md text-[#646A73] hover:bg-[#F5F6F7] transition-colors"
            >
              <Copy className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(record.id);
                onClose();
              }}
              title="删除记录"
              className="p-1.5 rounded-md text-[#646A73] hover:bg-[#FEECEC] hover:text-[#C02E2E] transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <span className="w-px h-4 bg-[#EBEDF0] mx-1" />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#646A73] hover:bg-[#F5F6F7] transition-colors"
              aria-label="关闭抽屉"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Primary Title Editable */}
          {primaryField && (
            <input
              type="text"
              value={titleVal}
              onChange={(e) => onUpdateCell(record.id, primaryField.id, e.target.value)}
              placeholder="无标题记录"
              className="w-full text-[20px] font-semibold text-[#1F2329] leading-snug bg-transparent border border-transparent hover:border-[#EBEDF0] focus:border-[#3370FF] rounded-md px-2 py-1 -mx-2 outline-none transition-colors"
            />
          )}

          {/* Field Form Rows */}
          <div className="space-y-1">
            {fields
              .filter((f) => f.id !== primaryField?.id)
              .map((field) => {
                const isEditing = editingFieldId === field.id;
                const val = record.values[field.id];
                const isReadOnly =
                  field.type === 'formula' ||
                  field.type === 'lookup' ||
                  field.type === 'autoNumber' ||
                  field.type === 'createdAt' ||
                  field.type === 'updatedAt';
                const isInlineInput =
                  field.type === 'text' ||
                  field.type === 'number' ||
                  field.type === 'url' ||
                  field.type === 'email' ||
                  field.type === 'phone' ||
                  field.type === 'date' ||
                  field.type === 'progress' ||
                  field.type === 'ai';
                const aiKey = `${record.id}:${field.id}`;
                const isAiBusy = aiLoadingKeys?.has(aiKey);

                return (
                  <div
                    key={field.id}
                    className="grid grid-cols-[128px_1fr] items-start gap-3 py-1.5 border-b border-[#F2F3F5] last:border-b-0"
                  >
                    <div className="flex items-center gap-2 pt-1.5 text-[13px] text-[#646A73]">
                      <FieldTypeIcon type={field.type} />
                      <span className="truncate">{field.name}</span>
                    </div>

                    <div
                      className={`relative min-h-[34px] rounded-md flex items-start transition-colors ${
                        isReadOnly
                          ? 'bg-[#FAFBFD] cursor-default'
                          : isEditing
                            ? 'ring-2 ring-[#3370FF]/40 bg-white'
                            : 'hover:bg-[#F5F6F7] cursor-pointer'
                      }`}
                      onClick={() => {
                        if (isReadOnly || field.type === 'rating') return;
                        if (field.type === 'checkbox') {
                          onUpdateCell(record.id, field.id, !val);
                        } else if (!isEditing) {
                          setEditingFieldId(field.id);
                        }
                      }}
                    >
                      {isEditing && isInlineInput && !isReadOnly ? (
                        <div className="w-full h-[34px]">
                          <CellEditor
                            field={field}
                            value={val}
                            members={members}
                            allTables={allTables}
                            onChange={(v) => onUpdateCell(record.id, field.id, v)}
                            onAddOption={onAddOption}
                            onClose={() => setEditingFieldId(null)}
                          />
                        </div>
                      ) : field.type === 'longText' ? (
                        <div className="w-full px-2.5 py-2 min-h-[48px]">
                          {val ? (
                            <MarkdownPreview content={String(val)} />
                          ) : (
                            <span className="text-[12.5px] text-[#8F959E]">
                              点击填写内容（支持 Markdown 排版）...
                            </span>
                          )}
                        </div>
                      ) : field.type === 'ai' ? (
                        <div className="w-full px-2.5 py-1.5 flex items-start justify-between gap-2 min-h-[34px]">
                          <div className="flex-1 min-w-0 text-[13px] text-[#1F2329] leading-relaxed">
                            {isAiBusy ? (
                              <span className="inline-flex items-center gap-1.5 text-[#3370FF] text-[12.5px]">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                正在调用模型生成…
                              </span>
                            ) : val ? (
                              <span>{String(val)}</span>
                            ) : (
                              <span className="text-[#8F959E] text-[12.5px]">
                                尚未生成，点击右侧按钮由 AI 自动处理
                              </span>
                            )}
                          </div>
                          {onTriggerAI && !isAiBusy && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTriggerAI(record.id, field);
                              }}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EBF2FF] text-[#245BDB] hover:bg-[#3370FF] hover:text-white text-[12px] font-medium transition-colors"
                            >
                              <Sparkles className="w-3 h-3" />
                              {val ? '重新生成' : 'AI 生成'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="w-full px-2.5 py-1.5 flex items-center min-h-[34px]">
                          {field.type === 'checkbox' ? (
                            <div className="flex items-center gap-2">
                              <CellDisplay field={field} value={val} members={members} allTables={allTables} />
                              <span className="text-[12.5px] text-[#646A73]">
                                {val ? '已标记' : '未标记'}
                              </span>
                            </div>
                          ) : (
                            <CellDisplay
                              field={field}
                              value={val}
                              members={members}
                              allTables={allTables}
                              onInlineChange={
                                field.type === 'rating'
                                  ? (nextVal) => onUpdateCell(record.id, field.id, nextVal)
                                  : undefined
                              }
                            />
                          )}
                        </div>
                      )}

                      {isEditing && !isInlineInput && !isReadOnly && (
                        <CellEditor
                          field={field}
                          value={val}
                          members={members}
                          allTables={allTables}
                          onChange={(v) => onUpdateCell(record.id, field.id, v)}
                          onAddOption={onAddOption}
                          onClose={() => setEditingFieldId(null)}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Subtasks / Parent-Child Hierarchy */}
          {(parentRecord || onAddSubtask) && (
            <div className="pt-4 border-t border-[#EBEDF0] space-y-2.5">
              {parentRecord && primaryField && (
                <button
                  type="button"
                  onClick={() => onSelectRecord?.(parentRecord.id)}
                  className="inline-flex items-center gap-1.5 text-[12px] text-[#646A73] hover:text-[#3370FF]"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>上级记录：{String(parentRecord.values[primaryField.id] || '无标题')}</span>
                </button>
              )}

              <div className="text-[13px] font-semibold text-[#1F2329]">
                子记录（{childRecords.length}）
              </div>

              {childRecords.length > 0 && (
                <div className="space-y-1">
                  {childRecords.map((child) => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => onSelectRecord?.(child.id)}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md bg-[#F7F8FA] hover:bg-[#EEF2F8] text-left text-[13px] text-[#1F2329] transition-colors"
                    >
                      <CornerDownRight className="w-3.5 h-3.5 text-[#8F959E] shrink-0" />
                      <span className="flex-1 truncate">
                        {primaryField
                          ? String(child.values[primaryField.id] || '无标题子记录')
                          : child.id}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#B4B9C1] shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {onAddSubtask && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = subtaskDraft.trim();
                    onAddSubtask(record.id, trimmed || undefined);
                    setSubtaskDraft('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                    placeholder="输入子记录标题并回车创建…"
                    className="flex-1 px-2.5 py-1.5 text-[12.5px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white hover:bg-[#F5F6F7] text-[12px] font-medium text-[#1F2329] shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#3370FF]" />
                    添加
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Activity & Comments */}
          <div className="pt-4 border-t border-[#EBEDF0]">
            <div className="text-[13px] font-semibold text-[#1F2329] mb-3">
              协作评论（{record.comments.length}）
            </div>

            <div className="space-y-3 mb-4">
              {record.comments.length === 0 ? (
                <p className="text-[12.5px] text-[#8F959E]">
                  暂无评论，可在下方留言同步进展。
                </p>
              ) : (
                record.comments.map((c) => {
                  const author = members.find((m) => m.id === c.authorId) ?? members[0];
                  return (
                    <div key={c.id} className="flex items-start gap-2.5">
                      {author && <MemberAvatar member={author} size="md" />}
                      <div className="flex-1 min-w-0 bg-[#F7F8FA] rounded-lg px-3 py-2">
                        <div className="flex items-center gap-2 text-[12px]">
                          <span className="font-medium text-[#1F2329]">
                            {author?.name ?? '协作者'}
                          </span>
                          <span className="text-[#8F959E] font-mono text-[11px]">
                            {new Date(c.createdAt).toLocaleString('zh-CN', {
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="mt-1 text-[13px] text-[#1F2329] leading-relaxed">
                          {c.content}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={submitComment} className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="输入评论或进展备注，按回车发送..."
                className="flex-1 px-3 py-2 text-[13px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none"
              />
              <button
                type="submit"
                disabled={!commentText.trim()}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-40 transition-colors shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                发送
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
