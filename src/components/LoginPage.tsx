import { useState } from 'react';
import { BookOpen, Loader2, Lock } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

interface LoginPageProps {
  onLoggedIn: (user: User) => void;
}

export function LoginPage({ onLoggedIn }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.login(email.trim(), password);
      onLoggedIn(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark" aria-hidden="true">
            <BookOpen size={22} />
          </div>
          <div>
            <h1 className="login-title">Course Studio</h1>
            <p className="login-subtitle">Sign in to access your courses</p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="login-form">
          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          <div className="field-group">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              className="input-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              autoFocus
            />
          </div>

          <div className="field-group">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              className="input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </div>

          <button type="submit" id="btn-login-submit" className="btn btn-primary full-width" disabled={loading}>
            {loading ? <Loader2 size={16} className="spin" /> : <Lock size={15} />}
            <span>{loading ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <div className="login-demo-box">
          <span className="login-demo-label">Demo Accounts (click to fill):</span>
          <div className="login-demo-actions">
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => fillDemo('admin@coursestudio.local', 'admin123')}
            >
              Admin
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => fillDemo('learner@coursestudio.local', 'learner123')}
            >
              Learner (Read-Only)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
