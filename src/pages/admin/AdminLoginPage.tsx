import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';
import { useAppState } from '../../context/AppStateContext';
import { useAuth } from '../../context/AuthContext';

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AdminLoginPage() {
  const {
    loading: authLoading,
    isAuthenticated,
    isAdmin,
    email: userEmail,
  } = useAuth();
  const {
    adminSessionExpired,
    siteSettings,
    signInWithGoogle,
    signInWithEmail,
    logoutUser,
    reportUnauthorizedAdminLogin,
  } = useAppState();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [lockedUntilMs, setLockedUntilMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const handlingNonAdminRef = useRef(false);

  const isLocked = Boolean(lockedUntilMs && lockedUntilMs > nowMs);
  const remainingLockSec = isLocked && lockedUntilMs ? Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)) : 0;

  useEffect(() => {
    if (!lockedUntilMs) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockedUntilMs) {
        setLockedUntilMs(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockedUntilMs]);

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;

    if (isAdmin && !adminSessionExpired) {
      navigate('/admin/dashboard', { replace: true });
      return;
    }

    if (!isAdmin && !handlingNonAdminRef.current) {
      handlingNonAdminRef.current = true;
      (async () => {
        const res = await reportUnauthorizedAdminLogin(
          userEmail || email || 'unknown',
          'non_admin_sign_in'
        );
        await logoutUser();
        if (res.lockedUntilMs) {
          setLockedUntilMs(res.lockedUntilMs);
          setNowMs(Date.now());
        } else if (res.retryAfterSec) {
          setLockedUntilMs(Date.now() + res.retryAfterSec * 1000);
          setNowMs(Date.now());
        }
        setError(
          res.status === 429
            ? res.message
            : `${res.message}${
                res.remainingAttempts !== undefined
                  ? ` (${res.remainingAttempts} attempt${res.remainingAttempts === 1 ? '' : 's'} remaining before lockout)`
                  : ''
              }`
        );
        handlingNonAdminRef.current = false;
      })();
    }
  }, [
    authLoading,
    isAuthenticated,
    isAdmin,
    adminSessionExpired,
    userEmail,
    email,
    navigate,
    reportUnauthorizedAdminLogin,
    logoutUser,
  ]);

  const handleGoogle = async () => {
    if (isLocked) return;
    setError('');
    setSubmitting(true);
    const res = await signInWithGoogle();
    setSubmitting(false);
    if (!res.ok && res.error) {
      setError(res.error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid verified administrator email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await signInWithEmail(trimmed, password);
    setSubmitting(false);
    if (!res.ok) {
      const attempt = await reportUnauthorizedAdminLogin(trimmed, 'failed_password_attempt');
      if (attempt.lockedUntilMs) {
        setLockedUntilMs(attempt.lockedUntilMs);
        setNowMs(Date.now());
      } else if (attempt.retryAfterSec) {
        setLockedUntilMs(Date.now() + attempt.retryAfterSec * 1000);
        setNowMs(Date.now());
      }
      setError(
        attempt.status === 429
          ? attempt.message
          : `${res.error ?? 'Authentication failed.'}${
              attempt.remainingAttempts !== undefined
                ? ` (${attempt.remainingAttempts} attempt${attempt.remainingAttempts === 1 ? '' : 's'} left)`
                : ''
            }`
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[var(--bg)] text-[var(--text)] p-6 theme-transition">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to {siteSettings.siteName}</span>
        </Link>
        <ThemeSwitcher compact />
      </div>

      <div className="w-full max-w-md mx-auto my-auto py-8">
        <div
          className="p-6 sm:p-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-5"
          style={{ boxShadow: 'var(--shadow-lg)' }}
        >
          <div className="space-y-2 text-center">
            <div
              className="w-12 h-12 rounded-[var(--radius)] mx-auto flex items-center justify-center"
              style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
            >
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[var(--text)]">
              Restricted Console Sign-In
            </h1>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Verified Owner and invited administrator credentials only. Failed attempts are logged and rate-limited.
            </p>
          </div>

          {adminSessionExpired && isAuthenticated && isAdmin && (
            <div
              role="alert"
              className="p-3.5 rounded-[var(--radius)] border border-[var(--border)] flex items-start gap-2.5 text-xs"
              style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>Your previous admin session expired. Sign out and re-authenticate to continue.</p>
                <button
                  type="button"
                  onClick={() => logoutUser()}
                  className="px-3 py-1 rounded font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
                >
                  Clear Expired Session
                </button>
              </div>
            </div>
          )}

          {isLocked && (
            <div
              role="alert"
              className="p-3.5 rounded-[var(--radius)] border border-[var(--border)] flex items-start gap-2.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Temporary Lockout Active (429)</div>
                <p className="mt-0.5">
                  Too many failed or unauthorized attempts. Try again in{' '}
                  <span className="font-mono font-bold tabular-nums">{remainingLockSec}s</span>.
                </p>
              </div>
            </div>
          )}

          {error && !isLocked && (
            <div
              role="alert"
              className="p-3.5 rounded-[var(--radius)] border border-[var(--border)] flex items-start gap-2.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={submitting || isLocked}
            onClick={handleGoogle}
            className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <GoogleIcon />
            <span>Continue with Verified Google Account</span>
          </button>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-[var(--border)]" />
            <span className="shrink mx-3 text-[11px] uppercase tracking-wider font-medium text-[var(--text-muted)]">
              Or email & password
            </span>
            <div className="flex-grow border-t border-[var(--border)]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="adm-login-email" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Administrator Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="adm-login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isLocked}
                  placeholder="admin@domain.com"
                  required
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)] disabled:opacity-50"
                />
              </div>
            </div>

            <div>
              <label htmlFor="adm-login-password" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="adm-login-password"
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLocked}
                  placeholder="Enter password"
                  required
                  className="w-full pl-9 pr-10 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)] disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || isLocked}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isLocked ? `Locked (${remainingLockSec}s)` : 'Verify & Enter Console'}</span>
            </button>
          </form>
        </div>
      </div>

      <div className="text-center text-xs text-[var(--text-muted)]">
        Server-verified RBAC · Custom Claims & IP Rate Limiting Enabled
      </div>
    </div>
  );
}
