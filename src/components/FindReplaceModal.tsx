import React, { useMemo, useState } from 'react';
import { Replace, Search, X } from 'lucide-react';
import type { CellValue, FieldSchema, TableRecord } from '../types';

const REPLACEABLE_TYPES = new Set<FieldSchema['type']>([
  'text',
  'longText',
  'url',
  'email',
  'phone',
]);

interface FindReplaceModalProps {
  fields: FieldSchema[];
  records: TableRecord[];
  onBatchUpdateCells: (
    updates: Array<{ recordId: string; fieldId: string; value: CellValue }>
  ) => void;
  onClose: () => void;
}

export function FindReplaceModal({
  fields,
  records,
  onBatchUpdateCells,
  onClose,
}: FindReplaceModalProps) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [fieldScope, setFieldScope] = useState<string>('all');
  const [activeIdx, setActiveIdx] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');

  const searchableFields = useMemo(
    () => fields.filter((f) => REPLACEABLE_TYPES.has(f.type)),
    [fields]
  );

  const matches = useMemo(() => {
    if (!query) return [];
    const needle = caseSensitive ? query : query.toLowerCase();
    const targetFields =
      fieldScope === 'all'
        ? searchableFields
        : searchableFields.filter((f) => f.id === fieldScope);

    const out: Array<{ recordId: string; fieldId: string; fieldName: string; value: string }> = [];
    for (const rec of records) {
      for (const f of targetFields) {
        const raw = rec.values[f.id];
        if (typeof raw !== 'string' || !raw) continue;
        const haystack = caseSensitive ? raw : raw.toLowerCase();
        if (haystack.includes(needle)) {
          out.push({ recordId: rec.id, fieldId: f.id, fieldName: f.name, value: raw });
        }
      }
    }
    return out;
  }, [query, caseSensitive, fieldScope, searchableFields, records]);

  const safeIdx = matches.length > 0 ? activeIdx % matches.length : 0;

  const replaceOneString = (source: string): string => {
    if (!query) return source;
    if (caseSensitive) {
      return source.split(query).join(replacement);
    }
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return source.replace(new RegExp(escaped, 'gi'), () => replacement);
  };

  const handleReplaceCurrent = () => {
    const m = matches[safeIdx];
    if (!m) return;
    const nextVal = replaceOneString(m.value);
    onBatchUpdateCells([{ recordId: m.recordId, fieldId: m.fieldId, value: nextVal }]);
    setStatusMsg('已替换 1 处单元格');
  };

  const handleReplaceAll = () => {
    if (matches.length === 0) return;
    const updates = matches.map((m) => ({
      recordId: m.recordId,
      fieldId: m.fieldId,
      value: replaceOneString(m.value),
    }));
    onBatchUpdateCells(updates);
    setStatusMsg(`已全部替换 ${updates.length} 个匹配单元格`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/20 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-[#DEE0E3] shadow-[0_14px_38px_rgba(31,35,41,0.18)] overflow-hidden animate-fade-in-scale">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#EBEDF0]">
          <div className="flex items-center gap-2">
            <Replace className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-[14.5px] font-semibold text-[#1F2329]">查找与替换</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="block text-[12px] font-medium text-[#646A73] mb-1">查找内容</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8F959E] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                  setStatusMsg('');
                }}
                placeholder="输入要查找的文本..."
                className="w-full pl-8 pr-16 py-1.5 text-[13px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none"
              />
              {query && (
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11.5px] font-mono tabular-nums text-[#8F959E]">
                  {matches.length > 0 ? `${safeIdx + 1}/${matches.length}` : '0'}
                </span>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#646A73] mb-1">替换为</label>
            <input
              type="text"
              value={replacement}
              onChange={(e) => {
                setReplacement(e.target.value);
                setStatusMsg('');
              }}
              placeholder="留空则删除匹配文本"
              className="w-full px-3 py-1.5 text-[13px] rounded-md border border-[#DEE0E3] focus:border-[#3370FF] focus:ring-2 focus:ring-[#3370FF]/15 outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[12px]">
            <select
              value={fieldScope}
              onChange={(e) => {
                setFieldScope(e.target.value);
                setActiveIdx(0);
              }}
              className="px-2 py-1 rounded border border-[#DEE0E3] bg-white text-[#1F2329] outline-none"
            >
              <option value="all">全部文本字段</option>
              {searchableFields.map((f) => (
                <option key={f.id} value={f.id}>
                  仅「{f.name}」
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-[#646A73] cursor-pointer">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#3370FF]"
              />
              区分大小写
            </label>
          </div>

          {matches.length > 0 && (
            <div className="p-2.5 rounded-md bg-[#F7F8FA] border border-[#EBEDF0] text-[12px]">
              <div className="flex items-center justify-between text-[#8F959E] mb-1">
                <span>匹配预览：{matches[safeIdx].fieldName}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIdx((safeIdx - 1 + matches.length) % matches.length)
                    }
                    className="px-1.5 py-0.5 rounded hover:bg-[#EBEDF0] text-[#1F2329]"
                  >
                    上一处
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveIdx((safeIdx + 1) % matches.length)}
                    className="px-1.5 py-0.5 rounded hover:bg-[#EBEDF0] text-[#1F2329]"
                  >
                    下一处
                  </button>
                </div>
              </div>
              <p className="text-[#1F2329] truncate">{matches[safeIdx].value}</p>
            </div>
          )}

          {statusMsg && (
            <p className="text-[12px] text-[#157B48] bg-[#E8F8F0] px-2.5 py-1.5 rounded">
              {statusMsg}
            </p>
          )}
        </div>

        <div className="px-4 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={handleReplaceCurrent}
            className="px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] font-medium text-[#1F2329] hover:bg-[#F5F6F7] disabled:opacity-45"
          >
            替换当前
          </button>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={handleReplaceAll}
            className="px-3.5 py-1.5 rounded-md bg-[#3370FF] text-white text-[12.5px] font-medium hover:bg-[#245BDB] disabled:opacity-45"
          >
            全部替换 ({matches.length})
          </button>
        </div>
      </div>
    </div>
  );
}
