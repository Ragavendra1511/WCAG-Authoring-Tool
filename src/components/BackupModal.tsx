import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileCode2,
  FileJson,
  Loader2,
  Upload,
  X
} from 'lucide-react';
import { api } from '../api';
import {
  downloadFullArchiveZip,
  downloadJsonBackup,
  downloadMarkdownZip,
  parseBackupUpload,
  reuploadZipAssetsIntoBackup,
  type ParsedBackupUpload
} from '../utils/courseBackup';

interface BackupModalProps {
  open: boolean;
  courseCount: number;
  onClose: () => void;
  onImported: () => Promise<void>;
}

export function BackupModal({ open, courseCount, onClose, onImported }: BackupModalProps) {
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [parsedUpload, setParsedUpload] = useState<ParsedBackupUpload | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [assetMode, setAssetMode] = useState<'relative-only' | 'all' | 'none'>('relative-only');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setBusyLabel(null);
    setError(null);
    setStatusMsg(null);
    setParsedUpload(null);
    setSelectedFileName('');
    setAssetMode('relative-only');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyLabel) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, busyLabel, onClose]);

  if (!open) return null;

  const isBusy = Boolean(busyLabel);

  const handleExportJson = async () => {
    setError(null);
    setStatusMsg(null);
    setBusyLabel('Preparing JSON backup...');
    try {
      const payload = await api.exportCourses();
      downloadJsonBackup(payload);
      setStatusMsg(
        `Downloaded JSON backup for ${payload.courses.length} ${
          payload.courses.length === 1 ? 'course' : 'courses'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export courses');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportMarkdownZip = async () => {
    setError(null);
    setStatusMsg(null);
    setBusyLabel('Generating Markdown files...');
    try {
      const payload = await api.exportCourses();
      await downloadMarkdownZip(payload);
      setStatusMsg(
        `Downloaded Markdown archive for ${payload.courses.length} ${
          payload.courses.length === 1 ? 'course' : 'courses'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export Markdown archive');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportFullZip = async () => {
    setError(null);
    setStatusMsg(null);
    setBusyLabel('Collecting course data...');
    try {
      const payload = await api.exportCourses();
      const result = await downloadFullArchiveZip(payload, {
        onProgress: (_done, _total, label) => setBusyLabel(label)
      });
      const skipNote =
        result.skippedAssets.length > 0
          ? ` (${result.skippedAssets.length} external URL${
              result.skippedAssets.length === 1 ? '' : 's'
            } kept by link)`
          : '';
      setStatusMsg(
        `Downloaded full ZIP archive with ${payload.courses.length} ${
          payload.courses.length === 1 ? 'course' : 'courses'
        } and ${result.assetCount} media file${result.assetCount === 1 ? '' : 's'}${skipNote}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create full ZIP archive');
    } finally {
      setBusyLabel(null);
    }
  };

  const handlePickFile = async (file: File) => {
    setError(null);
    setStatusMsg(null);
    setBusyLabel('Reading backup file...');
    try {
      const parsed = await parseBackupUpload(file);
      setParsedUpload(parsed);
      setSelectedFileName(file.name);
      setAssetMode(parsed.zipAssets.size > 0 ? 'relative-only' : 'none');
    } catch (err) {
      setParsedUpload(null);
      setSelectedFileName('');
      setError(err instanceof Error ? err.message : 'Unable to read backup file');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedUpload) return;
    setError(null);
    setStatusMsg(null);
    setBusyLabel('Importing courses...');
    try {
      let payloadToImport = parsedUpload.backup;
      let restoredAssets = 0;

      if (parsedUpload.zipAssets.size > 0 && assetMode !== 'none') {
        const res = await reuploadZipAssetsIntoBackup(
          parsedUpload.backup,
          parsedUpload.zipAssets,
          assetMode,
          (_done, _total, label) => setBusyLabel(label)
        );
        payloadToImport = res.backup;
        restoredAssets = res.uploadedCount;
      }

      setBusyLabel('Saving courses to database...');
      const result = await api.importCourses(payloadToImport);
      await onImported();

      const assetNote =
        restoredAssets > 0
          ? ` and restored ${restoredAssets} media file${restoredAssets === 1 ? '' : 's'}`
          : '';
      setStatusMsg(
        `Imported ${result.importedCount} ${
          result.importedCount === 1 ? 'course' : 'courses'
        }${assetNote}. Existing courses were kept untouched.`
      );
      setParsedUpload(null);
      setSelectedFileName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const totalModules = parsedUpload
    ? parsedUpload.backup.courses.reduce((sum, c) => sum + (c.modules?.length || 0), 0)
    : 0;
  const totalLessons = parsedUpload
    ? parsedUpload.backup.courses.reduce(
        (sum, c) => sum + (c.modules || []).reduce((mSum, m) => mSum + (m.lessons?.length || 0), 0),
        0
      )
    : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="modal-card modal-card-wide">
        <div className="modal-header">
          <div className="modal-title-with-icon">
            <Archive size={18} />
            <h2 id="backup-modal-title">Backup &amp; Restore Courses</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close modal"
            disabled={isBusy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-form">
          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          {statusMsg ? (
            <div className="editor-success backup-status-banner" role="status">
              <CheckCircle2 size={16} />
              <span>{statusMsg}</span>
            </div>
          ) : null}

          {busyLabel ? (
            <div className="backup-progress-banner" role="status">
              <Loader2 size={16} className="spin" />
              <span>{busyLabel}</span>
            </div>
          ) : null}

          <section className="backup-section">
            <div className="backup-section-head">
              <h3>Export Catalog ({courseCount} {courseCount === 1 ? 'course' : 'courses'})</h3>
              <p className="muted-text">
                Download a copy of all courses to keep offline or migrate to another server.
              </p>
            </div>

            <div className="backup-export-grid">
              <button
                type="button"
                id="btn-export-all-json"
                className="backup-option-card"
                disabled={isBusy || courseCount === 0}
                onClick={() => void handleExportJson()}
              >
                <div className="backup-option-icon blue">
                  <FileJson size={18} />
                </div>
                <div className="backup-option-text">
                  <strong>Portable Backup (.json)</strong>
                  <span>Fast structured backup of all courses &amp; lessons. Keeps media URLs.</span>
                </div>
                <Download size={15} className="backup-option-dl" />
              </button>

              <button
                type="button"
                id="btn-export-all-zip"
                className="backup-option-card"
                disabled={isBusy || courseCount === 0}
                onClick={() => void handleExportFullZip()}
              >
                <div className="backup-option-icon green">
                  <Archive size={18} />
                </div>
                <div className="backup-option-text">
                  <strong>Full Archive (.zip)</strong>
                  <span>Includes backup.json, Markdown copies, plus downloaded images &amp; files.</span>
                </div>
                <Download size={15} className="backup-option-dl" />
              </button>

              <button
                type="button"
                id="btn-export-all-md"
                className="backup-option-card"
                disabled={isBusy || courseCount === 0}
                onClick={() => void handleExportMarkdownZip()}
              >
                <div className="backup-option-icon slate">
                  <FileCode2 size={18} />
                </div>
                <div className="backup-option-text">
                  <strong>Markdown Docs (.zip)</strong>
                  <span>Human-readable .md files for archival or documentation tools.</span>
                </div>
                <Download size={15} className="backup-option-dl" />
              </button>
            </div>
          </section>

          <div className="backup-divider" />

          <section className="backup-section">
            <div className="backup-section-head">
              <h3>Import / Restore Backup</h3>
              <p className="muted-text">
                Select a <code>.json</code> backup or <code>.zip</code> full archive. Imported
                courses are added as new entries so existing courses are never overwritten.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.zip,application/json,application/zip"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handlePickFile(f);
                e.target.value = '';
              }}
            />

            <div className="backup-import-row">
              <button
                type="button"
                id="btn-select-backup-file"
                className="btn btn-secondary btn-sm"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>{selectedFileName ? 'Choose Different File' : 'Select .json or .zip File'}</span>
              </button>
              {selectedFileName ? (
                <span className="backup-selected-file">{selectedFileName}</span>
              ) : null}
            </div>

            {parsedUpload ? (
              <div className="backup-preview-box">
                <div className="backup-preview-summary">
                  <strong>
                    Ready to import {parsedUpload.backup.courses.length}{' '}
                    {parsedUpload.backup.courses.length === 1 ? 'course' : 'courses'}
                  </strong>
                  <span>
                    {totalModules} {totalModules === 1 ? 'module' : 'modules'} · {totalLessons}{' '}
                    {totalLessons === 1 ? 'lesson' : 'lessons'}
                    {parsedUpload.zipAssets.size > 0
                      ? ` · ${parsedUpload.zipAssets.size} bundled media file${
                          parsedUpload.zipAssets.size === 1 ? '' : 's'
                        }`
                      : ''}
                  </span>
                </div>

                <ul className="backup-preview-list">
                  {parsedUpload.backup.courses.slice(0, 6).map((c, idx) => (
                    <li key={`${c.title}-${idx}`}>
                      <span>{c.title}</span>
                      <span className="muted">
                        {c.modules?.length || 0} {c.modules?.length === 1 ? 'module' : 'modules'}
                      </span>
                    </li>
                  ))}
                  {parsedUpload.backup.courses.length > 6 ? (
                    <li className="muted">
                      + {parsedUpload.backup.courses.length - 6} more course(s)
                    </li>
                  ) : null}
                </ul>

                {parsedUpload.zipAssets.size > 0 ? (
                  <div className="field-group">
                    <label htmlFor="backup-asset-mode">Bundled Media Handling</label>
                    <select
                      id="backup-asset-mode"
                      value={assetMode}
                      disabled={isBusy}
                      onChange={(e) =>
                        setAssetMode(e.target.value as 'relative-only' | 'all' | 'none')
                      }
                    >
                      <option value="relative-only">
                        Keep live Cloudinary/external URLs; restore local /uploads files (Recommended)
                      </option>
                      <option value="all">
                        Re-upload all bundled media files into current storage
                      </option>
                      <option value="none">Do not re-upload media (keep original URLs only)</option>
                    </select>
                  </div>
                ) : null}

                <div className="backup-preview-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isBusy}
                    onClick={() => {
                      setParsedUpload(null);
                      setSelectedFileName('');
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    id="btn-confirm-import-backup"
                    className="btn btn-primary btn-sm"
                    disabled={isBusy}
                    onClick={() => void handleConfirmImport()}
                  >
                    <Upload size={14} />
                    <span>Import Courses</span>
                  </button>
                </div>
              </div>
            ) : null}
          </section>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
