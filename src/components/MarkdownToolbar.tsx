import {
  Bold,
  CheckSquare,
  Code,
  FileCode2,
  FileDown,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Info,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table2,
  Video
} from 'lucide-react';

export type MarkdownAction =
  | 'bold'
  | 'italic'
  | 'code'
  | 'link'
  | 'h2'
  | 'h3'
  | 'ul'
  | 'ol'
  | 'checklist'
  | 'quote'
  | 'codeblock'
  | 'table'
  | 'hr';

export function applyMarkdownAction(
  el: HTMLTextAreaElement | null,
  value: string,
  onChange: (next: string) => void,
  action: MarkdownAction
) {
  if (!el) return;
  const start = el.selectionStart ?? value.length;
  const end = el.selectionEnd ?? value.length;
  const selected = value.slice(start, end);

  const setResult = (nextValue: string, selStart: number, selEnd: number) => {
    onChange(nextValue);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selStart, selEnd);
    });
  };

  // Inline wrappers
  if (action === 'bold' || action === 'italic' || action === 'code') {
    const marker = action === 'bold' ? '**' : action === 'italic' ? '*' : '`';
    const placeholder =
      action === 'bold' ? 'bold text' : action === 'italic' ? 'italic text' : 'code';
    const inner = selected || placeholder;
    const inserted = `${marker}${inner}${marker}`;
    const next = `${value.slice(0, start)}${inserted}${value.slice(end)}`;
    setResult(next, start + marker.length, start + marker.length + inner.length);
    return;
  }

  if (action === 'link') {
    if (selected) {
      const inserted = `[${selected}](https://example.com)`;
      const next = `${value.slice(0, start)}${inserted}${value.slice(end)}`;
      const urlStart = start + selected.length + 3;
      setResult(next, urlStart, urlStart + 'https://example.com'.length);
    } else {
      const inserted = '[link text](https://example.com)';
      const next = `${value.slice(0, start)}${inserted}${value.slice(end)}`;
      setResult(next, start + 1, start + 1 + 'link text'.length);
    }
    return;
  }

  // Line-prefix actions
  if (
    action === 'h2' ||
    action === 'h3' ||
    action === 'ul' ||
    action === 'ol' ||
    action === 'checklist' ||
    action === 'quote'
  ) {
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const nextNl = value.indexOf('\n', end);
    const lineEnd = nextNl === -1 ? value.length : nextNl;
    const blockText = value.slice(lineStart, lineEnd);
    const lines = blockText.split('\n');

    const updatedLines = lines.map((line, idx) => {
      if (action === 'h2') return line.startsWith('## ') ? line.slice(3) : `## ${line.replace(/^#{1,6}\s+/, '')}`;
      if (action === 'h3') return line.startsWith('### ') ? line.slice(4) : `### ${line.replace(/^#{1,6}\s+/, '')}`;
      if (action === 'ul') return line.startsWith('- ') ? line.slice(2) : `- ${line}`;
      if (action === 'checklist') return line.startsWith('- [ ] ') ? line.slice(6) : `- [ ] ${line}`;
      if (action === 'quote') return line.startsWith('> ') ? line.slice(2) : `> ${line}`;
      // ordered list
      return /^\d+\.\s+/.test(line) ? line.replace(/^\d+\.\s+/, '') : `${idx + 1}. ${line}`;
    });

    const replaced = updatedLines.join('\n');
    const next = `${value.slice(0, lineStart)}${replaced}${value.slice(lineEnd)}`;
    setResult(next, lineStart, lineStart + replaced.length);
    return;
  }

  // Block templates
  const needsLeadingBreak = start > 0 && value[start - 1] !== '\n' ? '\n\n' : '';
  const needsTrailingBreak = end < value.length && value[end] !== '\n' ? '\n\n' : '';

  if (action === 'codeblock') {
    const inner = selected || 'code here';
    const snippet = `\`\`\`text\n${inner}\n\`\`\``;
    const next = `${value.slice(0, start)}${needsLeadingBreak}${snippet}${needsTrailingBreak}${value.slice(end)}`;
    const innerStart = start + needsLeadingBreak.length + '```text\n'.length;
    setResult(next, innerStart, innerStart + inner.length);
    return;
  }

  if (action === 'table') {
    const snippet =
      '| Column 1 | Column 2 | Column 3 |\n| :--- | :---: | :---: |\n| Item A | Required | Optional |\n| Item B | Optional | Required |';
    const next = `${value.slice(0, start)}${needsLeadingBreak}${snippet}${needsTrailingBreak}${value.slice(end)}`;
    const pos = start + needsLeadingBreak.length + snippet.length;
    setResult(next, pos, pos);
    return;
  }

  if (action === 'hr') {
    const snippet = '---';
    const next = `${value.slice(0, start)}${needsLeadingBreak}${snippet}\n\n${value.slice(end)}`;
    const pos = start + needsLeadingBreak.length + snippet.length + 2;
    setResult(next, pos, pos);
  }
}

