import React from 'react';
import { LayoutGrid, Plus, X } from 'lucide-react';
import type { DataTable } from '../types';
import { OPTION_COLOR_MAP } from '../types';
import { TABLE_TEMPLATES } from '../data/templates';

interface TemplatesModalProps {
  onSelectTemplate: (table: DataTable) => void;
  onClose: () => void;
}

export function TemplatesModal({ onSelectTemplate, onClose }: TemplatesModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_14px_40px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-[15px] font-semibold text-[#1F2329]">个人模板中心</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[70vh] overflow-y-auto">
          {TABLE_TEMPLATES.map((tpl) => {
            const palette = OPTION_COLOR_MAP[tpl.accent];
            return (
              <div
                key={tpl.id}
                className="flex flex-col p-4 rounded-lg border border-[#DEE0E3] hover:border-[#3370FF]/60 hover:bg-[#FAFBFD] transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[14px] font-semibold text-[#1F2329]">
                    {tpl.name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${palette.bg} ${palette.text}`}
                  >
                    {tpl.category}
                  </span>
                </div>
                <p className="text-[12.5px] text-[#646A73] leading-relaxed flex-1">
                  {tpl.description}
                </p>
                <div className="mt-3 pt-2.5 border-t border-[#EBEDF0] flex items-center justify-between">
                  <span className="text-[11.5px] text-[#8F959E] font-mono tabular-nums">
                    {tpl.fieldCount} 字段 · {tpl.recordCount} 示例行
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTemplate(tpl.build());
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EBF2FF] text-[#245BDB] hover:bg-[#3370FF] hover:text-white text-[12px] font-medium transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    使用模板
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0] flex items-center justify-between text-[12px] text-[#8F959E]">
          <span>模板会在当前空间中新建一张数据表，包含预设视图与示例数据</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-md text-[#646A73] hover:bg-[#EBEDF0]"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
