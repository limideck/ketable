import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  Upload,
  X,
} from 'lucide-react';
import type {
  AttachmentValue,
  CellValue,
  DataTable,
  FieldSchema,
  OptionColorKey,
  SelectOption,
  TeamMember,
} from '../types';
import { OPTION_COLOR_KEYS, OPTION_COLOR_MAP } from '../types';
import { PRESET_ATTACHMENTS } from '../data/seedData';
import { formatDateTime, formatShortDate, isAttachmentList, isDateRange, uid } from '../utils/tableEngine';
import { uploadFileApi } from '../services/api';

export function AttachmentThumb({
  item,
  size = 'sm',
}: {
  item: AttachmentValue;
  size?: 'sm' | 'md' | 'cover';
}) {
  const [failed, setFailed] = useState(false);

  if (item.type === 'file') {
    return (
      <div
        title={item.name}
        className={`flex items-center gap-1 justify-center bg-[#F2F3F5] text-[#4E5969] border border-[#DEE0E3] ${
          size === 'cover'
            ? 'w-full h-full flex-col'
            : size === 'md'
              ? 'px-2 h-9 rounded text-[11px] max-w-[140px]'
              : 'px-1.5 h-6 rounded text-[10.5px] max-w-[110px]'
        }`}
      >
        <FileText className={size === 'cover' ? 'w-7 h-7 opacity-60' : 'w-3 h-3 shrink-0'} />
        <span className="truncate">{item.name}</span>
      </div>
    );
  }

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#F2F3F5] text-[#8F959E] ${
          size === 'cover'
            ? 'w-full h-full'
            : size === 'md'
              ? 'w-12 h-9 rounded'
              : 'w-7 h-6 rounded'
        }`}
      >
        <ImageIcon className={size === 'cover' ? 'w-7 h-7 opacity-60' : 'w-3.5 h-3.5'} />
      </div>
    );
  }

  return (
    <img
      src={item.url}
      alt={item.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={
        size === 'cover'
          ? 'w-full h-full object-cover'
          : size === 'md'
            ? 'w-12 h-9 rounded object-cover border border-[#DEE0E3]'
            : 'w-7 h-6 rounded object-cover border border-[#DEE0E3]'
      }
    />
  );
}

export function MemberAvatar({
  member,
  size = 'sm',
}: {
  member: TeamMember;
  size?: 'xs' | 'sm' | 'md';
}) {
  const sizeClass =
    size === 'xs'
      ? 'w-4 h-4 text-[10px]'
      : size === 'md'
        ? 'w-6 h-6 text-xs'
        : 'w-5 h-5 text-[11px]';
  return (
    <span
      style={{ backgroundColor: member.color }}
      className={`${sizeClass} inline-flex items-center justify-center rounded-full text-white font-medium shrink-0 select-none`}
    >
      {member.initials}
    </span>
  );
}

export function SelectTag({
  option,
  removable,
  onRemove,
}: {
  option: SelectOption;
  removable?: boolean;
  onRemove?: () => void;
}) {
  const colors = OPTION_COLOR_MAP[option.color] ?? OPTION_COLOR_MAP.slate;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-[2px] rounded text-[12px] leading-[18px] font-medium whitespace-nowrap max-w-full ${colors.bg} ${colors.text}`}
    >
      <span className="truncate">{option.label}</span>
      {removable && onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="hover:opacity-70 transition-opacity"
          aria-label={`移除 ${option.label}`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </span>
  );
}

interface CellDisplayProps {
  field: FieldSchema;
  value: CellValue;
  members: TeamMember[];
  allTables?: DataTable[];
  compact?: boolean;
  onInlineChange?: (nextVal: CellValue) => void;
  onTriggerAI?: () => void;
  aiLoading?: boolean;
}

