import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Columns2,
  Copy,
  Eye,
  FileDown,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  Save,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Video
} from 'lucide-react';
import { api } from '../api';
import type { CalloutVariant, LessonBlock } from '../types';
import {
  createDefaultInteractiveBlock,
  createDefaultWidgetBlock
} from '../utils/interactiveTemplates';
import {
  blocksToMarkdown,
  formatFileSize,
  makeBlockId,
  markdownToBlocks
} from '../utils/markdownBlocks';
import { BlockRenderer } from './BlockRenderer';
import { InteractiveBlockEditor, WidgetBlockEditor } from './InteractiveBlockEditor';
import {
  MarkdownToolbar,
  applyMarkdownAction,
  applyMarkdownTable
} from './MarkdownToolbar';
import { SlashCommandTextarea } from './SlashCommandTextarea';

type EditorMode = 'visual' | 'markdown' | 'split';

interface LessonEditorProps {
  itemKey: string;
  initialTitle: string;
  initialBannerImage: string;
  initialBlocks: LessonBlock[];
  nodeKindLabel: string;
  onSave: (payload: {
    title: string;
    bannerImage: string;
    blocks: LessonBlock[];
  }) => Promise<void>;
}

export function LessonEditor({
  itemKey,
  initialTitle,
  initialBannerImage,
  initialBlocks,
  nodeKindLabel,
  onSave
}: LessonEditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [bannerImage, setBannerImage] = useState(initialBannerImage);
  const [blocks, setBlocks] = useState<LessonBlock[]>(initialBlocks);
  const [markdownText, setMarkdownText] = useState(() => blocksToMarkdown(initialBlocks));
  const [mode, setMode] = useState<EditorMode>('visual');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mdRef = useRef<HTMLTextAreaElement | null>(null);
  const blockTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  // Reset editor state when active node changes
  useEffect(() => {
    setTitle(initialTitle);
    setBannerImage(initialBannerImage);
    setBlocks(initialBlocks);
    setMarkdownText(blocksToMarkdown(initialBlocks));
    setDirty(false);
    setSavedAt(null);
    setError(null);
  }, [itemKey, initialTitle, initialBannerImage, initialBlocks]);

  const switchMode = (nextMode: EditorMode) => {
    if (nextMode === mode) return;
    if (mode === 'visual' && (nextMode === 'markdown' || nextMode === 'split')) {
      setMarkdownText(blocksToMarkdown(blocks));
    } else if ((mode === 'markdown' || mode === 'split') && nextMode === 'visual') {
      setBlocks(markdownToBlocks(markdownText));
    }
    setMode(nextMode);
  };

  const getEffectiveBlocks = (): LessonBlock[] => {
    return mode === 'visual' ? blocks : markdownToBlocks(markdownText);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setError('Page title cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const nextBlocks = getEffectiveBlocks();
      if (mode !== 'visual') {
        setBlocks(nextBlocks);
      } else {
        setMarkdownText(blocksToMarkdown(nextBlocks));
      }
      await onSave({
        title: title.trim(),
        bannerImage: bannerImage.trim(),
        blocks: nextBlocks
      });
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  // Cmd/Ctrl + S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const updateBlock = (index: number, patch: Partial<LessonBlock>) => {
    setBlocks((prev) =>
      prev.map((blk, idx) => (idx === index ? ({ ...blk, ...patch } as LessonBlock) : blk))
    );
    setDirty(true);
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setDirty(true);
  };

  const duplicateBlock = (index: number) => {
    const source = blocks[index];
    if (!source) return;
    const clone: LessonBlock = { ...source, id: makeBlockId() };
    setBlocks((prev) => {
      const copy = [...prev];
      copy.splice(index + 1, 0, clone);
      return copy;
    });
    setDirty(true);
  };

  const deleteBlock = (index: number) => {
    setBlocks((prev) => prev.filter((_, idx) => idx !== index));
    setDirty(true);
  };

  const addBlock = (type: LessonBlock['type']) => {
    let newBlock: LessonBlock;
    switch (type) {
      case 'text':
        newBlock = { id: makeBlockId(), type: 'text', markdown: 'Write your lesson paragraph or Markdown list here.' };
        break;
      case 'callout':
        newBlock = {
          id: makeBlockId(),
          type: 'callout',
          variant: 'info',
          title: 'Introduction:',
          markdown: '### Key concept\n\nSummarize the main idea in a clear, scannable callout.'
        };
        break;
      case 'image':
        newBlock = { id: makeBlockId(), type: 'image', url: '', alt: 'Illustration', caption: '' };
        break;
      case 'video':
        newBlock = { id: makeBlockId(), type: 'video', url: '', title: '', caption: '' };
        break;
      case 'file':
        newBlock = {
          id: makeBlockId(),
          type: 'file',
          url: '',
          fileName: '',
          description: ''
        };
        break;
      case 'interactive':
        newBlock = createDefaultInteractiveBlock('dyslexia');
        break;
      case 'widget':
        newBlock = createDefaultWidgetBlock('button-demo');
        break;
    }
    setBlocks((prev) => [...prev, newBlock]);
    setDirty(true);
  };

  const handleUpload = async (
    file: File,
    targetKey: string,
    onSuccess: (res: { url: string; fileName: string; fileSize: number; mimeType: string }) => void
  ) => {
    setUploadingTarget(targetKey);
    setError(null);
    try {
      const uploaded = await api.uploadFile(file);
      onSuccess(uploaded);
      setDirty(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingTarget(null);
    }
  };

  const insertMarkdownSnippet = (snippet: string) => {
    const el = mdRef.current;
    if (!el) {
      setMarkdownText((prev) => `${prev.trimEnd()}\n\n${snippet}`.trim());
      setDirty(true);
      return;
    }
    const start = el.selectionStart ?? markdownText.length;
    const end = el.selectionEnd ?? markdownText.length;
    const prefix = start > 0 && markdownText[start - 1] !== '\n' ? '\n\n' : '';
    const next = `${markdownText.slice(0, start)}${prefix}${snippet}\n\n${markdownText.slice(end)}`;
    setMarkdownText(next);
    setDirty(true);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + prefix.length + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const previewBlocks = mode === 'visual' ? blocks : markdownToBlocks(markdownText);

  return (
    <div className="lesson-editor">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <span className="editor-kind-pill">{nodeKindLabel}</span>
          <div className="editor-mode-tabs" role="tablist" aria-label="Editor mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'visual'}
              className={`mode-tab ${mode === 'visual' ? 'active' : ''}`}
              onClick={() => switchMode('visual')}
            >
              <Layers size={14} />
              <span>Visual Blocks</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'markdown'}
              className={`mode-tab ${mode === 'markdown' ? 'active' : ''}`}
              onClick={() => switchMode('markdown')}
            >
              <Code2 size={14} />
              <span>Markdown</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'split'}
              className={`mode-tab ${mode === 'split' ? 'active' : ''}`}
              onClick={() => switchMode('split')}
            >
              <Columns2 size={14} />
              <span>Split Preview</span>
            </button>
          </div>
        </div>

        <div className="editor-toolbar-right">
          {dirty ? (
            <span className="save-status unsaved">Unsaved changes</span>
          ) : savedAt ? (
            <span className="save-status saved">
              <Check size={13} /> Saved {savedAt}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="editor-error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="editor-meta-card">
        <div className="field-group">
          <label htmlFor="editor-page-title">Page Title</label>
          <input
            id="editor-page-title"
            type="text"
            className="input-field input-title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            placeholder="Lesson or module title..."
          />
        </div>

        <div className="field-group">
          <label htmlFor="editor-banner-url">Top Banner Image (optional)</label>
          <div className="input-with-action">
            <input
              id="editor-banner-url"
              type="text"
              className="input-field"
              value={bannerImage}
              onChange={(e) => {
                setBannerImage(e.target.value);
                setDirty(true);
              }}
              placeholder="/seed/cc-banner.jpg or paste image URL..."
            />
            <label className="btn btn-secondary upload-label">
              {uploadingTarget === 'banner' ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
              <span>Upload</span>
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleUpload(file, 'banner', (res) => setBannerImage(res.url));
                  }
                  e.target.value = '';
                }}
              />
            </label>
            {bannerImage ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setBannerImage('');
                  setDirty(true);
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
          {bannerImage ? (
            <div className="banner-preview-mini">
              <img src={bannerImage} alt="Banner preview" />
            </div>
          ) : null}
        </div>
      </div>

      {mode === 'visual' ? (
        <div className="visual-blocks-list">
          {blocks.length === 0 ? (
            <div className="empty-blocks-box">
              <p>No content blocks yet. Add a block below to build this lesson.</p>
            </div>
          ) : null}

          {blocks.map((block, index) => (
            <div key={block.id} className="editor-block-card">
              <div className="editor-block-header">
                <span className="block-type-tag">{block.type.toUpperCase()}</span>
                <div className="block-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Move up"
                    disabled={index === 0}
                    onClick={() => moveBlock(index, -1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Move down"
                    disabled={index === blocks.length - 1}
                    onClick={() => moveBlock(index, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Duplicate block"
                    onClick={() => duplicateBlock(index)}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Delete block"
                    onClick={() => deleteBlock(index)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="editor-block-body">
                {block.type === 'text' ? (
                  <div className="field-group">
                    <label>Markdown Content (type <code>/</code> for commands)</label>
                    <MarkdownToolbar
                      compact
                      onAction={(action) =>
                        applyMarkdownAction(
                          blockTextareaRefs.current[block.id] || null,
                          block.markdown,
                          (next) => updateBlock(index, { markdown: next }),
                          action
                        )
                      }
                      onInsertTable={(r, c) =>
                        applyMarkdownTable(
                          blockTextareaRefs.current[block.id] || null,
                          block.markdown,
                          (next) => updateBlock(index, { markdown: next }),
                          r,
                          c
                        )
                      }
                    />
                    <SlashCommandTextarea
                      textareaRef={(el) => {
                        blockTextareaRefs.current[block.id] = el;
                      }}
                      className="textarea-field mono-soft"
                      rows={5}
                      value={block.markdown}
                      onChange={(next) => updateBlock(index, { markdown: next })}
                      placeholder="Type / for commands, or use the toolbar above..."
                    />
                  </div>
                ) : null}

                {block.type === 'callout' ? (
                  <>
                    <div className="field-row-2">
                      <div className="field-group">
                        <label>Tab Label</label>
                        <input
                          type="text"
                          className="input-field"
                          value={block.title}
                          onChange={(e) => updateBlock(index, { title: e.target.value })}
                          placeholder="Introduction:"
                        />
                      </div>
                      <div className="field-group">
                        <label>Style Variant</label>
                        <select
                          className="input-field"
                          value={block.variant || 'info'}
                          onChange={(e) =>
                            updateBlock(index, { variant: e.target.value as CalloutVariant })
                          }
                        >
                          <option value="info">Info (ⓘ)</option>
                          <option value="tip">Tip</option>
                          <option value="note">Note</option>
                          <option value="warning">Warning</option>
                        </select>
                      </div>
                    </div>

                    <div className="callout-sizing-row">
                      <div className="field-group">
                        <label>Max Height (px, scrollable)</label>
                        <input
                          type="number"
                          min={100}
                          max={1200}
                          className="input-field"
                          value={block.maxHeight ?? ''}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : undefined;
                            updateBlock(index, {
                              maxHeight:
                                val && Number.isFinite(val) && val > 0 ? Math.round(val) : undefined
                            });
                          }}
                          placeholder="Auto (no limit)"
                        />
                      </div>
                      <div className="field-group image-presets-group">
                        <label>Quick Scroll Height</label>
                        <div className="image-preset-btns">
                          <button
                            type="button"
                            className={`preset-chip ${!block.maxHeight ? 'active' : ''}`}
                            onClick={() => updateBlock(index, { maxHeight: undefined })}
                          >
                            Auto
                          </button>
                          <button
                            type="button"
                            className={`preset-chip ${block.maxHeight === 200 ? 'active' : ''}`}
                            onClick={() => updateBlock(index, { maxHeight: 200 })}
                          >
                            Compact (200px)
                          </button>
                          <button
                            type="button"
                            className={`preset-chip ${block.maxHeight === 300 ? 'active' : ''}`}
                            onClick={() => updateBlock(index, { maxHeight: 300 })}
                          >
                            Transcript (300px)
                          </button>
                          <button
                            type="button"
                            className={`preset-chip ${block.maxHeight === 420 ? 'active' : ''}`}
                            onClick={() => updateBlock(index, { maxHeight: 420 })}
                          >
                            Tall (420px)
                          </button>
                        </div>
                      </div>
                    </div>

                    <label className="decorative-toggle-row">
                      <input
                        type="checkbox"
                        checked={Boolean(block.collapsible)}
                        onChange={(e) =>
                          updateBlock(index, {
                            collapsible: e.target.checked ? true : undefined
                          })
                        }
                      />
                      <span>
                        Collapsible callout (starts collapsed with Show/Hide toggle — ideal for video
                        transcripts)
                      </span>
                    </label>

                    {block.maxHeight ? (
                      <span className="field-hint">
                        WCAG keyboard scrolling enabled (<code>tabIndex=&quot;0&quot;</code>,{' '}
                        <code>role=&quot;region&quot;</code>, arrow/page keys).
                      </span>
                    ) : null}

                    <div className="field-group">
                      <label>Callout Body (type <code>/</code> for commands)</label>
                      <MarkdownToolbar
                        compact
                        onAction={(action) =>
                          applyMarkdownAction(
                            blockTextareaRefs.current[block.id] || null,
                            block.markdown,
                            (next) => updateBlock(index, { markdown: next }),
                            action
                          )
                        }
                        onInsertTable={(r, c) =>
                          applyMarkdownTable(
                            blockTextareaRefs.current[block.id] || null,
                            block.markdown,
                            (next) => updateBlock(index, { markdown: next }),
                            r,
                            c
                          )
                        }
                      />
                      <SlashCommandTextarea
                        textareaRef={(el) => {
                          blockTextareaRefs.current[block.id] = el;
                        }}
                        className="textarea-field mono-soft"
                        rows={5}
                        value={block.markdown}
                        onChange={(next) => updateBlock(index, { markdown: next })}
                        placeholder="Type / for commands..."
                      />
                    </div>
                  </>
                ) : null}

                {block.type === 'image' ? (
                  <>
                    <div className="field-group">
                      <label>Image URL or Upload</label>
                      <div className="input-with-action">
                        <input
                          type="text"
                          className="input-field"
                          value={block.url}
                          onChange={(e) => updateBlock(index, { url: e.target.value })}
                          placeholder="https://... or upload an image file"
                        />
                        <label className="btn btn-secondary upload-label">
                          {uploadingTarget === block.id ? (
                            <Loader2 size={14} className="spin" />
                          ) : (
                            <Upload size={14} />
                          )}
                          <span>Upload Image</span>
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void handleUpload(file, block.id, (res) =>
                                  updateBlock(index, {
                                    url: res.url
                                  })
                                );
                              }
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <label className="decorative-toggle-row">
                      <input
                        type="checkbox"
                        checked={Boolean(block.decorative)}
                        onChange={(e) =>
                          updateBlock(index, {
                            decorative: e.target.checked,
                            alt: e.target.checked ? '' : block.alt
                          })
                        }
                      />
                      <span>
                        Decorative image (renders with <code>alt=&quot;&quot;</code> so screen
                        readers skip it)
                      </span>
                    </label>

                    <div className="field-row-2">
                      <div className="field-group">
                        <label>Alt Text</label>
                        <input
                          type="text"
                          className="input-field"
                          disabled={Boolean(block.decorative)}
                          value={block.decorative ? '' : block.alt}
                          onChange={(e) => updateBlock(index, { alt: e.target.value })}
                          placeholder={
                            block.decorative
                              ? 'Skipped by screen readers (alt="")'
                              : 'Describe the image, or leave empty for decorative'
                          }
                        />
                        {!block.decorative && !block.alt.trim() ? (
                          <span className="field-hint wcag-hint">
                            Empty alt text — will be rendered as decorative (<code>alt=&quot;&quot;</code>).
                          </span>
                        ) : null}
                      </div>
                      <div className="field-group">
                        <label>Caption (optional)</label>
                        <input
                          type="text"
                          className="input-field"
                          value={block.caption || ''}
                          onChange={(e) => updateBlock(index, { caption: e.target.value })}
                          placeholder="Figure caption..."
                        />
                      </div>
                    </div>

                    <div className="image-sizing-row">
                      <div className="field-group">
                        <label>Width (px, optional)</label>
                        <input
                          type="number"
                          min={40}
                          max={2000}
                          className="input-field"
                          value={block.width ?? ''}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : undefined;
                            updateBlock(index, {
                              width: val && Number.isFinite(val) && val > 0 ? val : undefined
                            });
                          }}
                          placeholder="Auto (full)"
                        />
                      </div>
                      <div className="field-group">
                        <label>Height (px, optional)</label>
                        <input
                          type="number"
                          min={40}
                          max={2000}
                          className="input-field"
                          value={block.height ?? ''}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : undefined;
                            updateBlock(index, {
                              height: val && Number.isFinite(val) && val > 0 ? val : undefined
                            });
                          }}
                          placeholder="Auto"
                        />
                      </div>
                      <div className="field-group image-presets-group">
                        <label>Quick Size</label>
                        <div className="image-preset-btns">
                          <button
                            type="button"
                            className={`preset-chip ${block.width === 320 && !block.height ? 'active' : ''}`}
                            onClick={() => updateBlock(index, { width: 320, height: undefined })}
                          >
                            Small (320px)
                          </button>
                          <button
                            type="button"
                            className={`preset-chip ${block.width === 560 && !block.height ? 'active' : ''}`}
                            onClick={() => updateBlock(index, { width: 560, height: undefined })}
                          >
                            Medium (560px)
                          </button>
                          <button
                            type="button"
                            className={`preset-chip ${!block.width && !block.height ? 'active' : ''}`}
                            onClick={() => updateBlock(index, { width: undefined, height: undefined })}
                          >
                            Full / Auto
                          </button>
                        </div>
                      </div>
                    </div>

                    {block.url ? (
                      <div className="inline-media-preview">
                        <img
                          src={block.url}
                          alt={block.decorative || !block.alt.trim() ? '' : block.alt}
                          style={{
                            width: block.width ? `${block.width}px` : undefined,
                            height: block.height ? `${block.height}px` : undefined,
                            maxWidth: '100%',
                            objectFit: block.width && block.height ? 'contain' : undefined
                          }}
                        />
                      </div>
                    ) : null}
                  </>
                ) : null}

                {block.type === 'video' ? (
                  <>
                    <div className="field-group">
                      <label>Video URL (YouTube, Vimeo, or upload MP4/WebM)</label>
                      <div className="input-with-action">
                        <input
                          type="text"
                          className="input-field"
                          value={block.url}
                          onChange={(e) => updateBlock(index, { url: e.target.value })}
                          placeholder="https://www.youtube.com/watch?v=... or upload video"
                        />
                        <label className="btn btn-secondary upload-label">
                          {uploadingTarget === block.id ? (
                            <Loader2 size={14} className="spin" />
                          ) : (
                            <Upload size={14} />
                          )}
                          <span>Upload Video</span>
                          <input
                            type="file"
                            accept="video/*"
                            hidden
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void handleUpload(file, block.id, (res) =>
                                  updateBlock(index, {
                                    url: res.url,
                                    title: block.title || file.name.replace(/\.[^.]+$/, '')
                                  })
                                );
                              }
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                    <div className="field-row-2">
                      <div className="field-group">
                        <label>Video Title (optional)</label>
                        <input
                          type="text"
                          className="input-field"
                          value={block.title || ''}
                          onChange={(e) => updateBlock(index, { title: e.target.value })}
                          placeholder="Walkthrough demo..."
                        />
                      </div>
                      <div className="field-group">
                        <label>Caption / Notes (optional)</label>
                        <input
                          type="text"
                          className="input-field"
                          value={block.caption || ''}
                          onChange={(e) => updateBlock(index, { caption: e.target.value })}
                          placeholder="Key timestamps or summary..."
                        />
                      </div>
                    </div>
                  </>
                ) : null}

                {block.type === 'file' ? (
                  <>
                    <div className="field-group">
                      <label>Upload Downloadable File or Paste URL</label>
                      <div className="input-with-action">
                        <input
                          type="text"
                          className="input-field"
                          value={block.url}
                          onChange={(e) => updateBlock(index, { url: e.target.value })}
                          placeholder="/uploads/... or external file URL"
                        />
                        <label className="btn btn-secondary upload-label">
                          {uploadingTarget === block.id ? (
                            <Loader2 size={14} className="spin" />
                          ) : (
                            <Upload size={14} />
                          )}
                          <span>Upload File</span>
                          <input
                            type="file"
                            hidden
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void handleUpload(file, block.id, (res) =>
                                  updateBlock(index, {
                                    url: res.url,
                                    fileName: res.fileName,
                                    fileSize: res.fileSize,
                                    mimeType: res.mimeType
                                  })
                                );
                              }
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                    <div className="field-row-2">
                      <div className="field-group">
                        <label>Display File Name</label>
                        <input
                          type="text"
                          className="input-field"
                          value={block.fileName}
                          onChange={(e) => updateBlock(index, { fileName: e.target.value })}
                          placeholder="worksheet.pdf"
                        />
                      </div>
                      <div className="field-group">
                        <label>Description (optional)</label>
                        <input
                          type="text"
                          className="input-field"
                          value={block.description || ''}
                          onChange={(e) => updateBlock(index, { description: e.target.value })}
                          placeholder="Printable reference sheet..."
                        />
                      </div>
                    </div>
                    {block.fileSize ? (
                      <p className="field-hint">Uploaded size: {formatFileSize(block.fileSize)}</p>
                    ) : null}
                  </>
                ) : null}

                {block.type === 'interactive' ? (
                  <InteractiveBlockEditor
                    block={block}
                    onChange={(patch) => updateBlock(index, patch)}
                  />
                ) : null}

                {block.type === 'widget' ? (
                  <WidgetBlockEditor
                    block={block}
                    onChange={(patch) => updateBlock(index, patch)}
                  />
                ) : null}
              </div>
            </div>
          ))}

          <div className="add-block-bar">
            <span className="add-block-label">Add Block:</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addBlock('text')}>
              <Type size={14} />
              <span>Text / Markdown</span>
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addBlock('callout')}>
              <Info size={14} />
              <span>Info Callout</span>
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addBlock('image')}>
              <ImageIcon size={14} />
              <span>Image</span>
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addBlock('video')}>
              <Video size={14} />
              <span>Video</span>
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addBlock('file')}>
              <FileDown size={14} />
              <span>File Download</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => addBlock('interactive')}
            >
              <Sparkles size={14} />
              <span>Interactive</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => addBlock('widget')}
            >
              <Code2 size={14} />
              <span>Custom Widget</span>
            </button>
          </div>
        </div>
      ) : (
        <div className={`markdown-editor-shell ${mode === 'split' ? 'split' : ''}`}>
          <div className="markdown-pane">
            <MarkdownToolbar
              onAction={(action) =>
                applyMarkdownAction(
                  mdRef.current,
                  markdownText,
                  (next) => {
                    setMarkdownText(next);
                    setDirty(true);
                  },
                  action
                )
              }
              onInsertTable={(r, c) =>
                applyMarkdownTable(
                  mdRef.current,
                  markdownText,
                  (next) => {
                    setMarkdownText(next);
                    setDirty(true);
                  },
                  r,
                  c
                )
              }
              onInsertSnippet={insertMarkdownSnippet}
              onUploadImage={(file) => {
                void handleUpload(file, 'md-img', (res) =>
                  insertMarkdownSnippet(`![](${res.url})`)
                );
              }}
              onUploadVideo={(file) => {
                void handleUpload(file, 'md-vid', (res) =>
                  insertMarkdownSnippet(
                    `:::video{src="${res.url}" title="${file.name.replace(/\.[^.]+$/, '')}"}\n:::`
                  )
                );
              }}
              onUploadFile={(file) => {
                void handleUpload(file, 'md-file', (res) =>
                  insertMarkdownSnippet(
                    `:::file{src="${res.url}" name="${res.fileName}" size="${res.fileSize}" mime="${res.mimeType}"}\nDownloadable resource.\n:::`
                  )
                );
              }}
            />
            <SlashCommandTextarea
              textareaRef={(el) => {
                mdRef.current = el;
              }}
              className="markdown-textarea"
              value={markdownText}
              onChange={(next) => {
                setMarkdownText(next);
                setDirty(true);
              }}
              allowRichBlocks
              onUploadImage={(file) => {
                void handleUpload(file, 'md-img', (res) =>
                  insertMarkdownSnippet(`![](${res.url})`)
                );
              }}
              onUploadVideo={(file) => {
                void handleUpload(file, 'md-vid', (res) =>
                  insertMarkdownSnippet(
                    `:::video{src="${res.url}" title="${file.name.replace(/\.[^.]+$/, '')}"}\n:::`
                  )
                );
              }}
              onUploadFile={(file) => {
                void handleUpload(file, 'md-file', (res) =>
                  insertMarkdownSnippet(
                    `:::file{src="${res.url}" name="${res.fileName}" size="${res.fileSize}" mime="${res.mimeType}"}\nDownloadable resource.\n:::`
                  )
                );
              }}
              spellCheck={false}
              placeholder="Type / for commands (headings, table, callout, image, video, file) or use the toolbar above..."
            />
          </div>

          {mode === 'split' ? (
            <div className="markdown-preview-pane">
              <div className="preview-pane-header">
                <Eye size={14} />
                <span>Live Preview</span>
              </div>
              <div className="preview-pane-body">
                <h2 className="lesson-title preview-title">{title || 'Untitled'}</h2>
                {bannerImage ? (
                  <div className="lesson-banner">
                    <img src={bannerImage} alt={title} />
                  </div>
                ) : null}
                <BlockRenderer blocks={previewBlocks} />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
