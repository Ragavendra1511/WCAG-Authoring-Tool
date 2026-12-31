import { useState } from 'react';
import { BookOpen, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

interface LoginPageProps {
  needsSetup: boolean;
  onLoggedIn: (user: User) => void;
}

export function LoginPage({ needsSetup, onLoggedIn }: LoginPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup) {
      if (!name.trim() || !email.trim() || password.length < 8) {
        setError('Full name, email, and a password of at least 8 characters are required.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await api.setupAdmin({
          name: name.trim(),
          email: email.trim(),
          password
        });
        onLoggedIn(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Admin setup failed');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.login(email.trim(), password);
      onLoggedIn(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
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
            <p className="login-subtitle">
              {needsSetup
                ? 'Create your initial administrator account'
                : 'Sign in to access your courses'}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="login-form">
          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          {needsSetup ? (
            <div className="field-group">
              <label htmlFor="setup-name">Full Name</label>
              <input
                id="setup-name"
                type="text"
                className="input-field"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                autoFocus
              />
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
              autoFocus={!needsSetup}
            />
          </div>

          <div className="field-group">
            <label htmlFor="login-password">
              {needsSetup ? 'Password (min 8 characters)' : 'Password'}
            </label>
            <input
              id="login-password"
              type="password"
              className="input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
            />
          </div>

          {needsSetup ? (
            <div className="field-group">
              <label htmlFor="setup-confirm-password">Confirm Password</label>
              <input
                id="setup-confirm-password"
                type="password"
                className="input-field"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
              />
            </div>
          ) : null}

          <button
            type="submit"
            id="btn-login-submit"
            className="btn btn-primary full-width"
            disabled={loading}
          >
            {loading ? (
              <Loader2 size={16} className="spin" />
            ) : needsSetup ? (
              <ShieldCheck size={16} />
            ) : (
              <Lock size={15} />
            )}
            <span>
              {loading
                ? needsSetup
                  ? 'Creating Admin...'
                  : 'Signing in...'
                : needsSetup
                  ? 'Create Admin Account'
                  : 'Sign In'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