export function CellDisplay({
  field,
  value,
  members,
  allTables,
  compact,
  onInlineChange,
  onTriggerAI,
  aiLoading,
}: CellDisplayProps) {
  if (field.type === 'checkbox') {
    return (
      <div className="flex items-center justify-center w-full h-full">
        <span
          className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${
            value
              ? 'bg-[#3370FF] border-[#3370FF] text-white'
              : 'border-[#C9CDD4] bg-white hover:border-[#3370FF]'
          }`}
        >
          {value && <Check className="w-3 h-3 stroke-[2.5]" />}
        </span>
      </div>
    );
  }

  if (field.type === 'rating') {
    const score = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
    return (
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={(e) => {
              if (!onInlineChange) return;
              e.stopPropagation();
              onInlineChange(n === score ? 0 : n);
            }}
            className={`${onInlineChange ? 'cursor-pointer hover:scale-110 transition-transform' : 'cursor-default'}`}
            aria-label={`评分 ${n} 星`}
          >
            <Star
              className={`w-3.5 h-3.5 ${
                n <= score
                  ? 'fill-[#F5B041] text-[#F5B041]'
                  : 'text-[#D0D3D6]'
              }`}
            />
          </button>
        ))}
      </div>
    );
  }

  if (field.type === 'select') {
    if (!value) return null;
    const opt = field.options?.find((o) => o.id === value);
    if (!opt) return <span className="text-[13px] text-[#1F2329] truncate">{String(value)}</span>;
    return <SelectTag option={opt} />;
  }

  if (field.type === 'multiSelect') {
    const ids = Array.isArray(value) ? (value as string[]) : [];
    if (ids.length === 0) return null;
    return (
      <div className={`flex items-center gap-1 overflow-hidden ${compact ? 'flex-nowrap' : 'flex-wrap'}`}>
        {ids.map((id) => {
          const opt = field.options?.find((o) => o.id === id);
          if (!opt) return null;
          return <SelectTag key={id} option={opt} />;
        })}
      </div>
    );
  }

  if (field.type === 'relation') {
    const ids = Array.isArray(value) ? (value as string[]) : [];
    if (ids.length === 0) return null;
    const targetTable = allTables?.find((t) => t.id === field.relationTableId);
    const primary = targetTable
      ? targetTable.fields.find((f) => f.isPrimary) ?? targetTable.fields[0]
      : undefined;
    return (
      <div className={`flex items-center gap-1 overflow-hidden ${compact ? 'flex-nowrap' : 'flex-wrap'}`}>
        {ids.map((id) => {
          const rec = targetTable?.records.find((r) => r.id === id);
          const label = rec && primary ? String(rec.values[primary.id] || '无标题') : id;
          return (
            <span
              key={id}
              className="inline-flex items-center px-2 py-[2px] rounded bg-[#F0F1F3] text-[#1F2329] text-[12px] leading-[18px] truncate max-w-[150px]"
            >
              {label}
            </span>
          );
        })}
      </div>
    );
  }

  if (field.type === 'lookup') {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number' || (field.numberFormat && !Number.isNaN(Number(value)))) {
      const num = Number(value);
      let formatted = num.toLocaleString('zh-CN');
      if (field.numberFormat === 'currency') formatted = `¥${formatted}`;
      if (field.numberFormat === 'percent') formatted = `${formatted}%`;
      return (
        <span className="w-full text-right font-mono text-[12.5px] text-[#646A73] tabular-nums truncate">
          {formatted}
        </span>
      );
    }
    return <span className="text-[12.5px] text-[#646A73] truncate">{String(value)}</span>;
  }

  if (field.type === 'formula') {
    const str = value !== null && value !== undefined ? String(value) : '';
    const isErr = str.startsWith('#ERR');
    if (isErr) {
      return (
        <span className="text-[12px] text-[#C02E2E] font-mono truncate" title={str}>
          {str}
        </span>
      );
    }
    if (typeof value === 'number') {
      let formatted = value.toLocaleString('zh-CN');
      if (field.numberFormat === 'currency') formatted = `¥${formatted}`;
      if (field.numberFormat === 'percent') formatted = `${formatted}%`;
      return (
        <span className="w-full text-right font-mono text-[12.5px] text-[#245BDB] font-medium tabular-nums truncate">
          {formatted}
        </span>
      );
    }
    return <span className="text-[12.5px] text-[#245BDB] truncate">{str}</span>;
  }

  if (field.type === 'ai') {
    const text = value !== null && value !== undefined ? String(value) : '';
    return (
      <div className="flex items-center justify-between gap-1.5 w-full min-w-0 group/ai">
        {aiLoading ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#3370FF]">
            <Loader2 className="w-3 h-3 animate-spin" />
            生成中…
          </span>
        ) : text ? (
          <span className="text-[12.5px] text-[#1F2329] truncate flex-1">{text}</span>
        ) : (
          <span className="text-[12px] text-[#8F959E] truncate flex-1">未生成</span>
        )}
        {onTriggerAI && !aiLoading && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTriggerAI();
            }}
            title={text ? '重新生成' : 'AI 生成'}
            className="opacity-0 group-hover/ai:opacity-100 shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#EBF2FF] text-[#245BDB] hover:bg-[#3370FF] hover:text-white text-[11px] font-medium transition-all"
          >
            <Sparkles className="w-2.5 h-2.5" />
            {text ? '重写' : '生成'}
          </button>
        )}
      </div>
    );
  }

  if (field.type === 'owner') {
    if (!value) return null;
    const member = members.find((m) => m.id === value);
    if (!member) return null;
    return (
      <div className="inline-flex items-center gap-1.5 min-w-0">
        <MemberAvatar member={member} size="sm" />
        <span className="text-[13px] text-[#1F2329] truncate">{member.name}</span>
      </div>
    );
  }

  if (field.type === 'number') {
    if (value === null || value === undefined || value === '') return null;
    const num = Number(value);
    if (Number.isNaN(num)) return <span className="text-[13px]">{String(value)}</span>;
    let formatted = num.toLocaleString('zh-CN');
    if (field.numberFormat === 'currency') formatted = `¥${formatted}`;
    if (field.numberFormat === 'percent') formatted = `${formatted}%`;
    return (
      <span className="w-full text-right font-mono text-[13px] text-[#1F2329] tabular-nums truncate">
        {formatted}
      </span>
    );
  }

  if (field.type === 'progress') {
    const pct = Math.max(0, Math.min(100, Number(value) || 0));
    const barColor =
      pct >= 100 ? 'bg-[#1FA862]' : pct >= 60 ? 'bg-[#3370FF]' : pct >= 30 ? 'bg-[#F08C00]' : 'bg-[#86909C]';
    return (
      <div className="flex items-center gap-2 w-full">
        <div className="flex-1 h-1.5 rounded-full bg-[#EBEDF0] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-150 ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="w-9 text-right font-mono text-[12px] text-[#646A73] tabular-nums shrink-0">
          {pct}%
        </span>
      </div>
    );
  }

  if (field.type === 'date') {
    if (!value) return null;
    return (
      <span className="font-mono text-[12.5px] text-[#1F2329] tabular-nums truncate">
        {String(value).replace(/-/g, '/')}
      </span>
    );
  }

  if (field.type === 'dateRange') {
    if (!isDateRange(value) || (!value.start && !value.end)) return null;
    return (
      <span className="font-mono text-[12px] text-[#1F2329] tabular-nums truncate">
        {formatShortDate(value.start)} – {formatShortDate(value.end)}
      </span>
    );
  }

  if (field.type === 'url') {
    if (!value || typeof value !== 'string') return null;
    const safeUrl = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    const display = value.replace(/^https?:\/\//, '');
    return (
      <a
        href={safeUrl}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1 text-[13px] text-[#3370FF] hover:underline truncate max-w-full"
      >
        <span className="truncate">{display}</span>
        <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
      </a>
    );
  }

  if (field.type === 'email') {
    if (!value || typeof value !== 'string') return null;
    const safeMail = value.trim();
    return (
      <a
        href={`mailto:${encodeURIComponent(safeMail)}`}
        onClick={(e) => e.stopPropagation()}
        className="text-[13px] text-[#3370FF] hover:underline truncate max-w-full"
      >
        {safeMail}
      </a>
    );
  }

  if (field.type === 'phone') {
    if (!value || typeof value !== 'string') return null;
    const safeTel = value.replace(/[^\d+\-() ]/g, '');
    return (
      <a
        href={`tel:${safeTel}`}
        onClick={(e) => e.stopPropagation()}
        className="font-mono text-[12.5px] text-[#1F2329] hover:text-[#3370FF] tabular-nums truncate"
      >
        {safeTel}
      </a>
    );
  }

  if (field.type === 'autoNumber') {
    if (value === null || value === undefined || value === '') return null;
    return (
      <span className="font-mono text-[12px] text-[#646A73] tabular-nums">
        #{String(value).padStart(3, '0')}
      </span>
    );
  }

  if (field.type === 'createdAt' || field.type === 'updatedAt') {
    if (!value) return null;
    return (
      <span className="font-mono text-[12px] text-[#8F959E] tabular-nums truncate">
        {formatDateTime(String(value))}
      </span>
    );
  }

  if (field.type === 'attachment') {
    const items = isAttachmentList(value) ? value : [];
    if (items.length === 0) return null;
    return (
      <div className="flex items-center gap-1 overflow-hidden">
        {items.slice(0, 3).map((att) => (
          <a
            key={att.id}
            href={att.url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={`查看/下载 ${att.name}`}
            className="shrink-0"
          >
            <AttachmentThumb item={att} size="sm" />
          </a>
        ))}
        {items.length > 3 && (
          <span className="text-[11px] text-[#8F959E] font-mono">+{items.length - 3}</span>
        )}
      </div>
    );
  }

  if (field.type === 'longText') {
    const str = value !== null && value !== undefined ? String(value) : '';
    return (
      <span className="text-[13px] text-[#1F2329] truncate">
        {str.replace(/\n+/g, ' ')}
      </span>
    );
  }

  return (
    <span
      className={`text-[13px] text-[#1F2329] truncate ${
        field.isPrimary ? 'font-medium' : 'font-normal'
      }`}
    >
      {value !== null && value !== undefined ? String(value) : ''}
    </span>
  );
}

interface CellEditorProps {
  field: FieldSchema;
  value: CellValue;
  members: TeamMember[];
  allTables?: DataTable[];
  onChange: (nextVal: CellValue) => void;
  onAddOption?: (fieldId: string, option: SelectOption) => void;
  onClose: () => void;
}

export function CellEditor({
  field,
  value,
  members,
  allTables,
  onChange,
  onAddOption,
  onClose,
}: CellEditorProps) {
  const [draft, setDraft] = useState<string>(() => {
    if (value === null || value === undefined) return '';
    return String(value);
  });
  const [newOptText, setNewOptText] = useState('');
  const [relSearch, setRelSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (field.type === 'longText') {
      textareaRef.current?.focus();
    } else {
      inputRef.current?.focus();
      if (
        field.type === 'text' ||
        field.type === 'number' ||
        field.type === 'url' ||
        field.type === 'email' ||
        field.type === 'phone' ||
        field.type === 'ai'
      ) {
        inputRef.current?.select();
      }
    }
  }, [field.type]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        if (
          field.type === 'text' ||
          field.type === 'url' ||
          field.type === 'email' ||
          field.type === 'phone' ||
          field.type === 'longText' ||
          field.type === 'ai'
        ) {
          onChange(draft);
        } else if (field.type === 'number') {
          onChange(draft.trim() === '' ? null : Number(draft));
        }
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [draft, field.type, onChange, onClose]);

  if (
    field.type === 'text' ||
    field.type === 'url' ||
    field.type === 'email' ||
    field.type === 'phone' ||
    field.type === 'number' ||
    field.type === 'ai'
  ) {
    return (
      <div ref={popRef} className="w-full h-full flex items-center px-2 bg-white">
        <input
          ref={inputRef}
          type={
            field.type === 'number'
              ? 'number'
              : field.type === 'email'
                ? 'email'
                : 'text'
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (field.type === 'number') {
                onChange(draft.trim() === '' ? null : Number(draft));
              } else {
                onChange(draft);
              }
              onClose();
            }
          }}
          placeholder={field.type === 'url' ? 'https://...' : '输入内容...'}
          className={`w-full h-full bg-transparent text-[13px] text-[#1F2329] outline-none ${
            field.type === 'number' ? 'text-right font-mono tabular-nums' : ''
          }`}
        />
      </div>
    );
  }

  if (field.type === 'longText') {
    return (
      <div
        ref={popRef}
        className="absolute left-0 top-0 z-50 w-80 bg-white border border-[#3370FF] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.16)] p-2.5 animate-fade-in-scale"
      >
        <textarea
          ref={textareaRef}
          rows={5}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="输入多行内容（详情抽屉中支持 Markdown 渲染）..."
          className="w-full text-[13px] leading-relaxed text-[#1F2329] bg-transparent outline-none resize-y"
        />
        <div className="flex items-center justify-between pt-2 border-t border-[#EBEDF0]">
          <span className="text-[11px] text-[#8F959E]">支持 **加粗** / - 列表 / `代码`</span>
          <button
            type="button"
            onClick={() => {
              onChange(draft);
              onClose();
            }}
            className="px-3 py-1 rounded bg-[#3370FF] text-white text-[12px] font-medium hover:bg-[#245BDB]"
          >
            保存
          </button>
        </div>
      </div>
    );
  }

  if (field.type === 'relation') {
    const targetTable = allTables?.find((t) => t.id === field.relationTableId);
    const primary = targetTable
      ? targetTable.fields.find((f) => f.isPrimary) ?? targetTable.fields[0]
      : undefined;
    const selectedIds = Array.isArray(value) ? (value as string[]) : [];
    const q = relSearch.trim().toLowerCase();
    const candidates = (targetTable?.records ?? []).filter((r) => {
      if (!q) return true;
      const title = primary ? String(r.values[primary.id] ?? '').toLowerCase() : '';
      return title.includes(q);
    });

    const toggleRel = (recId: string) => {
      const next = selectedIds.includes(recId)
        ? selectedIds.filter((id) => id !== recId)
        : [...selectedIds, recId];
      onChange(next);
    };

    return (
      <div
        ref={popRef}
        className="absolute left-0 top-[calc(100%+2px)] z-50 w-72 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_8px_24px_rgba(31,35,41,0.14)] p-2 animate-fade-in-scale"
      >
        <div className="text-[11.5px] font-medium text-[#646A73] px-1 mb-1.5">
          关联「{targetTable?.name ?? '未绑定目标表'}」记录
        </div>
        <div className="relative mb-2">
          <Search className="w-3.5 h-3.5 text-[#8F959E] absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            ref={inputRef}
            type="text"
            value={relSearch}
            onChange={(e) => setRelSearch(e.target.value)}
            placeholder="搜索目标记录..."
            className="w-full pl-7 pr-2 py-1 text-[12.5px] rounded bg-[#F5F6F7] focus:bg-white border border-transparent focus:border-[#3370FF] outline-none"
          />
        </div>
        <div className="max-h-52 overflow-y-auto space-y-0.5">
          {candidates.map((rec) => {
            const label = primary ? String(rec.values[primary.id] || '无标题记录') : rec.id;
            const checked = selectedIds.includes(rec.id);
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => toggleRel(rec.id)}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[#F5F6F7] text-left text-[12.5px]"
              >
                <span className="truncate text-[#1F2329]">{label}</span>
                {checked && <Check className="w-3.5 h-3.5 text-[#3370FF] shrink-0" />}
              </button>
            );
          })}
          {candidates.length === 0 && (
            <div className="py-3 text-center text-[12px] text-[#8F959E]">
              没有匹配的记录
            </div>
          )}
        </div>
      </div>
    );
  }

  if (field.type === 'date') {
    return (
      <div ref={popRef} className="w-full h-full flex items-center px-2 bg-white">
        <input
          ref={inputRef}
          type="date"
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => {
            onChange(e.target.value || null);
            onClose();
          }}
          className="w-full text-[12.5px] font-mono text-[#1F2329] bg-transparent outline-none"
        />
      </div>
    );
  }

  if (field.type === 'progress') {
    const current = Math.max(0, Math.min(100, Number(value) || 0));
    return (
      <div ref={popRef} className="w-full h-full flex items-center gap-2 px-2.5 bg-white">
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={current}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 accent-[#3370FF] cursor-pointer h-1.5"
        />
        <span className="w-9 text-right font-mono text-[12px] text-[#1F2329] tabular-nums">
          {current}%
        </span>
      </div>
    );
  }

  if (field.type === 'rating') {
    const score = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
    return (
      <div ref={popRef} className="w-full h-full flex items-center gap-1 px-2.5 bg-white">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              onChange(n === score ? 0 : n);
              onClose();
            }}
            className="hover:scale-110 transition-transform"
          >
            <Star
              className={`w-4 h-4 ${
                n <= score ? 'fill-[#F5B041] text-[#F5B041]' : 'text-[#D0D3D6]'
              }`}
            />
          </button>
        ))}
      </div>
    );
  }

  if (field.type === 'select' || field.type === 'multiSelect') {
    const isMulti = field.type === 'multiSelect';
    const selectedIds = isMulti
      ? Array.isArray(value)
        ? (value as string[])
        : []
      : value
        ? [String(value)]
        : [];
    const options = field.options ?? [];

    const handlePick = (optId: string) => {
      if (isMulti) {
        const next = selectedIds.includes(optId)
          ? selectedIds.filter((id) => id !== optId)
          : [...selectedIds, optId];
        onChange(next);
      } else {
        onChange(optId === value ? null : optId);
        onClose();
      }
    };

    const handleCreateOption = () => {
      const label = newOptText.trim();
      if (!label || !onAddOption) return;
      const color: OptionColorKey =
        OPTION_COLOR_KEYS[options.length % OPTION_COLOR_KEYS.length];
      const newOpt: SelectOption = { id: uid('opt'), label, color };
      onAddOption(field.id, newOpt);
      if (isMulti) {
        onChange([...selectedIds, newOpt.id]);
      } else {
        onChange(newOpt.id);
        onClose();
      }
      setNewOptText('');
    };

    return (
      <div
        ref={popRef}
        className="absolute left-0 top-[calc(100%+2px)] z-50 w-56 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_6px_20px_rgba(31,35,41,0.12)] p-1.5 animate-fade-in-scale"
      >
        <div className="max-h-52 overflow-y-auto space-y-0.5">
          {options.map((opt) => {
            const checked = selectedIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handlePick(opt.id)}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[#F5F6F7] transition-colors text-left"
              >
                <SelectTag option={opt} />
                {checked && <Check className="w-3.5 h-3.5 text-[#3370FF] shrink-0" />}
              </button>
            );
          })}
          {options.length === 0 && (
            <div className="px-2 py-2 text-xs text-[#8F959E]">暂无选项</div>
          )}
        </div>

        {onAddOption && (
          <div className="mt-1.5 pt-1.5 border-t border-[#EBEDF0] flex items-center gap-1">
            <input
              ref={inputRef}
              type="text"
              value={newOptText}
              onChange={(e) => setNewOptText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCreateOption();
                }
              }}
              placeholder="新增选项..."
              className="flex-1 min-w-0 px-2 py-1 text-[12px] rounded bg-[#F5F6F7] focus:bg-white border border-transparent focus:border-[#3370FF] outline-none"
            />
            <button
              type="button"
              onClick={handleCreateOption}
              className="p-1 rounded bg-[#3370FF] text-white hover:bg-[#245BDB] transition-colors shrink-0"
              aria-label="添加选项"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {!isMulti && selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              onClose();
            }}
            className="mt-1 w-full px-2 py-1 text-[12px] text-[#646A73] hover:bg-[#F5F6F7] rounded-md text-left"
          >
            清空当前选项
          </button>
        )}
      </div>
    );
  }

  if (field.type === 'owner') {
    return (
      <div
        ref={popRef}
        className="absolute left-0 top-[calc(100%+2px)] z-50 w-52 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_6px_20px_rgba(31,35,41,0.12)] p-1.5 animate-fade-in-scale"
      >
        <div className="space-y-0.5 max-h-56 overflow-y-auto">
          {members.map((m) => {
            const active = value === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onChange(active ? null : m.id);
                  onClose();
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[#F5F6F7] transition-colors text-left"
              >
                <MemberAvatar member={m} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] text-[#1F2329] truncate">{m.name}</div>
                  <div className="text-[11px] text-[#8F959E] truncate">{m.role}</div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-[#3370FF] shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (field.type === 'dateRange') {
    const range = isDateRange(value) ? value : { start: '', end: '' };
    return (
      <div
        ref={popRef}
        className="absolute left-0 top-[calc(100%+2px)] z-50 w-64 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_6px_20px_rgba(31,35,41,0.12)] p-3 space-y-2.5 animate-fade-in-scale"
      >
        <div>
          <label className="block text-[11px] text-[#646A73] mb-1">开始日期</label>
          <input
            type="date"
            value={range.start}
            onChange={(e) => {
              const nextStart = e.target.value;
              const nextEnd =
                range.end && nextStart > range.end ? nextStart : range.end || nextStart;
              onChange({ start: nextStart, end: nextEnd });
            }}
            className="w-full px-2 py-1.5 text-[12.5px] font-mono border border-[#DEE0E3] rounded-md focus:border-[#3370FF] outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#646A73] mb-1">结束日期</label>
          <input
            type="date"
            value={range.end}
            onChange={(e) => {
              const nextEnd = e.target.value;
              const nextStart =
                range.start && nextEnd < range.start ? nextEnd : range.start || nextEnd;
              onChange({ start: nextStart, end: nextEnd });
            }}
            className="w-full px-2 py-1.5 text-[12.5px] font-mono border border-[#DEE0E3] rounded-md focus:border-[#3370FF] outline-none"
          />
        </div>
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() => {
              onChange(null);
              onClose();
            }}
            className="text-[12px] text-[#646A73] hover:text-[#1F2329]"
          >
            清空
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-md bg-[#3370FF] text-white text-[12px] font-medium hover:bg-[#245BDB]"
          >
            确定
          </button>
        </div>
      </div>
    );
  }

  if (field.type === 'attachment') {
    const items = isAttachmentList(value) ? value : [];
    const togglePreset = (preset: AttachmentValue) => {
      const exists = items.some((a) => a.id === preset.id);
      const next = exists
        ? items.filter((a) => a.id !== preset.id)
        : [...items, preset];
      onChange(next);
    };

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setUploading(true);
      setUploadError('');
      try {
        const uploaded = await uploadFileApi(file);
        onChange([...items, uploaded]);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : '上传失败');
      } finally {
        setUploading(false);
        e.target.value = '';
      }
    };

    const removeItem = (id: string) => {
      onChange(items.filter((a) => a.id !== id));
    };

    return (
      <div
        ref={popRef}
        className="absolute right-0 top-[calc(100%+2px)] z-50 w-80 bg-white border border-[#DEE0E3] rounded-lg shadow-[0_6px_20px_rgba(31,35,41,0.12)] p-3 space-y-2.5 animate-fade-in-scale"
      >
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-medium text-[#1F2329]">
            上传文件 / 选择封面
          </div>
          <label className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#EBF2FF] text-[#245BDB] hover:bg-[#3370FF] hover:text-white text-[11.5px] font-medium cursor-pointer transition-colors">
            {uploading ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                上传中…
              </>
            ) : (
              <>
                <Upload className="w-3 h-3" />
                本地上传
              </>
            )}
            <input
              type="file"
              disabled={uploading}
              onChange={handleUpload}
              className="hidden"
            />
          </label>
        </div>

        {uploadError && (
          <div className="text-[11.5px] text-[#C02E2E] bg-[#FEECEC] px-2 py-1.5 rounded">
            {uploadError}
          </div>
        )}

        {items.length > 0 && (
          <div className="space-y-1 max-h-28 overflow-y-auto border-b border-[#EBEDF0] pb-2">
            {items.map((att) => (
              <div
                key={att.id}
                className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#F7F8FA] text-[12px]"
              >
                <a
                  href={att.url}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-[#3370FF] hover:underline flex-1"
                >
                  {att.name}
                </a>
                <button
                  type="button"
                  onClick={() => removeItem(att.id)}
                  className="text-[#8F959E] hover:text-[#C02E2E]"
                  aria-label="移除附件"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="text-[11px] text-[#8F959E]">内置预设封面</div>
        <div className="grid grid-cols-2 gap-2">
          {PRESET_ATTACHMENTS.map((preset) => {
            const active = items.some((a) => a.id === preset.id);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => togglePreset(preset)}
                className={`relative rounded-md overflow-hidden border text-left transition-colors ${
                  active
                    ? 'border-[#3370FF] ring-2 ring-[#3370FF]/20'
                    : 'border-[#DEE0E3] hover:border-[#8F959E]'
                }`}
              >
                <div className="aspect-[4/3] w-full">
                  <AttachmentThumb item={preset} size="cover" />
                </div>
                <div className="px-1.5 py-1 text-[10.5px] text-[#646A73] truncate bg-white">
                  {preset.name}
                </div>
                {active && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#3370FF] text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between pt-1">
          <span className="text-[10.5px] text-[#8F959E]">支持图片/PDF/文档/ZIP (≤10MB)</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-md bg-[#3370FF] text-white text-[12px] font-medium hover:bg-[#245BDB]"
          >
            完成
          </button>
        </div>
      </div>
    );
  }

  return null;
}
