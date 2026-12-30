import { useEffect, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { api } from '../api';

interface CourseModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialValues?: {
    title: string;
    subtitle: string;
    category: string;
    description: string;
    coverImage: string;
  };
  onClose: () => void;
  onSubmit: (values: {
    title: string;
    subtitle: string;
    category: string;
    description: string;
    coverImage: string;
  }) => Promise<void>;
}

const PRESET_COVERS = [
  { label: 'Accessibility Studio', url: '/seed/accessibility-cover.jpg' },
  { label: 'Typography & Grid', url: '/seed/typography-cover.jpg' },
  { label: 'Closed Captions', url: '/seed/cc-banner.jpg' }
];

export function CourseModal({ open, mode, initialValues, onClose, onSubmit }: CourseModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState('General');
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(initialValues?.title || '');
    setSubtitle(initialValues?.subtitle || '');
    setCategory(initialValues?.category || 'General');
    setDescription(initialValues?.description || '');
    setCoverImage(initialValues?.coverImage || '/seed/accessibility-cover.jpg');
    setError(null);
  }, [open, initialValues]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a course title.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        title: title.trim(),
        subtitle: subtitle.trim(),
        category: category.trim() || 'General',
        description: description.trim(),
        coverImage: coverImage.trim()
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save course');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCoverUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadFile(file);
      setCoverImage(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="course-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="course-modal-title">{mode === 'create' ? 'Create New Course' : 'Edit Course Details'}</h2>
          <button type="button" className="icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="modal-form">
          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          <div className="field-group">
            <label htmlFor="course-title-input">Course Title</label>
            <input
              id="course-title-input"
              type="text"
              className="input-field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Digital Multimedia Accessibility"
              autoFocus
            />
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label htmlFor="course-subtitle-input">Subtitle</label>
              <input
                id="course-subtitle-input"
                type="text"
                className="input-field"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Short focus summary..."
              />
            </div>
            <div className="field-group">
              <label htmlFor="course-category-input">Category</label>
              <input
                id="course-category-input"
                type="text"
                className="input-field"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g., Accessibility, Design, Engineering"
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="course-desc-input">Description</label>
            <textarea
              id="course-desc-input"
              className="textarea-field"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this course covers..."
            />
          </div>

          <div className="field-group">
            <label htmlFor="course-cover-input">Cover Image</label>
            <div className="input-with-action">
              <input
                id="course-cover-input"
                type="text"
                className="input-field"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                placeholder="/seed/accessibility-cover.jpg or URL..."
              />
              <label className="btn btn-secondary upload-label">
                {uploading ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleCoverUpload(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <div className="preset-cover-row">
              {PRESET_COVERS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  className={`preset-chip ${coverImage === preset.url ? 'active' : ''}`}
                  onClick={() => setCoverImage(preset.url)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : mode === 'create' ? 'Create Course' : 'Save Details'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