export function handleMarkdownKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  onChange: (next: string) => void
) {
  const el = e.currentTarget;

  if (e.metaKey || e.ctrlKey) {
    const k = e.key.toLowerCase();
    if (k === 'b') {
      e.preventDefault();
      applyMarkdownAction(el, value, onChange, 'bold');
      return;
    }
    if (k === 'i') {
      e.preventDefault();
      applyMarkdownAction(el, value, onChange, 'italic');
      return;
    }
    if (k === 'k') {
      e.preventDefault();
      applyMarkdownAction(el, value, onChange, 'link');
      return;
    }
    if (k === 'e') {
      e.preventDefault();
      applyMarkdownAction(el, value, onChange, 'code');
      return;
    }
  }

  // Auto-continue bullet, checklist, or numbered lists on Enter
  if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    if (start !== end) return;

    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const currentLine = value.slice(lineStart, start);

    const checklistMatch = currentLine.match(/^(\s*-\s\[[ xX]\]\s)(.*)$/);
    const bulletMatch = currentLine.match(/^(\s*[-*]\s)(.*)$/);
    const numMatch = currentLine.match(/^(\s*)(\d+)\.\s(.*)$/);

    if (checklistMatch) {
      e.preventDefault();
      if (!checklistMatch[2].trim()) {
        // Exit empty checklist item
        const next = `${value.slice(0, lineStart)}${value.slice(start)}`;
        onChange(next);
        requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
      } else {
        const insert = `\n${checklistMatch[1].replace(/\[[xX]\]/, '[ ]')}`;
        const next = `${value.slice(0, start)}${insert}${value.slice(end)}`;
        onChange(next);
        requestAnimationFrame(() => el.setSelectionRange(start + insert.length, start + insert.length));
      }
      return;
    }

    if (bulletMatch) {
      e.preventDefault();
      if (!bulletMatch[2].trim()) {
        const next = `${value.slice(0, lineStart)}${value.slice(start)}`;
        onChange(next);
        requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
      } else {
        const insert = `\n${bulletMatch[1]}`;
        const next = `${value.slice(0, start)}${insert}${value.slice(end)}`;
        onChange(next);
        requestAnimationFrame(() => el.setSelectionRange(start + insert.length, start + insert.length));
      }
      return;
    }

    if (numMatch) {
      e.preventDefault();
      if (!numMatch[3].trim()) {
        const next = `${value.slice(0, lineStart)}${value.slice(start)}`;
        onChange(next);
        requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart));
      } else {
        const nextNum = Number(numMatch[2]) + 1;
        const insert = `\n${numMatch[1]}${nextNum}. `;
        const next = `${value.slice(0, start)}${insert}${value.slice(end)}`;
        onChange(next);
        requestAnimationFrame(() => el.setSelectionRange(start + insert.length, start + insert.length));
      }
    }
  }
}

