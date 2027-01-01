import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  Highlighter,
  Plus,
  Printer,
  StickyNote,
  Trash2,
  X
} from 'lucide-react';
import type { HighlightColor, SavedWord, UserAnnotation } from '../types';
import type { SelectionSnapshot } from '../utils/highlightDom';
import {
  exportNotesCsv,
  exportNotesMarkdown,
  exportStudyPackMarkdown,
  openPrintableStudyDocument
} from '../utils/studyExport';

export const HIGHLIGHT_COLORS: Array<{ id: HighlightColor; label: string; hex: string }> = [
  { id: 'yellow', label: 'Yellow', hex: '#fef08a' },
  { id: 'green', label: 'Green', hex: '#bbf7d0' },
  { id: 'blue', label: 'Blue', hex: '#bfdbfe' },
  { id: 'pink', label: 'Pink', hex: '#fbcfe8' }
];

interface NotesDrawerProps {
  open: boolean;
  courseTitle: string;
  currentItemKey: string | null;
  currentItemLabel: string;
  itemLabelsByKey: Record<string, string>;
  annotations: UserAnnotation[];
  savedWords: SavedWord[];
  focusedAnnotationId: string | null;
  pendingSelection: SelectionSnapshot | null;
  onClearPendingSelection: () => void;
  onCreateAnnotation: (input: {
    itemKey: string;
    blockId?: string;
    quoteText?: string;
    prefixText?: string;
    suffixText?: string;
    color?: HighlightColor;
    note?: string;
  }) => Promise<void>;
  onUpdateAnnotation: (
    annotationId: string,
    input: Partial<{ color: HighlightColor; note: string }>
  ) => Promise<void>;
  onDeleteAnnotation: (annotationId: string) => Promise<void>;
  onJumpToAnnotation: (ann: UserAnnotation) => void;
  onClose: () => void;
}

