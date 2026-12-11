import React from 'react';
import { Link } from 'react-router-dom';
import { InlineRun, parseRichTextBlocks } from '../../utils/richTextParser';

function renderRuns(runs: InlineRun[]) {
  return runs.map((run, idx) => {
    if (run.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-[var(--text)]">
          {run.text}
        </strong>
      );
    }
    if (run.type === 'italic') {
      return (
        <em key={idx} className="italic">
          {run.text}
        </em>
      );
    }
    if (run.type === 'link') {
      if (run.href.startsWith('/')) {
        return (
          <Link key={idx} to={run.href} className="font-semibold text-[var(--primary)] underline underline-offset-2">
            {run.label}
          </Link>
        );
      }
      return (
        <a
          key={idx}
          href={run.href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[var(--primary)] underline underline-offset-2"
        >
          {run.label}
        </a>
      );
    }
    return <React.Fragment key={idx}>{run.text}</React.Fragment>;
  });
}

export function SafeRichText({
  content,
  className = '',
}: {
  content: string;
  className?: string;
}) {
  const blocks = React.useMemo(() => parseRichTextBlocks(content), [content]);

  return (
    <div className={`space-y-3.5 text-sm leading-relaxed text-[var(--text-muted)] ${className}`}>
      {blocks.map((block, idx) => {
        if (block.type === 'h1') {
          return (
            <h1 key={idx} className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)] tracking-tight pt-1">
              {renderRuns(block.runs)}
            </h1>
          );
        }
        if (block.type === 'h2') {
          return (
            <h2 key={idx} className="text-lg sm:text-xl font-display font-bold text-[var(--text)] pt-3">
              {renderRuns(block.runs)}
            </h2>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc pl-5 space-y-1.5">
              {block.items.map((itemRuns, itemIdx) => (
                <li key={itemIdx}>{renderRuns(itemRuns)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'hr') {
          return <hr key={idx} className="border-[var(--border)] my-4" />;
        }
        return <p key={idx}>{renderRuns(block.runs)}</p>;
      })}
    </div>
  );
}
