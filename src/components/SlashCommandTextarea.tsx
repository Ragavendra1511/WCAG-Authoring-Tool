import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Code2,
  FileCode2,
  FileDown,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Image as ImageIcon,
  Info,
  Lightbulb,
  List,
  ListOrdered,
  Minus,
  Quote,
  Sparkles,
  Table2,
  Video
} from 'lucide-react';
import { buildMarkdownTable, handleMarkdownKeyDown } from './MarkdownToolbar';

interface SlashItem {
  id: string;
  label: string;
  hint: string;
  keywords: string[];
  richOnly?: boolean;
  icon: React.ReactNode;
  insert: (queryArg?: string) => string;
}

interface SlashCommandTextareaProps {
  textareaRef?: (el: HTMLTextAreaElement | null) => void;
  className?: string;
  rows?: number;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  spellCheck?: boolean;
  allowRichBlocks?: boolean;
  onUploadImage?: (file: File) => void;
  onUploadVideo?: (file: File) => void;
  onUploadFile?: (file: File) => void;
}

function getCaretPosition(el: HTMLTextAreaElement, position: number) {
  const style = window.getComputedStyle(el);
  const mirror = document.createElement('div');
  const props = [
    'boxSizing',
    'width',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'letterSpacing',
    'whiteSpace',
    'wordWrap'
  ] as const;

  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.top = '0';
  mirror.style.left = '-9999px';
  mirror.style.overflow = 'hidden';
  for (const prop of props) {
    mirror.style[prop] = style[prop];
  }
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordWrap = 'break-word';

  const before = el.value.slice(0, position);
  mirror.textContent = before;
  const span = document.createElement('span');
  span.textContent = el.value.slice(position) || '.';
  mirror.appendChild(span);

  document.body.appendChild(mirror);
  const top = span.offsetTop - el.scrollTop + parseFloat(style.fontSize || '14') * 1.5;
  const left = span.offsetLeft - el.scrollLeft;
  document.body.removeChild(mirror);

  return {
    top: Math.max(24, Math.min(top, el.clientHeight - 10)),
    left: Math.max(8, Math.min(left, Math.max(8, el.clientWidth - 260)))
  };
}

