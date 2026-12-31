import { useEffect, useState } from 'react';
import { Loader2, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../api';
import type { User, UserRole } from '../types';

interface UsersModalProps {
  open: boolean;
  currentUserId: string;
  onClose: () => void;
}

export function UsersModal({ open, currentUserId, onClose }: UsersModalProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('learner');
  const [creating, setCreating] = useState(false);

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
      void loadUsers();
    }
  }, [open]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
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
        role
      });
      setUsers((prev) => [...prev, created]);
      setName('');
      setEmail('');
      setPassword('');
      setRole('learner');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleToggle = async (target: User) => {
    const nextRole: UserRole = target.role === 'admin' ? 'learner' : 'admin';
    try {
      const updated = await api.updateUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role');
    }
  };

  const handleDelete = async (target: User) => {
    if (!window.confirm(`Remove user "${target.name}" (${target.email})?`)) return;
    try {
      await api.deleteUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="users-modal-title">
      <div className="modal-card modal-card-wide">
        <div className="modal-header">
          <div className="modal-title-with-icon">
            <Users size={18} />
            <h2 id="users-modal-title">Manage Users</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-form">
          {error ? (
            <div className="editor-error" role="alert">
              {error}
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
                  return (
                    <div key={u.id} className="user-row">
                      <div className="user-row-info">
                        <div className="user-row-name">
                          <span>{u.name}</span>
                          {isSelf ? <span className="user-self-tag">You</span> : null}
                        </div>
                        <span className="user-row-email">{u.email}</span>
                      </div>
                      <div className="user-row-actions">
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
                          className="icon-btn danger"
                          disabled={isSelf}
                          title={isSelf ? 'Cannot delete yourself' : `Delete ${u.name}`}
                          onClick={() => void handleDelete(u)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
