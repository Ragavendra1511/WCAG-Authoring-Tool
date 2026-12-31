import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  ChevronDown,
  Code,
  FileCode2,
  FileDown,
  Heading,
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
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'clear-heading'
  | 'ul'
  | 'ol'
  | 'checklist'
  | 'quote'
  | 'codeblock'
  | 'hr';

export function buildMarkdownTable(rows: number, cols: number): string {
  const safeCols = Math.max(1, Math.min(12, Math.round(cols)));
  const safeBodyRows = Math.max(1, Math.min(20, Math.round(rows) - 1));
  const headers = Array.from({ length: safeCols }, (_, i) => `Column ${i + 1}`);
  const aligns = Array.from({ length: safeCols }, () => ':---');
  const rowCells = Array.from({ length: safeCols }, (_, i) => `Item ${i + 1}`);

  const headerLine = `| ${headers.join(' | ')} |`;
  const alignLine = `| ${aligns.join(' | ')} |`;
  const bodyLines = Array.from({ length: safeBodyRows }, () => `| ${rowCells.join(' | ')} |`);
  return [headerLine, alignLine, ...bodyLines].join('\n');
}

export function applyMarkdownTable(
  el: HTMLTextAreaElement | null,
  value: string,
  onChange: (next: string) => void,
  rows: number,
  cols: number
) {
  const snippet = buildMarkdownTable(rows, cols);
  if (!el) {
    onChange(`${value.trimEnd()}\n\n${snippet}`.trim());
    return;
  }
  const start = el.selectionStart ?? value.length;
  const end = el.selectionEnd ?? value.length;
  const needsLeadingBreak = start > 0 && value[start - 1] !== '\n' ? '\n\n' : '';
  const needsTrailingBreak = end < value.length && value[end] !== '\n' ? '\n\n' : '';
  const next = `${value.slice(0, start)}${needsLeadingBreak}${snippet}${needsTrailingBreak}${value.slice(end)}`;
  const pos = start + needsLeadingBreak.length + snippet.length;
  onChange(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(pos, pos);
  });
}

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

  const headingMatch = action.match(/^h([1-6])$/);
  if (
    headingMatch ||
    action === 'clear-heading' ||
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
      if (headingMatch) {
        const level = Number(headingMatch[1]);
        const prefix = `${'#'.repeat(level)} `;
        return line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line.replace(/^#{1,6}\s+/, '')}`;
      }
      if (action === 'clear-heading') {
        return line.replace(/^#{1,6}\s+/, '');
      }
      if (action === 'ul') return line.startsWith('- ') ? line.slice(2) : `- ${line}`;
      if (action === 'checklist') return line.startsWith('- [ ] ') ? line.slice(6) : `- [ ] ${line}`;
      if (action === 'quote') return line.startsWith('> ') ? line.slice(2) : `> ${line}`;
      return /^\d+\.\s+/.test(line) ? line.replace(/^\d+\.\s+/, '') : `${idx + 1}. ${line}`;
    });

    const replaced = updatedLines.join('\n');
    const next = `${value.slice(0, lineStart)}${replaced}${value.slice(lineEnd)}`;
    setResult(next, lineStart, lineStart + replaced.length);
    return;
  }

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
  onInsertTable: (rows: number, cols: number) => void;
  onInsertSnippet?: (snippet: string) => void;
  onUploadImage?: (file: File) => void;
  onUploadVideo?: (file: File) => void;
  onUploadFile?: (file: File) => void;
}

const HEADING_OPTIONS: { action: MarkdownAction; label: string; tag: string }[] = [
  { action: 'h1', label: 'Heading 1', tag: 'H1' },
  { action: 'h2', label: 'Heading 2', tag: 'H2' },
  { action: 'h3', label: 'Heading 3', tag: 'H3' },
  { action: 'h4', label: 'Heading 4', tag: 'H4' },
  { action: 'h5', label: 'Heading 5', tag: 'H5' },
  { action: 'h6', label: 'Heading 6', tag: 'H6' }
];

