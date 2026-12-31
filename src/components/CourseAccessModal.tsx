import { useEffect, useState } from 'react';
import { Check, Loader2, Users, X } from 'lucide-react';
import { api } from '../api';
import type { CourseSummary, User } from '../types';

interface CourseAccessModalProps {
  course: CourseSummary | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function CourseAccessModal({ course, onClose, onSaved }: CourseAccessModalProps) {
  const [learners, setLearners] = useState<User[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!course) return;
    setLoading(true);
    setError(null);
    Promise.all([api.listUsers(), api.getCourseAccess(course.id)])
      .then(([allUsers, access]) => {
        setLearners(allUsers.filter((u) => u.role === 'learner'));
        setSelectedIds(access.assignedUserIds);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load access list');
      })
      .finally(() => setLoading(false));
  }, [course?.id]);

  if (!course) return null;

  const toggleUser = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.setCourseAccess(course.id, selectedIds);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save access');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-access-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title-with-icon">
            <Users size={18} />
            <h2 id="course-access-title">Learner Access</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-form">
          <p className="muted-text">
            Select which learners can view <strong>{course.title}</strong>. Admins always have full
            access.
          </p>

          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          {loading ? (
            <p className="muted-text">Loading learners...</p>
          ) : learners.length === 0 ? (
            <div className="empty-blocks-box">
              <p>No learner accounts exist yet. Add learners in Manage Users first.</p>
            </div>
          ) : (
            <div className="access-checklist">
              <div className="access-checklist-actions">
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setSelectedIds(learners.map((l) => l.id))}
                >
                  Select All
                </button>
                <button type="button" className="link-btn" onClick={() => setSelectedIds([])}>
                  Clear All
                </button>
              </div>
              {learners.map((learner) => {
                const checked = selectedIds.includes(learner.id);
                return (
                  <label key={learner.id} className={`access-check-row ${checked ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleUser(learner.id)}
                    />
                    <div className="access-check-info">
                      <span className="access-check-name">{learner.name}</span>
                      <span className="access-check-sub">{learner.email}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={loading || saving || learners.length === 0}
              onClick={() => void handleSave()}
            >
              {saving ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
              <span>{saving ? 'Saving...' : 'Save Access'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