export function NotesDrawer({
  open,
  courseTitle,
  currentItemKey,
  currentItemLabel,
  itemLabelsByKey,
  annotations,
  savedWords,
  focusedAnnotationId,
  pendingSelection,
  onClearPendingSelection,
  onCreateAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onJumpToAnnotation,
  onClose
}: NotesDrawerProps) {
  const [scope, setScope] = useState<'page' | 'course'>('page');
  const [newNoteText, setNewNoteText] = useState('');
  const [newColor, setNewColor] = useState<HighlightColor>('yellow');
  const [savingNew, setSavingNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (pendingSelection) {
      setScope('page');
    }
  }, [open, pendingSelection]);

  useEffect(() => {
    if (!open || !focusedAnnotationId) return;
    const target = annotations.find((a) => a.id === focusedAnnotationId);
    if (target) {
      if (target.itemKey !== currentItemKey) setScope('course');
      setEditingId(target.id);
      setEditingNoteText(target.note || '');
    }
  }, [open, focusedAnnotationId, annotations, currentItemKey]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const visibleAnnotations = useMemo(() => {
    if (scope === 'course' || !currentItemKey) return annotations;
    return annotations.filter((a) => a.itemKey === currentItemKey);
  }, [annotations, scope, currentItemKey]);

  if (!open) return null;

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentItemKey) return;
    const trimmed = newNoteText.trim();
    if (!trimmed && !pendingSelection) {
      setError('Enter a note or highlight text first.');
      return;
    }
    setSavingNew(true);
    setError(null);
    try {
      await onCreateAnnotation({
        itemKey: currentItemKey,
        blockId: pendingSelection?.blockId || '',
        quoteText: pendingSelection?.text || '',
        prefixText: pendingSelection?.prefixText || '',
        suffixText: pendingSelection?.suffixText || '',
        color: newColor,
        note: trimmed
      });
      setNewNoteText('');
      onClearPendingSelection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note');
    } finally {
      setSavingNew(false);
    }
  };

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notes-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="study-drawer">
        <div className="study-drawer-header">
          <div className="modal-title-with-icon">
            <StickyNote size={18} />
            <h2 id="notes-drawer-title">Highlights &amp; Notes</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close notes" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="study-drawer-body">
          {annotations.length > 0 ? (
            <div className="study-export-bar" role="group" aria-label="Export highlights and notes">
              <span className="study-export-label">Export:</span>
              <button
                type="button"
                id="btn-export-notes-md"
                className="btn btn-ghost btn-sm"
                title="Download notes grouped by lesson as Markdown"
                onClick={() => exportNotesMarkdown(courseTitle, annotations, itemLabelsByKey)}
              >
                <Download size={13} />
                <span>.md</span>
              </button>
              <button
                type="button"
                id="btn-export-notes-csv"
                className="btn btn-ghost btn-sm"
                title="Download notes & highlights as CSV"
                onClick={() => exportNotesCsv(courseTitle, annotations, itemLabelsByKey)}
              >
                <FileSpreadsheet size={13} />
                <span>.csv</span>
              </button>
              <button
                type="button"
                id="btn-export-notes-print"
                className="btn btn-ghost btn-sm"
                title="Print or Save as PDF"
                onClick={() =>
                  openPrintableStudyDocument(
                    'Highlights & Study Notes',
                    courseTitle,
                    annotations,
                    [],
                    itemLabelsByKey
                  )
                }
              >
                <Printer size={13} />
                <span>Print</span>
              </button>
              {savedWords.length > 0 ? (
                <button
                  type="button"
                  id="btn-export-study-pack"
                  className="btn btn-ghost btn-sm"
                  title="Download Notes & Saved Vocabulary together (.md)"
                  onClick={() =>
                    exportStudyPackMarkdown(courseTitle, annotations, savedWords, itemLabelsByKey)
                  }
                >
                  <Download size={13} />
                  <span>Study Pack</span>
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="notes-scope-row" role="group" aria-label="Filter notes">
            <button
              type="button"
              className={`preset-chip ${scope === 'page' ? 'active' : ''}`}
              onClick={() => setScope('page')}
            >
              This Page ({annotations.filter((a) => a.itemKey === currentItemKey).length})
            </button>
            <button
              type="button"
              className={`preset-chip ${scope === 'course' ? 'active' : ''}`}
              onClick={() => setScope('course')}
            >
              All Course ({annotations.length})
            </button>
          </div>

          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          {currentItemKey ? (
            <form className="notes-compose-card" onSubmit={(e) => void handleSaveNew(e)}>
              <div className="notes-compose-head">
                <strong>
                  {pendingSelection ? 'Add Note for Selected Text' : `Add Note on ${currentItemLabel}`}
                </strong>
                {pendingSelection ? (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={onClearPendingSelection}
                  >
                    Clear selection
                  </button>
                ) : null}
              </div>

              {pendingSelection ? (
                <blockquote className={`note-quote-preview color-${newColor}`}>
                  &ldquo;{pendingSelection.text}&rdquo;
                </blockquote>
              ) : null}

              {pendingSelection ? (
                <div className="highlight-color-row" role="group" aria-label="Highlight color">
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`color-dot-btn ${newColor === c.id ? 'active' : ''}`}
                      style={{ backgroundColor: c.hex }}
                      aria-label={`Highlight ${c.label}`}
                      aria-pressed={newColor === c.id}
                      onClick={() => setNewColor(c.id)}
                    />
                  ))}
                </div>
              ) : null}

              <textarea
                className="textarea-field"
                rows={3}
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                placeholder={
                  pendingSelection
                    ? 'Write your study note for this passage (optional)...'
                    : 'Write a personal study note for this page...'
                }
              />

              <div className="notes-compose-actions">
                <button
                  type="submit"
                  id="btn-save-annotation"
                  className="btn btn-primary btn-sm"
                  disabled={savingNew || (!newNoteText.trim() && !pendingSelection)}
                >
                  <Plus size={14} />
                  <span>{pendingSelection ? 'Save Highlight & Note' : 'Save Note'}</span>
                </button>
              </div>
            </form>
          ) : null}

          {visibleAnnotations.length === 0 ? (
            <div className="dict-empty-hint">
              <Highlighter size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Select any text in the lesson to highlight it or attach a personal note, or type a page
              note above.
            </div>
          ) : (
            <div className="notes-list">
              {visibleAnnotations.map((ann) => {
                const isEditing = editingId === ann.id;
                const pageLabel = itemLabelsByKey[ann.itemKey] || 'Lesson';
                return (
                  <article
                    key={ann.id}
                    className={`note-card ${focusedAnnotationId === ann.id ? 'focused' : ''}`}
                  >
                    <div className="note-card-top">
                      <span className="note-page-chip">{pageLabel}</span>
                      <div className="note-card-actions">
                        {ann.quoteText ? (
                          <div className="highlight-color-row mini" role="group" aria-label="Change highlight color">
                            {HIGHLIGHT_COLORS.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                className={`color-dot-btn mini ${ann.color === c.id ? 'active' : ''}`}
                                style={{ backgroundColor: c.hex }}
                                aria-label={`Switch to ${c.label}`}
                                onClick={() => void onUpdateAnnotation(ann.id, { color: c.id })}
                              />
                            ))}
                          </div>
                        ) : null}
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit note"
                          aria-label="Edit note"
                          onClick={() => {
                            setEditingId(isEditing ? null : ann.id);
                            setEditingNoteText(ann.note || '');
                          }}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Delete highlight or note"
                          aria-label="Delete highlight or note"
                          onClick={() => void onDeleteAnnotation(ann.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {ann.quoteText ? (
                      <button
                        type="button"
                        className={`note-quote-btn color-${ann.color}`}
                        onClick={() => onJumpToAnnotation(ann)}
                      >
                        &ldquo;{ann.quoteText}&rdquo;
                      </button>
                    ) : null}

                    {isEditing ? (
                      <div className="note-edit-box">
                        <textarea
                          className="textarea-field"
                          rows={3}
                          value={editingNoteText}
                          onChange={(e) => setEditingNoteText(e.target.value)}
                          placeholder="Write your note..."
                        />
                        <div className="note-edit-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={async () => {
                              await onUpdateAnnotation(ann.id, { note: editingNoteText });
                              setEditingId(null);
                            }}
                          >
                            <Check size={14} />
                            <span>Save</span>
                          </button>
                        </div>
                      </div>
                    ) : ann.note ? (
                      <p className="note-body-text">{ann.note}</p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