interface MarkdownToolbarProps {
  compact?: boolean;
  onAction: (action: MarkdownAction) => void;
  onInsertSnippet?: (snippet: string) => void;
  onUploadImage?: (file: File) => void;
  onUploadVideo?: (file: File) => void;
  onUploadFile?: (file: File) => void;
}

export function MarkdownToolbar({
  compact = false,
  onAction,
  onInsertSnippet,
  onUploadImage,
  onUploadVideo,
  onUploadFile
}: MarkdownToolbarProps) {
  return (
    <div className={`md-toolbar ${compact ? 'compact' : ''}`} role="toolbar" aria-label="Markdown formatting">
      <div className="md-toolbar-group">
        <button
          type="button"
          className="md-tool-btn"
          title="Bold (Ctrl/Cmd+B)"
          onClick={() => onAction('bold')}
        >
          <Bold size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Italic (Ctrl/Cmd+I)"
          onClick={() => onAction('italic')}
        >
          <Italic size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Inline Code (Ctrl/Cmd+E)"
          onClick={() => onAction('code')}
        >
          <Code size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Insert Link (Ctrl/Cmd+K)"
          onClick={() => onAction('link')}
        >
          <Link2 size={14} />
        </button>
      </div>

      <span className="md-toolbar-sep" aria-hidden="true" />

      <div className="md-toolbar-group">
        {!compact ? (
          <button
            type="button"
            className="md-tool-btn"
            title="Heading 2"
            onClick={() => onAction('h2')}
          >
            <Heading2 size={14} />
          </button>
        ) : null}
        <button
          type="button"
          className="md-tool-btn"
          title="Heading 3"
          onClick={() => onAction('h3')}
        >
          <Heading3 size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Bullet List"
          onClick={() => onAction('ul')}
        >
          <List size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Numbered List"
          onClick={() => onAction('ol')}
        >
          <ListOrdered size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Checklist"
          onClick={() => onAction('checklist')}
        >
          <CheckSquare size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Blockquote"
          onClick={() => onAction('quote')}
        >
          <Quote size={14} />
        </button>
      </div>

      <span className="md-toolbar-sep" aria-hidden="true" />

      <div className="md-toolbar-group">
        <button
          type="button"
          className="md-tool-btn"
          title="Insert Table"
          onClick={() => onAction('table')}
        >
          <Table2 size={14} />
        </button>
        <button
          type="button"
          className="md-tool-btn"
          title="Insert Code Block"
          onClick={() => onAction('codeblock')}
        >
          <FileCode2 size={14} />
        </button>
        {!compact ? (
          <button
            type="button"
            className="md-tool-btn"
            title="Horizontal Divider"
            onClick={() => onAction('hr')}
          >
            <Minus size={14} />
          </button>
        ) : null}
      </div>

      {!compact && onInsertSnippet ? (
        <>
          <span className="md-toolbar-sep" aria-hidden="true" />
          <div className="md-toolbar-group">
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() =>
                onInsertSnippet(
                  ':::callout{title="Introduction:" variant="info"}\n### Section Heading\n\nWrite callout content here.\n:::'
                )
              }
            >
              <Info size={13} /> + Info Callout
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() =>
                onInsertSnippet(
                  ':::callout{title="Tip:" variant="tip"}\nShare a practical tip here.\n:::'
                )
              }
            >
              <Lightbulb size={13} /> + Tip
            </button>
            {onUploadImage ? (
              <label className="btn btn-ghost btn-xs upload-label">
                <ImageIcon size={13} /> + Image
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadImage(file);
                    e.target.value = '';
                  }}
                />
              </label>
            ) : null}
            {onUploadVideo ? (
              <label className="btn btn-ghost btn-xs upload-label">
                <Video size={13} /> + Video
                <input
                  type="file"
                  accept="video/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadVideo(file);
                    e.target.value = '';
                  }}
                />
              </label>
            ) : null}
            {onUploadFile ? (
              <label className="btn btn-ghost btn-xs upload-label">
                <FileDown size={13} /> + File
                <input
                  type="file"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