export function SlashCommandTextarea({
  textareaRef,
  className,
  rows,
  value,
  onChange,
  placeholder,
  spellCheck,
  allowRichBlocks = false,
  onUploadImage,
  onUploadVideo,
  onUploadFile
}: SlashCommandTextareaProps) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [slashState, setSlashState] = useState<{
    open: boolean;
    startIndex: number;
    endIndex: number;
    query: string;
    top: number;
    left: number;
  } | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [tableStep, setTableStep] = useState<{
    open: boolean;
    startIndex: number;
    endIndex: number;
    rows: number;
    cols: number;
    top: number;
    left: number;
  } | null>(null);

  const slashItems: SlashItem[] = useMemo(
    () => [
      {
        id: 'h1',
        label: 'Heading 1',
        hint: '# Big section title',
        keywords: ['h1', 'heading1', 'title'],
        icon: <Heading1 size={15} />,
        insert: () => '# '
      },
      {
        id: 'h2',
        label: 'Heading 2',
        hint: '## Section heading',
        keywords: ['h2', 'heading2'],
        icon: <Heading2 size={15} />,
        insert: () => '## '
      },
      {
        id: 'h3',
        label: 'Heading 3',
        hint: '### Subsection heading',
        keywords: ['h3', 'heading3'],
        icon: <Heading3 size={15} />,
        insert: () => '### '
      },
      {
        id: 'h4',
        label: 'Heading 4',
        hint: '#### Small heading',
        keywords: ['h4', 'heading4'],
        icon: <Heading4 size={15} />,
        insert: () => '#### '
      },
      {
        id: 'h5',
        label: 'Heading 5',
        hint: '##### Minor heading',
        keywords: ['h5', 'heading5'],
        icon: <Heading5 size={15} />,
        insert: () => '##### '
      },
      {
        id: 'h6',
        label: 'Heading 6',
        hint: '###### Label heading',
        keywords: ['h6', 'heading6'],
        icon: <Heading6 size={15} />,
        insert: () => '###### '
      },
      {
        id: 'table',
        label: 'Table (Choose Size)',
        hint: 'e.g. /table or /table 4x3',
        keywords: ['table', 'matrix', 'grid'],
        icon: <Table2 size={15} />,
        insert: (arg?: string) => {
          const m = arg?.match(/^(\d+)x(\d+)$/i);
          if (m) {
            return buildMarkdownTable(Number(m[1]), Number(m[2]));
          }
          return buildMarkdownTable(3, 3);
        }
      },
      {
        id: 'ul',
        label: 'Bullet List',
        hint: '- List item',
        keywords: ['bullet', 'list', 'ul'],
        icon: <List size={15} />,
        insert: () => '- '
      },
      {
        id: 'ol',
        label: 'Numbered List',
        hint: '1. Ordered item',
        keywords: ['numbered', 'ordered', 'ol', 'list'],
        icon: <ListOrdered size={15} />,
        insert: () => '1. '
      },
      {
        id: 'todo',
        label: 'Checklist',
        hint: '- [ ] Task item',
        keywords: ['todo', 'checklist', 'checkbox'],
        icon: <CheckSquare size={15} />,
        insert: () => '- [ ] '
      },
      {
        id: 'quote',
        label: 'Blockquote',
        hint: '> Quoted text',
        keywords: ['quote', 'blockquote'],
        icon: <Quote size={15} />,
        insert: () => '> '
      },
      {
        id: 'code',
        label: 'Code Block',
        hint: '```text ... ```',
        keywords: ['code', 'codeblock', 'snippet'],
        icon: <FileCode2 size={15} />,
        insert: () => '```text\ncode here\n```'
      },
      {
        id: 'hr',
        label: 'Divider',
        hint: '---',
        keywords: ['hr', 'divider', 'line'],
        icon: <Minus size={15} />,
        insert: () => '---\n\n'
      },
      {
        id: 'callout',
        label: 'Info Callout',
        hint: ':::callout{title="Introduction:"}',
        keywords: ['callout', 'info', 'box', 'intro'],
        richOnly: true,
        icon: <Info size={15} />,
        insert: () =>
          ':::callout{title="Introduction:" variant="info"}\n### Section Heading\n\nWrite callout content here.\n:::'
      },
      {
        id: 'tip',
        label: 'Tip Callout',
        hint: ':::callout{title="Tip:"}',
        keywords: ['tip', 'callout'],
        richOnly: true,
        icon: <Lightbulb size={15} />,
        insert: () =>
          ':::callout{title="Tip:" variant="tip"}\nShare a practical tip here.\n:::'
      },
      {
        id: 'warning',
        label: 'Warning Callout',
        hint: ':::callout{title="Warning:"}',
        keywords: ['warning', 'alert', 'callout'],
        richOnly: true,
        icon: <AlertTriangle size={15} />,
        insert: () =>
          ':::callout{title="Warning:" variant="warning"}\nImportant note for learners.\n:::'
      },
      {
        id: 'image',
        label: 'Upload Image',
        hint: 'Upload local image or insert ![alt](url)',
        keywords: ['image', 'img', 'photo', 'picture'],
        richOnly: true,
        icon: <ImageIcon size={15} />,
        insert: () => '![](https://)'
      },
      {
        id: 'video',
        label: 'Upload Video',
        hint: 'Upload MP4/WebM or YouTube link',
        keywords: ['video', 'mp4', 'youtube'],
        richOnly: true,
        icon: <Video size={15} />,
        insert: () => ':::video{src="https://" title="Video Title"}\n:::'
      },
      {
        id: 'file',
        label: 'Upload File Download',
        hint: 'Attach downloadable PDF/doc/VTT',
        keywords: ['file', 'download', 'pdf', 'attachment'],
        richOnly: true,
        icon: <FileDown size={15} />,
        insert: () => ':::file{src="https://" name="resource.pdf"}\n:::'
      },
      {
        id: 'interactive',
        label: 'Interactive Simulation',
        hint: 'Dyslexia animation, vision filter, quiz, or comparison',
        keywords: ['interactive', 'dyslexia', 'simulation', 'quiz', 'animation', 'button'],
        richOnly: true,
        icon: <Sparkles size={15} />,
        insert: () =>
          ':::interactive{preset="dyslexia"}\n{\n  "title": "Dyslexia Reading Simulation",\n  "subtitle": "Experience how shifting letters can affect reading.",\n  "body": "Clear typography and audio alternatives help make learning materials accessible.",\n  "speedMs": 140\n}\n:::'
      },
      {
        id: 'widget',
        label: 'Custom HTML/JS Widget',
        hint: 'Sandboxed interactive buttons, CSS & JavaScript',
        keywords: ['widget', 'html', 'javascript', 'custom', 'button', 'iframe'],
        richOnly: true,
        icon: <Code2 size={15} />,
        insert: () =>
          ':::widget{title="Interactive Button Demo"}\n<button type="button" onclick="this.nextElementSibling.textContent=\'Button clicked!\'">Click Demo</button>\n<p aria-live="polite"></p>\n:::'
      }
    ],
    []
  );

  const visibleItems = useMemo(() => {
    const q = (slashState?.query || '').toLowerCase().trim();
    const firstWord = q.split(/\s+/)[0] || '';
    return slashItems.filter((item) => {
      if (item.richOnly && !allowRichBlocks) return false;
      if (!firstWord) return true;
      return (
        item.id.includes(firstWord) ||
        item.label.toLowerCase().includes(firstWord) ||
        item.keywords.some((kw) => kw.includes(firstWord))
      );
    });
  }, [slashItems, slashState?.query, allowRichBlocks]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [slashState?.query]);

  const detectSlash = (el: HTMLTextAreaElement, nextValue: string) => {
    const caret = el.selectionStart ?? nextValue.length;
    if (caret !== el.selectionEnd) {
      setSlashState(null);
      return;
    }
    const lineStart = nextValue.lastIndexOf('\n', Math.max(0, caret - 1)) + 1;
    const beforeCaret = nextValue.slice(lineStart, caret);
    const match = beforeCaret.match(/(?:^|\s)\/([a-z0-9x-]*)$/i);
    if (!match) {
      setSlashState(null);
      return;
    }
    const slashOffset = beforeCaret.lastIndexOf('/');
    const startIndex = lineStart + slashOffset;
    const coords = getCaretPosition(el, caret);
    setTableStep(null);
    setSlashState({
      open: true,
      startIndex,
      endIndex: caret,
      query: match[1] || '',
      top: coords.top,
      left: coords.left
    });
  };

  const replaceRange = (startIndex: number, endIndex: number, textToInsert: string) => {
    const next = `${value.slice(0, startIndex)}${textToInsert}${value.slice(endIndex)}`;
    const nextPos = startIndex + textToInsert.length;
    onChange(next);
    setSlashState(null);
    setTableStep(null);
    requestAnimationFrame(() => {
      if (localRef.current) {
        localRef.current.focus();
        localRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const executeItem = (item: SlashItem) => {
    if (!slashState) return;
    const { startIndex, endIndex, query } = slashState;

    // Upload triggers for rich blocks
    if (item.id === 'image' && onUploadImage && imageInputRef.current) {
      replaceRange(startIndex, endIndex, '');
      imageInputRef.current.click();
      return;
    }
    if (item.id === 'video' && onUploadVideo && videoInputRef.current) {
      replaceRange(startIndex, endIndex, '');
      videoInputRef.current.click();
      return;
    }
    if (item.id === 'file' && onUploadFile && fileInputRef.current) {
      replaceRange(startIndex, endIndex, '');
      fileInputRef.current.click();
      return;
    }

    // Table: if user typed /table 4x3 insert immediately, else open interactive size picker
    if (item.id === 'table') {
      const arg = query.replace(/^table\s*/i, '').trim();
      if (/^\d+x\d+$/i.test(arg)) {
        replaceRange(startIndex, endIndex, item.insert(arg));
      } else {
        setSlashState(null);
        setTableStep({
          open: true,
          startIndex,
          endIndex,
          rows: 3,
          cols: 3,
          top: slashState.top,
          left: slashState.left
        });
      }
      return;
    }

    replaceRange(startIndex, endIndex, item.insert(query));
  };

  return (
    <div className="slash-textarea-wrap">
      <textarea
        ref={(el) => {
          localRef.current = el;
          textareaRef?.(el);
        }}
        className={className}
        rows={rows}
        value={value}
        onChange={(e) => {
          const nextVal = e.target.value;
          onChange(nextVal);
          detectSlash(e.target, nextVal);
        }}
        onClick={(e) => detectSlash(e.currentTarget, value)}
        onKeyDown={(e) => {
          if (slashState?.open && visibleItems.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelectedIndex((prev) => (prev + 1) % visibleItems.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelectedIndex((prev) => (prev - 1 + visibleItems.length) % visibleItems.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              executeItem(visibleItems[selectedIndex] || visibleItems[0]);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setSlashState(null);
              return;
            }
          }
          if (tableStep?.open && e.key === 'Escape') {
            e.preventDefault();
            setTableStep(null);
            return;
          }
          handleMarkdownKeyDown(e, value, onChange);
        }}
        onBlur={() => {
          // Small delay so menu clicks register before closing
          setTimeout(() => {
            setSlashState(null);
          }, 160);
        }}
        spellCheck={spellCheck}
        placeholder={placeholder}
      />

      {slashState?.open && visibleItems.length > 0 ? (
        <div
          className="slash-menu"
          style={{ top: slashState.top, left: slashState.left }}
          role="listbox"
          aria-label="Slash commands"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="slash-menu-header">
            Insert Block {slashState.query ? `· /${slashState.query}` : ''}
          </div>
          <div className="slash-menu-list">
            {visibleItems.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === selectedIndex}
                className={`slash-menu-item ${idx === selectedIndex ? 'selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => executeItem(item)}
              >
                <span className="slash-item-icon">{item.icon}</span>
                <span className="slash-item-text">
                  <span className="slash-item-label">{item.label}</span>
                  <span className="slash-item-hint">{item.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {tableStep?.open ? (
        <div
          className="slash-table-picker"
          style={{ top: tableStep.top, left: tableStep.left }}
          role="dialog"
          aria-label="Choose table size"
        >
          <div className="md-table-popover-title">
            Insert Table ({tableStep.rows} rows × {tableStep.cols} cols)
          </div>
          <div className="md-table-grid">
            {Array.from({ length: 6 }, (_, rIdx) => {
              const r = rIdx + 1;
              return (
                <div key={r} className="md-table-grid-row">
                  {Array.from({ length: 6 }, (_, cIdx) => {
                    const c = cIdx + 1;
                    const active = r <= tableStep.rows && c <= tableStep.cols;
                    return (
                      <button
                        key={c}
                        type="button"
                        className={`md-table-cell ${active ? 'active' : ''}`}
                        onMouseEnter={() =>
                          setTableStep((prev) => (prev ? { ...prev, rows: r, cols: c } : prev))
                        }
                        onClick={() =>
                          replaceRange(
                            tableStep.startIndex,
                            tableStep.endIndex,
                            buildMarkdownTable(Math.max(2, r), c)
                          )
                        }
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
                value={tableStep.rows}
                onChange={(e) =>
                  setTableStep((prev) =>
                    prev ? { ...prev, rows: Math.max(2, Number(e.target.value) || 2) } : prev
                  )
                }
              />
            </label>
            <label>
              Cols
              <input
                type="number"
                min={1}
                max={12}
                value={tableStep.cols}
                onChange={(e) =>
                  setTableStep((prev) =>
                    prev ? { ...prev, cols: Math.max(1, Number(e.target.value) || 1) } : prev
                  )
                }
              />
            </label>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() =>
                replaceRange(
                  tableStep.startIndex,
                  tableStep.endIndex,
                  buildMarkdownTable(tableStep.rows, tableStep.cols)
                )
              }
            >
              Insert
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setTableStep(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {onUploadImage ? (
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadImage(file);
            e.target.value = '';
          }}
        />
      ) : null}
      {onUploadVideo ? (
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadVideo(file);
            e.target.value = '';
          }}
        />
      ) : null}
      {onUploadFile ? (
        <input
          ref={fileInputRef}
          type="file"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadFile(file);
            e.target.value = '';
          }}
        />
      ) : null}
    </div>
  );
}
