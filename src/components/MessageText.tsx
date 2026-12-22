import React from 'react';

interface MessageTextProps {
  text: string;
}

// Lightweight safe inline markdown renderer (bold, inline code, links, lists, paragraphs)
function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-zinc-950 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-[0.9em] font-mono text-zinc-900 dark:text-zinc-100"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (m) {
        parts.push(
          <a
            key={`${keyPrefix}-a-${idx}`}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-teal-600 dark:text-teal-400 underline underline-offset-2 hover:text-teal-700 dark:hover:text-teal-300"
          >
            {m[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = match.index + token.length;
    idx++;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

export const MessageText: React.FC<MessageTextProps> = ({ text }) => {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let blockIdx = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${blockIdx++}`} className="my-1.5 ml-5 list-disc space-y-1">
          {listItems.map((item, i) => (
            <li key={`li-${blockIdx}-${i}`} className="leading-relaxed">
              {renderInline(item, `li-${blockIdx}-${i}`)}
            </li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*•]\s+/, ''));
    } else if (/^#{1,3}\s+/.test(trimmed)) {
      flushList();
      const content = trimmed.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <p key={`h-${blockIdx++}`} className="font-semibold text-zinc-950 dark:text-white mt-2 mb-1">
          {renderInline(content, `h-${blockIdx}`)}
        </p>
      );
    } else {
      flushList();
      blocks.push(
        <p key={`p-${blockIdx++}`} className="leading-[1.68]">
          {renderInline(rawLine, `p-${blockIdx}`)}
        </p>
      );
    }
  }
  flushList();

  return <div className="space-y-2 text-[15px]">{blocks}</div>;
};
