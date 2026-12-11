import React, { useRef, useState } from 'react';
import { Bold, Eye, Heading1, Heading2, Italic, Link2, List, PenLine } from 'lucide-react';
import { SafeRichText } from './SafeRichText';

interface RichTextEditorProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (next: string) => void;
  rows?: number;
  placeholder?: string;
}

export function RichTextEditor({
  id,
  label,
  value,
  onChange,
  rows = 10,
  placeholder = '# Heading\n\nWrite content using **bold**, *italic*, - lists, or [links](/services)...',
}: RichTextEditorProps) {
  const [preview, setPreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const insertSnippet = (before: string, after = '', fallback = 'text') => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${before}${fallback}${after}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    setTimeout(() => {
      el.focus();
      const cursorPos = start + before.length + selected.length + after.length;
      el.setSelectionRange(cursorPos, cursorPos);
    }, 0);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {label && (
          <label htmlFor={id} className="text-xs font-semibold text-[var(--text)]">
            {label}
          </label>
        )}
        <div className="flex items-center gap-1 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] p-0.5">
          <button
            type="button"
            onClick={() => setPreview(false)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
              !preview ? 'bg-[var(--primary)] text-[var(--primary-fg)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <PenLine className="w-3 h-3" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => setPreview(true)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
              preview ? 'bg-[var(--primary)] text-[var(--primary-fg)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {!preview ? (
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="flex flex-wrap items-center gap-1 px-2.5 py-1.5 border-b border-[var(--border)] bg-[var(--card)]">
            {[
              { title: 'Heading 1', icon: Heading1, action: () => insertSnippet('\n# ', '', 'Section Title') },
              { title: 'Heading 2', icon: Heading2, action: () => insertSnippet('\n## ', '', 'Subsection') },
              { title: 'Bold', icon: Bold, action: () => insertSnippet('**', '**', 'bold text') },
              { title: 'Italic', icon: Italic, action: () => insertSnippet('*', '*', 'italic text') },
              { title: 'Bullet List', icon: List, action: () => insertSnippet('\n- ', '', 'List item') },
              { title: 'Link', icon: Link2, action: () => insertSnippet('[', '](/services)', 'View Services') },
            ].map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.title}
                  type="button"
                  title={btn.title}
                  onClick={btn.action}
                  className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--card-hover)] cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
            <span className="ml-auto text-[11px] text-[var(--text-muted)]">Safe structured formatting</span>
          </div>
          <textarea
            ref={textareaRef}
            id={id}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full px-3 py-2.5 text-sm font-mono bg-transparent text-[var(--text)] focus:outline-none resize-y"
          />
        </div>
      ) : (
        <div className="p-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] min-h-[180px]">
          <SafeRichText content={value} />
        </div>
      )}
    </div>
  );
}
