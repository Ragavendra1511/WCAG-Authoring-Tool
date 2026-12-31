import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FolderPlus, Loader2, X } from 'lucide-react';

export interface ActionDialogProps {
  open: boolean;
  mode: 'prompt' | 'confirm';
  title: string;
  description?: string;
  inputLabel?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: (value?: string) => Promise<void> | void;
}

export function ActionDialog({
  open,
  mode,
  title,
  description,
  inputLabel = 'Title',
  placeholder,
  defaultValue = '',
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  onClose,
  onConfirm
}: ActionDialogProps) {
  const [value, setValue] = useState(defaultValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue(defaultValue);
    setError(null);
    setSubmitting(false);
    if (mode === 'prompt') {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [open, defaultValue, mode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'prompt' && !value.trim()) {
      setError(`${inputLabel} cannot be empty.`);
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(mode === 'prompt' ? value.trim() : undefined);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const resolvedConfirmLabel =
    confirmLabel || (mode === 'prompt' ? 'Create' : danger ? 'Delete' : 'Confirm');

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-dialog-title"
      aria-describedby={description ? 'action-dialog-desc' : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="modal-card action-dialog-card">
        <div className="modal-header">
          <div className="modal-title-with-icon">
            {danger ? (
              <span className="dialog-icon-badge danger" aria-hidden="true">
                <AlertTriangle size={16} />
              </span>
            ) : mode === 'prompt' ? (
              <span className="dialog-icon-badge primary" aria-hidden="true">
                <FolderPlus size={16} />
              </span>
            ) : null}
            <h2 id="action-dialog-title">{title}</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close dialog"
            disabled={submitting}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="modal-form">
          {description ? (
            <p id="action-dialog-desc" className="muted-text">
              {description}
            </p>
          ) : null}

          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          {mode === 'prompt' ? (
            <div className="field-group">
              <label htmlFor="action-dialog-input">{inputLabel}</label>
              <input
                ref={inputRef}
                id="action-dialog-input"
                type="text"
                className="input-field"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={placeholder}
                disabled={submitting}
              />
            </div>
          ) : null}

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={submitting}
              onClick={onClose}
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              id="btn-action-dialog-confirm"
              className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
              disabled={submitting}
            >
              {submitting ? <Loader2 size={14} className="spin" /> : null}
              <span>{submitting ? 'Working...' : resolvedConfirmLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