export function MarkdownToolbar({
  compact = false,
  onAction,
  onInsertTable,
  onInsertSnippet,
  onUploadImage,
  onUploadVideo,
  onUploadFile
}: MarkdownToolbarProps) {
  const [headingOpen, setHeadingOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [hoverRows, setHoverRows] = useState(3);
  const [hoverCols, setHoverCols] = useState(3);
  const [customRows, setCustomRows] = useState(3);
  const [customCols, setCustomCols] = useState(3);

  const headingRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!headingOpen && !tableOpen) return;
    const onDown = (e: MouseEvent) => {
      if (headingRef.current && !headingRef.current.contains(e.target as Node)) {
        setHeadingOpen(false);
      }
      if (tableRef.current && !tableRef.current.contains(e.target as Node)) {
        setTableOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeadingOpen(false);
        setTableOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, [headingOpen, tableOpen]);

  return (
    <div
      className={`md-toolbar ${compact ? 'compact' : ''}`}
      role="toolbar"
      aria-label="Markdown formatting"
    >
      {/* Heading Dropdown (H1–H6) */}
      <div className="md-popover-wrap" ref={headingRef}>
        <button
          type="button"
          className="md-tool-btn md-tool-btn-wide"
          title="Headings (H1–H6)"
          aria-haspopup="menu"
          aria-expanded={headingOpen}
          onClick={() => {
            setTableOpen(false);
            setHeadingOpen((v) => !v);
          }}
        >
          <Heading size={14} />
          <ChevronDown size={11} />
        </button>

        {headingOpen ? (
          <div className="md-dropdown-menu" role="menu" aria-label="Heading level">
            {HEADING_OPTIONS.map((opt) => (
              <button
                key={opt.action}
                type="button"
                role="menuitem"
                className="md-dropdown-item"
                onClick={() => {
                  setHeadingOpen(false);
                  onAction(opt.action);
                }}
              >
                <span className="md-heading-tag">{opt.tag}</span>
                <span className={`md-heading-preview md-${opt.action}`}>{opt.label}</span>
              </button>
            ))}
            <div className="user-dropdown-divider" />
            <button
              type="button"
              role="menuitem"
              className="md-dropdown-item"
              onClick={() => {
                setHeadingOpen(false);
                onAction('clear-heading');
              }}
            >
              <span className="md-heading-tag">P</span>
              <span>Normal Text</span>
            </button>
          </div>
        ) : null}
      </div>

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
        {/* Interactive Table Size Picker */}
        <div className="md-popover-wrap" ref={tableRef}>
          <button
            type="button"
            className="md-tool-btn md-tool-btn-wide"
            title="Insert Table (choose rows & columns)"
            aria-haspopup="dialog"
            aria-expanded={tableOpen}
            onClick={() => {
              setHeadingOpen(false);
              setTableOpen((v) => !v);
            }}
          >
            <Table2 size={14} />
            <ChevronDown size={11} />
          </button>

          {tableOpen ? (
            <div className="md-table-popover" role="dialog" aria-label="Choose table size">
              <div className="md-table-popover-title">
                {hoverRows} {hoverRows === 1 ? 'row' : 'rows'} × {hoverCols}{' '}
                {hoverCols === 1 ? 'col' : 'cols'}
              </div>
              <div
                className="md-table-grid"
                onMouseLeave={() => {
                  setHoverRows(customRows);
                  setHoverCols(customCols);
                }}
              >
                {Array.from({ length: 6 }, (_, rIdx) => {
                  const r = rIdx + 1;
                  return (
                    <div key={r} className="md-table-grid-row">
                      {Array.from({ length: 6 }, (_, cIdx) => {
                        const c = cIdx + 1;
                        const active = r <= hoverRows && c <= hoverCols;
                        return (
                          <button
                            key={c}
                            type="button"
                            className={`md-table-cell ${active ? 'active' : ''}`}
                            aria-label={`Insert ${r} by ${c} table`}
                            onMouseEnter={() => {
                              setHoverRows(r);
                              setHoverCols(c);
                            }}
                            onClick={() => {
                              setTableOpen(false);
                              onInsertTable(Math.max(2, r), c);
                            }}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              <div className="md-table-custom-row">
                <label>
                  Rows
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={customRows}
                    onChange={(e) => setCustomRows(Math.max(2, Number(e.target.value) || 2))}
                  />
                </label>
                <label>
                  Cols
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={customCols}
                    onChange={(e) => setCustomCols(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  onClick={() => {
                    setTableOpen(false);
                    onInsertTable(customRows, customCols);
                  }}
                >
                  Insert
                </button>
              </div>
            </div>
          ) : null}
        </div>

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
