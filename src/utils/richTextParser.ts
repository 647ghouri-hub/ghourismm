import { sanitizeHref } from './rbac';

export type InlineRun =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'link'; label: string; href: string };

export type RichBlock =
  | { type: 'h1'; runs: InlineRun[] }
  | { type: 'h2'; runs: InlineRun[] }
  | { type: 'p'; runs: InlineRun[] }
  | { type: 'ul'; items: InlineRun[][] }
  | { type: 'hr' };

export function parseInlineRuns(line: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ type: 'text', text: line.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ type: 'bold', text: token.slice(2, -2) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push({ type: 'italic', text: token.slice(1, -1) });
    } else if (token.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (m) {
        const safeHref = sanitizeHref(m[2]);
        if (safeHref) {
          runs.push({ type: 'link', label: m[1], href: safeHref });
        } else {
          runs.push({ type: 'text', text: m[1] });
        }
      } else {
        runs.push({ type: 'text', text: token });
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    runs.push({ type: 'text', text: line.slice(lastIndex) });
  }
  return runs.length > 0 ? runs : [{ type: 'text', text: '' }];
}

export function parseRichTextBlocks(source: string): RichBlock[] {
  const lines = (source || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: RichBlock[] = [];
  let listItems: InlineRun[][] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'ul', items: listItems });
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    if (trimmed === '---') {
      flushList();
      blocks.push({ type: 'hr' });
      continue;
    }
    if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
      flushList();
      const text = trimmed.replace(/^#{2,3}\s+/, '');
      blocks.push({ type: 'h2', runs: parseInlineRuns(text) });
      continue;
    }
    if (trimmed.startsWith('# ')) {
      flushList();
      blocks.push({ type: 'h1', runs: parseInlineRuns(trimmed.slice(2)) });
      continue;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listItems.push(parseInlineRuns(trimmed.slice(2).trim()));
      continue;
    }
    flushList();
    blocks.push({ type: 'p', runs: parseInlineRuns(trimmed) });
  }

  flushList();
  return blocks;
}

export function interpolateEmailTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return (template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v !== undefined && v !== null ? String(v) : `{{${key}}}`;
  });
}
