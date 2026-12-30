import React, { useState } from 'react';
import { History, RotateCcw, Trash2, X } from 'lucide-react';
import type { ActivityLogEntry, TrashItem } from '../types';
import { formatDateTime } from '../utils/tableEngine';

interface TrashLogsModalProps {
  trash: TrashItem[];
  logs: ActivityLogEntry[];
  onRestoreItem: (trashId: string) => void;
  onPermanentDeleteItem: (trashId: string) => void;
  onEmptyTrash: () => void;
  onClose: () => void;
}

export function TrashLogsModal({
  trash,
  logs,
  onRestoreItem,
  onPermanentDeleteItem,
  onEmptyTrash,
  onClose,
}: TrashLogsModalProps) {
  const [tab, setTab] = useState<'trash' | 'logs'>('trash');
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const getRecordSummary = (item: TrashItem): string => {
    const vals = Object.values(item.record.values);
    const firstStr = vals.find((v) => typeof v === 'string' && v.trim() !== '');
    return firstStr ? String(firstStr).slice(0, 48) : item.record.id;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale flex flex-col max-h-[82vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0] shrink-0">
          <h3 className="text-[15px] font-semibold text-[#1F2329]">
            回收站与操作日志
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center gap-1 border-b border-[#EBEDF0] shrink-0">
          <button
            type="button"
            onClick={() => setTab('trash')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 transition-colors ${
              tab === 'trash'
                ? 'border-[#3370FF] text-[#3370FF]'
                : 'border-transparent text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            回收站（{trash.length}）
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 transition-colors ${
              tab === 'logs'
                ? 'border-[#3370FF] text-[#3370FF]'
                : 'border-transparent text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            操作日志（{logs.length}）
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'trash' ? (
            trash.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[#8F959E]">
                回收站为空，删除的记录会暂存在此处方便恢复。
              </div>
            ) : (
              <div className="space-y-2">
                {trash.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[#EBEDF0] bg-[#FAFBFD]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-[#1F2329] truncate">
                        {getRecordSummary(item)}
                      </div>
                      <div className="text-[11.5px] text-[#8F959E] mt-0.5 font-mono">
                        来自「{item.tableName}」 · 删除于 {formatDateTime(item.deletedAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRestoreItem(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DEE0E3] bg-white hover:bg-[#EBF2FF] hover:border-[#3370FF] text-[12px] font-medium text-[#245BDB]"
                      >
                        <RotateCcw className="w-3 h-3" />
                        恢复
                      </button>
                      <button
                        type="button"
                        onClick={() => onPermanentDeleteItem(item.id)}
                        title="彻底删除"
                        className="p-1.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[#8F959E]">
              暂无操作记录。
            </div>
          ) : (
            <div className="space-y-1.5">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-3 px-3 py-2 rounded-md border border-[#F2F3F5] bg-white text-[12.5px]"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#1F2329] mr-2">
                      {entry.action}
                    </span>
                    <span className="text-[#646A73]">{entry.summary}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-[#8F959E]">
                    {formatDateTime(entry.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0] shrink-0">
          {tab === 'trash' && trash.length > 0 ? (
            confirmEmpty ? (
              <div className="flex items-center gap-2 text-[12.5px]">
                <span className="text-[#C02E2E] font-medium">确认清空回收站？</span>
                <button
                  type="button"
                  onClick={() => {
                    onEmptyTrash();
                    setConfirmEmpty(false);
                  }}
                  className="px-2.5 py-1 rounded bg-[#E5484D] text-white text-[12px] font-medium hover:bg-[#C02E2E]"
                >
                  确认清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="px-2.5 py-1 rounded text-[#646A73] hover:bg-[#EBEDF0] text-[12px]"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmEmpty(true)}
                className="text-[12.5px] text-[#646A73] hover:text-[#C02E2E]"
              >
                清空回收站
              </button>
            )
          ) : (
            <span className="text-[11.5px] text-[#8F959E]">最多保留最近 100 条回收记录与 120 条日志</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md text-[13px] font-medium text-[#646A73] hover:bg-[#EBEDF0]"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
