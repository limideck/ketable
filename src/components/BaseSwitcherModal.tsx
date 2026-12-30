import React, { useMemo, useState } from 'react';
import {
  Check,
  Columns2,
  Plus,
  Search,
  Star,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type { BaseSummary } from '../types';
import { formatDateTime } from '../utils/tableEngine';

interface BaseSwitcherModalProps {
  bases: BaseSummary[];
  activeBaseId: string;
  onSelectBase: (baseId: string) => void;
  onCreateBase: (title: string) => void;
  onDeleteBase: (baseId: string) => void;
  onClose: () => void;
}

export function BaseSwitcherModal({
  bases,
  activeBaseId,
  onSelectBase,
  onCreateBase,
  onDeleteBase,
  onClose,
}: BaseSwitcherModalProps) {
  const [query, setQuery] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? bases.filter((b) => b.title.toLowerCase().includes(q))
      : bases;
    return [...list].sort((a, b) => {
      if (a.isStarred !== b.isStarred) return a.isStarred ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [bases, query]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    onCreateBase(trimmed);
    setNewTitle('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-[#3370FF] text-white flex items-center justify-center">
              <Columns2 className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-[15px] font-semibold text-[#1F2329]">
              多维表格工作台（{bases.length}）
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
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#8F959E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索多维表格…"
                className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#F5F6F7] focus:bg-white border border-transparent focus:border-[#3370FF] text-[13px] outline-none"
              />
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-[#F2F3F5] border border-[#EBEDF0] rounded-lg">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#8F959E]">
                没有匹配的多维表格
              </div>
            ) : (
              filtered.map((item) => {
                const isActive = item.id === activeBaseId;
                const isConfirming = confirmDeleteId === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (!isConfirming) onSelectBase(item.id);
                    }}
                    className={`group flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                      isActive ? 'bg-[#EBF2FF]/60' : 'hover:bg-[#F7F8FA]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${
                          isActive
                            ? 'bg-[#3370FF] text-white'
                            : 'bg-[#F2F3F5] text-[#646A73]'
                        }`}
                      >
                        <Table2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13.5px] font-medium text-[#1F2329] truncate">
                            {item.title}
                          </span>
                          {item.isStarred && (
                            <Star className="w-3 h-3 fill-[#F5B041] text-[#F5B041] shrink-0" />
                          )}
                          {isActive && (
                            <Check className="w-3.5 h-3.5 text-[#3370FF] shrink-0" />
                          )}
                        </div>
                        <div className="text-[11.5px] text-[#8F959E] font-mono tabular-nums mt-0.5">
                          {item.tableCount} 张表 · {item.recordCount} 条记录 · 更新于{' '}
                          {formatDateTime(item.updatedAt)}
                        </div>
                      </div>
                    </div>

                    {bases.length > 1 && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1 shrink-0"
                      >
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteBase(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 rounded bg-[#E5484D] text-white text-[11.5px] font-medium hover:bg-[#C02E2E]"
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded text-[11.5px] text-[#646A73] hover:bg-[#EBEDF0]"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            title="删除该多维表格"
                            className="opacity-0 group-hover:opacity-100 p-1.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC] transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleCreate} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="输入新多维表格名称，如：2027 个人目标追踪"
              className="flex-1 px-3 py-2 rounded-md border border-[#DEE0E3] focus:border-[#3370FF] text-[13px] outline-none"
            />
            <button
              type="submit"
              disabled={!newTitle.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-40 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              新建表格
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
