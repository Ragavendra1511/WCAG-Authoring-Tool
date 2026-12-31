import { useEffect, useState } from 'react';
import { BookOpen, KeyRound, Loader2, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../api';
import type { CourseSummary, User, UserRole } from '../types';
import { ActionDialog } from './ActionDialog';

interface UsersModalProps {
  open: boolean;
  currentUserId: string;
  courses: CourseSummary[];
  onClose: () => void;
  onAccessUpdated: () => Promise<void>;
}

export function UsersModal({
  open,
  currentUserId,
  courses,
  onClose,
  onAccessUpdated
}: UsersModalProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('learner');
  const [newUserCourseIds, setNewUserCourseIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  const [coursesUserId, setCoursesUserId] = useState<string | null>(null);
  const [editingCourseIds, setEditingCourseIds] = useState<string[]>([]);
  const [savingCourses, setSavingCourses] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState<User | null>(null);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setStatusMessage(null);
      setResetUserId(null);
      setResetPasswordVal('');
      setCoursesUserId(null);
      setNewUserCourseIds([]);
      void loadUsers();
    }
  }, [open]);

  if (!open) return null;

  const toggleNewCourse = (courseId: string) => {
    setNewUserCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  };

  const toggleEditCourse = (courseId: string) => {
    setEditingCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    if (!name.trim() || !email.trim() || password.length < 6) {
      setError('Name, email, and a password of at least 6 characters are required.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await api.createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        courseIds: role === 'learner' ? newUserCourseIds : []
      });
      setUsers((prev) => [...prev, created]);
      setName('');
      setEmail('');
      setPassword('');
      setRole('learner');
      setNewUserCourseIds([]);
      setStatusMessage(`Added ${created.name} (${created.role}).`);
      await onAccessUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleToggle = async (target: User) => {
    const nextRole: UserRole = target.role === 'admin' ? 'learner' : 'admin';
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await api.updateUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      await onAccessUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role');
    }
  };

  const handlePasswordReset = async (target: User) => {
    if (resetPasswordVal.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setError(null);
    setStatusMessage(null);
    try {
      await api.updateUser(target.id, { password: resetPasswordVal });
      setResetUserId(null);
      setResetPasswordVal('');
      setStatusMessage(`Password updated for ${target.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password');
    }
  };

  const handleSaveUserCourses = async (target: User) => {
    setSavingCourses(true);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await api.setUserCourses(target.id, editingCourseIds);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setCoursesUserId(null);
      setStatusMessage(`Updated course access for ${target.name}.`);
      await onAccessUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update course access');
    } finally {
      setSavingCourses(false);
    }
  };

  const handleDelete = (target: User) => {
    setDeleteUserTarget(target);
  };

  const confirmDeleteUser = async (target: User) => {
    setError(null);
    setStatusMessage(null);
    await api.deleteUser(target.id);
    setUsers((prev) => prev.filter((u) => u.id !== target.id));
    await onAccessUpdated();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="users-modal-title">
      <div className="modal-card modal-card-wide">
        <div className="modal-header">
          <div className="modal-title-with-icon">
            <Users size={18} />
            <h2 id="users-modal-title">Manage Users & Course Access</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-form modal-form-scroll">
          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          {statusMessage ? (
            <div className="editor-success" role="status">
              {statusMessage}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleCreate(e)} className="add-user-form">
            <div className="add-user-grid">
              <div className="field-group">
                <label htmlFor="new-user-name">Full Name</label>
                <input
                  id="new-user-name"
                  type="text"
                  className="input-field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jane Doe"
                />
              </div>
              <div className="field-group">
                <label htmlFor="new-user-email">Email</label>
                <input
                  id="new-user-email"
                  type="email"
                  className="input-field"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jane@example.com"
                />
              </div>
              <div className="field-group">
                <label htmlFor="new-user-password">Password</label>
                <input
                  id="new-user-password"
                  type="password"
                  className="input-field"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 chars"
                />
              </div>
              <div className="field-group">
                <label htmlFor="new-user-role">Role</label>
                <select
                  id="new-user-role"
                  className="input-field"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                >
                  <option value="learner">Learner (Read-Only)</option>
                  <option value="admin">Admin (Full Access)</option>
                </select>
              </div>
            </div>

            {role === 'learner' && courses.length > 0 ? (
              <div className="field-group">
                <label>Assign Courses (Optional)</label>
                <div className="course-pill-checks">
                  {courses.map((c) => {
                    const checked = newUserCourseIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`course-pill-check ${checked ? 'checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleNewCourse(c.id)}
                        />
                        <span>{c.title}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="add-user-submit-row">
              <button type="submit" className="btn btn-primary btn-sm" disabled={creating}>
                {creating ? <Loader2 size={14} className="spin" /> : <UserPlus size={14} />}
                <span>{creating ? 'Adding...' : 'Add User'}</span>
              </button>
            </div>
          </form>

          <div className="users-list-section">
            <h3 className="users-list-heading">Existing Users ({users.length})</h3>
            {loading ? (
              <p className="muted-text">Loading users...</p>
            ) : (
              <div className="users-list">
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const isResetting = resetUserId === u.id;
                  const isEditingCourses = coursesUserId === u.id;
                  const assignedCount = u.assignedCourseIds?.length || 0;

                  return (
                    <div key={u.id} className="user-row-wrap">
                      <div className="user-row">
                        <div className="user-row-info">
                          <div className="user-row-name">
                            <span>{u.name}</span>
                            {isSelf ? <span className="user-self-tag">You</span> : null}
                          </div>
                          <span className="user-row-email">{u.email}</span>
                        </div>
                        <div className="user-row-actions">
                          {u.role === 'learner' ? (
                            <button
                              type="button"
                              className={`btn btn-xs ${isEditingCourses ? 'btn-primary' : 'btn-secondary'}`}
                              title="Assign courses for this learner"
                              onClick={() => {
                                setResetUserId(null);
                                if (isEditingCourses) {
                                  setCoursesUserId(null);
                                } else {
                                  setCoursesUserId(u.id);
                                  setEditingCourseIds(u.assignedCourseIds || []);
                                }
                              }}
                            >
                              <BookOpen size={12} />
                              <span>
                                {assignedCount} {assignedCount === 1 ? 'Course' : 'Courses'}
                              </span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={`role-badge ${u.role === 'admin' ? 'admin' : 'learner'}`}
                            disabled={isSelf}
                            title={isSelf ? 'Cannot change your own role' : 'Click to toggle role'}
                            onClick={() => void handleRoleToggle(u)}
                          >
                            {u.role === 'admin' ? <Shield size={12} /> : null}
                            <span>{u.role === 'admin' ? 'Admin' : 'Learner'}</span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title={`Change password for ${u.name}`}
                            onClick={() => {
                              setCoursesUserId(null);
                              setResetUserId(isResetting ? null : u.id);
                              setResetPasswordVal('');
                              setError(null);
                            }}
                          >
                            <KeyRound size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            disabled={isSelf}
                            title={isSelf ? 'Cannot delete yourself' : `Delete ${u.name}`}
                            onClick={() => void handleDelete(u)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {isEditingCourses ? (
                        <div className="user-courses-assign-box">
                          <div className="course-pill-checks">
                            {courses.length === 0 ? (
                              <span className="muted-text">No courses created yet.</span>
                            ) : (
                              courses.map((c) => {
                                const checked = editingCourseIds.includes(c.id);
                                return (
                                  <label
                                    key={c.id}
                                    className={`course-pill-check ${checked ? 'checked' : ''}`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleEditCourse(c.id)}
                                    />
                                    <span>{c.title}</span>
                                  </label>
                                );
                              })
                            )}
                          </div>
                          <div className="user-courses-assign-actions">
                            <button
                              type="button"
                              className="btn btn-primary btn-xs"
                              disabled={savingCourses}
                              onClick={() => void handleSaveUserCourses(u)}
                            >
                              {savingCourses ? 'Saving...' : 'Save Courses'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => setCoursesUserId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {isResetting ? (
                        <div className="user-password-reset-row">
                          <input
                            type="password"
                            className="input-field"
                            value={resetPasswordVal}
                            onChange={(e) => setResetPasswordVal(e.target.value)}
                            placeholder="New password (min 6 chars)"
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void handlePasswordReset(u)}
                          >
                            Update
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setResetUserId(null);
                              setResetPasswordVal('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <ActionDialog
        open={Boolean(deleteUserTarget)}
        mode="confirm"
        danger
        title="Remove User"
        description={
          deleteUserTarget
            ? `Remove "${deleteUserTarget.name}" (${deleteUserTarget.email})? They will immediately lose access to Course Studio.`
            : undefined
        }
        confirmLabel="Remove User"
        onClose={() => setDeleteUserTarget(null)}
        onConfirm={async () => {
          if (deleteUserTarget) {
            await confirmDeleteUser(deleteUserTarget);
          }
        }}
      />
    </div>
  );
}
