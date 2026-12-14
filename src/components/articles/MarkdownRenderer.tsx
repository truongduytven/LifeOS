'use client';

import React from 'react';

export interface MarkdownRendererProps {
  content: string;
  headingColor?: string;
  accentColor?: string;
  isDarkTheme?: boolean;
}

export function renderInlineMarkdown(
  text: string,
  accentColor?: string,
  isDarkTheme?: boolean
): React.ReactNode[] {
  const tokenRegex =
    /(\*\*\*[^*]+?\*\*\*|\*\*[^*]+?\*\*|__[^_]+?__|~~[^~]+?~~|`[^`]+?`|\[[^\]]+\]\([^)]+\)|(?<!\*)\*(?!\s)[^*]+?(?<!\s)\*(?!\*))/g;

  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      return (
        <strong key={idx} className="font-bold italic">
          {part.slice(3, -3)}
        </strong>
      );
    }

    if (
      ((part.startsWith('**') && part.endsWith('**')) ||
        (part.startsWith('__') && part.endsWith('__'))) &&
      part.length > 4
    ) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return (
        <del key={idx} className="line-through opacity-75">
          {part.slice(2, -2)}
        </del>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className={`px-1.5 py-0.5 rounded font-mono text-[0.88em] ${
            isDarkTheme
              ? 'bg-white/10 text-sky-300'
              : 'bg-slate-900/8 text-[#1E5AA8]'
          }`}
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2].trim();
      const isSafe =
        href.startsWith('http://') ||
        href.startsWith('https://') ||
        (href.startsWith('/') && !href.startsWith('//'));
      if (isSafe) {
        return (
          <a
            key={idx}
            href={href}
            target={href.startsWith('/') ? undefined : '_blank'}
            rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}
            className="underline font-medium hover:opacity-80 transition-opacity"
            style={accentColor ? { color: accentColor } : undefined}
          >
            {label}
          </a>
        );
      }
      return label;
    }

    return part;
  });
}

type Block =
  | { type: 'code'; lang: string; content: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: { num: number; text: string }[] }
  | { type: 'paragraph'; lines: string[] };

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading (# to ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: { num: number; text: string }[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^(\d+)[.)]\s+(.*)$/);
        if (m) {
          items.push({ num: Number(m[1]), text: m[2] });
        }
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph: gather consecutive plain lines until blank line or block starter
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        /^(\*{3,}|-{3,}|_{3,})$/.test(cur) ||
        /^#{1,4}\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+[.)]\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  return blocks;
}

export default function MarkdownRenderer({
  content,
  headingColor,
  accentColor,
  isDarkTheme = false,
}: MarkdownRendererProps) {
  if (!content || !content.trim()) {
    return <p className="italic opacity-60">Chưa có nội dung cho bài viết này.</p>;
  }

  const blocks = parseBlocks(content);
  const headingStyle = headingColor ? { color: headingColor } : undefined;
  const headingFallbackClass = headingColor ? '' : 'text-[#1E5AA8] dark:text-sky-300';

  return (
    <div className="space-y-5 min-w-0 break-words">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'code':
            return (
              <pre
                key={idx}
                className={`p-4 rounded-xl overflow-x-auto text-sm font-mono leading-relaxed border ${
                  isDarkTheme
                    ? 'bg-black/40 border-white/10 text-slate-200'
                    : 'bg-slate-900/5 border-slate-900/10 text-slate-800'
                }`}
              >
                <code>{block.content}</code>
              </pre>
            );

          case 'hr':
            return (
              <hr
                key={idx}
                className="my-6 border-t opacity-20"
                style={{ borderColor: 'currentColor' }}
              />
            );

          case 'heading': {
            const inner = renderInlineMarkdown(block.text, accentColor, isDarkTheme);
            if (block.level === 1) {
              return (
                <h1
                  key={idx}
                  className={`text-2xl sm:text-3xl font-bold mt-8 mb-3 ${headingFallbackClass}`}
                  style={headingStyle}
                >
                  {inner}
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2
                  key={idx}
                  className={`text-xl sm:text-2xl font-bold mt-7 mb-2.5 ${headingFallbackClass}`}
                  style={headingStyle}
                >
                  {inner}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3
                  key={idx}
                  className={`text-lg sm:text-xl font-bold mt-6 mb-2 ${headingFallbackClass}`}
                  style={headingStyle}
                >
                  {inner}
                </h3>
              );
            }
            return (
              <h4
                key={idx}
                className={`text-base sm:text-lg font-semibold mt-5 mb-1.5 ${headingFallbackClass}`}
                style={headingStyle}
              >
                {inner}
              </h4>
            );
          }

          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="border-l-4 pl-4 py-1.5 italic my-4 opacity-90 space-y-1 rounded-r-xl"
                style={{
                  borderColor: '#F58220',
                  backgroundColor: isDarkTheme
                    ? 'rgba(255, 255, 255, 0.04)'
                    : 'rgba(15, 23, 42, 0.03)',
                }}
              >
                {block.lines.map((line, lIdx) => (
                  <p key={lIdx}>{renderInlineMarkdown(line, accentColor, isDarkTheme)}</p>
                ))}
              </blockquote>
            );

          case 'ul':
            return (
              <ul key={idx} className="list-disc pl-6 space-y-2 leading-relaxed">
                {block.items.map((item, iIdx) => (
                  <li key={iIdx} className="pl-1">
                    {renderInlineMarkdown(item, accentColor, isDarkTheme)}
                  </li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol
                key={idx}
                start={block.items[0]?.num ?? 1}
                className="list-decimal pl-6 space-y-2 leading-relaxed"
              >
                {block.items.map((item, iIdx) => (
                  <li key={iIdx} value={item.num} className="pl-1">
                    {renderInlineMarkdown(item.text, accentColor, isDarkTheme)}
                  </li>
                ))}
              </ol>
            );

          case 'paragraph':
            return (
              <p key={idx} className="leading-relaxed">
                {block.lines.map((line, lIdx) => (
                  <React.Fragment key={lIdx}>
                    {lIdx > 0 && <br />}
                    {renderInlineMarkdown(line, accentColor, isDarkTheme)}
                  </React.Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
