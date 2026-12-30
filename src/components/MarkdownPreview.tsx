import React from 'react';

interface MarkdownPreviewProps {
  content: string;
  className?: string;
  onToggleTask?: (lineIndex: number, nextChecked: boolean) => void;
}

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+|\/api\/uploads\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-[#1F2329]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1 py-0.5 rounded bg-[#F2F3F5] font-mono text-[12px] text-[#C02E2E]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/api\/uploads\/[^\s)]+)\)$/);
      if (m) {
        parts.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[#3370FF] hover:underline"
          >
            {m[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarkdownPreview({ content, className = '', onToggleTask }: MarkdownPreviewProps) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      blocks.push(<div key={idx} className="h-2" />);
      return;
    }

    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/api\/uploads\/[^\s)]+)\)$/);
    if (imgMatch) {
      blocks.push(
        <img
          key={idx}
          src={imgMatch[2]}
          alt={imgMatch[1] || '图片'}
          className="max-w-full rounded-md border border-[#EBEDF0] my-1.5"
        />
      );
      return;
    }

    const taskMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      const checked = taskMatch[1].toLowerCase() === 'x';
      blocks.push(
        <label
          key={idx}
          onClick={(e) => e.stopPropagation()}
          className={`flex items-start gap-2 text-[13px] leading-relaxed ${
            onToggleTask ? 'cursor-pointer' : ''
          }`}
        >
          <input
            type="checkbox"
            checked={checked}
            disabled={!onToggleTask}
            onChange={(e) => onToggleTask?.(idx, e.target.checked)}
            className="mt-1 w-3.5 h-3.5 accent-[#3370FF] rounded shrink-0 cursor-pointer"
          />
          <span className={checked ? 'line-through text-[#8F959E]' : 'text-[#1F2329]'}>
            {renderInline(taskMatch[2])}
          </span>
        </label>
      );
      return;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={idx} className="text-[13.5px] font-semibold text-[#1F2329] mt-1">
          {renderInline(trimmed.slice(4))}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3 key={idx} className="text-[14.5px] font-semibold text-[#1F2329] mt-1.5">
          {renderInline(trimmed.slice(3))}
        </h3>
      );
    } else if (trimmed.startsWith('# ')) {
      blocks.push(
        <h2 key={idx} className="text-[15.5px] font-semibold text-[#1F2329] mt-1.5">
          {renderInline(trimmed.slice(2))}
        </h2>
      );
    } else if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={idx}
          className="pl-3 border-l-2 border-[#3370FF] text-[12.5px] text-[#646A73] italic"
        >
          {renderInline(trimmed.slice(2))}
        </blockquote>
      );
    } else if (/^[-*]\s+/.test(trimmed)) {
      blocks.push(
        <div key={idx} className="flex items-start gap-2 text-[13px] text-[#1F2329]">
          <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#3370FF] shrink-0" />
          <span>{renderInline(trimmed.replace(/^[-*]\s+/, ''))}</span>
        </div>
      );
    } else if (/^\d+\.\s+/.test(trimmed)) {
      const m = trimmed.match(/^(\d+\.)\s+(.*)$/);
      blocks.push(
        <div key={idx} className="flex items-start gap-2 text-[13px] text-[#1F2329]">
          <span className="font-mono text-[12px] text-[#646A73] shrink-0 mt-0.5">{m?.[1]}</span>
          <span>{renderInline(m?.[2] ?? '')}</span>
        </div>
      );
    } else {
      blocks.push(
        <p key={idx} className="text-[13px] text-[#1F2329] leading-relaxed">
          {renderInline(trimmed)}
        </p>
      );
    }
  });

  return <div className={`space-y-1 ${className}`}>{blocks}</div>;
}
