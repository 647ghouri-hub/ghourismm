import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, User, Zap } from 'lucide-react';
import { ThemeSwitcher } from '../../components/ui/ThemeSwitcher';
import { useAppState } from '../../context/AppStateContext';
import { useAuth } from '../../context/AuthContext';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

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

function AuthShell({ title, subtitle, children }: AuthShellProps) {
  const { siteSettings } = useAppState();
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[var(--bg)] text-[var(--text)] theme-transition">
      {/* Left Brand Showcase */}
      <div
        className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10 relative overflow-hidden"
        style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
      >
        <div>
          <Link to="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight">
            {siteSettings.logoUrl ? (
              <img
                src={siteSettings.logoUrl}
                alt={siteSettings.siteName}
                className="w-8 h-8 rounded-lg object-cover border border-white/20"
              />
            ) : (
              <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </span>
            )}
            <span className="font-display">{siteSettings.siteName}</span>
          </Link>
        </div>

        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-display font-bold leading-tight text-balance">
            Manage every social campaign and reseller order from one fast console.
          </h2>
          <p className="text-sm opacity-90 leading-relaxed">
            Real-time order tracking, transparent wholesale pricing per 1,000 units, and automated API fulfillment built for growing agencies.
          </p>
          <ul className="space-y-3 text-sm">
            {[
              'Instant start on 860+ verified social services',
              'Automated partial refunds & refill guarantees',
              'Drop-in v2 JSON API for reseller storefronts',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs opacity-75">© 2026 {siteSettings.siteName} Systems</p>
      </div>

      {/* Right Form Panel */}
      <div className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <ThemeSwitcher compact />
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-8">
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">{title}</h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">{subtitle}</p>
          <div className="mt-7">{children}</div>
        </div>

        <div className="text-center text-xs text-[var(--text-muted)]">
          Protected by Firebase Authentication & server-verified ledger controls.
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { loading, isAuthenticated, isAdmin, user: firebaseUser } = useAuth();
  const { signInWithGoogle, signInWithEmail } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectFrom = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && isAuthenticated) {
      if (isAdmin) {
        navigate(
          redirectFrom && redirectFrom.startsWith('/admin') && redirectFrom !== '/admin/login'
            ? redirectFrom
            : '/admin/dashboard',
          { replace: true }
        );
      } else {
        navigate(redirectFrom && !redirectFrom.startsWith('/admin') ? redirectFrom : '/dashboard', {
          replace: true,
        });
      }
    }
  }, [loading, isAuthenticated, isAdmin, navigate, redirectFrom]);

  const handleGoogle = async () => {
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
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await signInWithEmail(email, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Unable to sign in.');
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to access your campaign dashboard, active orders, and wallet balance."
    >
      <div className="space-y-4">
        <button
          type="button"
          disabled={submitting}
          onClick={handleGoogle}
          className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] transition-colors cursor-pointer disabled:opacity-60"
        >
          <GoogleIcon />
          <span>Continue with Google</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-[var(--border)]" />
          <span className="shrink mx-3 text-[11px] uppercase tracking-wider font-medium text-[var(--text-muted)]">
            Or with email
          </span>
          <div className="flex-grow border-t border-[var(--border)]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius)] text-xs font-medium leading-relaxed"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              {error}
            </div>
          )}
          {firebaseUser && !firebaseUser.emailVerified && (
            <div
              className="p-3 rounded-[var(--radius)] text-xs font-medium leading-relaxed"
              style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning-text)' }}
            >
              Email verification is pending. Google Sign-In automatically verifies your email for instant access.
            </div>
          )}
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@agency.co"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="block text-xs font-semibold text-[var(--text)]">
                Password
              </label>
              <Link to="/forgot-password" className="text-xs font-medium text-[var(--primary)] hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="login-password"
                type={showPwd ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="w-full pl-9 pr-10 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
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
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Sign In</span>
            {!submitting && <ArrowRight className="w-4 h-4" />}
          </button>

          <p className="text-sm text-[var(--text-muted)] text-center pt-2">
            New here?{' '}
            <Link to="/signup" className="font-semibold text-[var(--primary)] hover:underline">
              Create an account
            </Link>
          </p>
        </form>
      </div>
    </AuthShell>
  );
}

export function SignupPage() {
  const { loading, isAuthenticated, isAdmin } = useAuth();
  const { signInWithGoogle, signUpWithEmail } = useAppState();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && isAuthenticated) {
      navigate(isAdmin ? '/admin/dashboard' : '/dashboard', { replace: true });
    }
  }, [loading, isAuthenticated, isAdmin, navigate]);

  const handleGoogle = async () => {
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
    if (!name.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!email.includes('@')) {
      setError('Please enter a valid work email.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await signUpWithEmail(name, email, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Failed to create account.');
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start ordering wholesale social campaigns in under 60 seconds."
    >
      <div className="space-y-4">
        <button
          type="button"
          disabled={submitting}
          onClick={handleGoogle}
          className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card-hover)] text-[var(--text)] transition-colors cursor-pointer disabled:opacity-60"
        >
          <GoogleIcon />
          <span>Sign Up with Google</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-[var(--border)]" />
          <span className="shrink mx-3 text-[11px] uppercase tracking-wider font-medium text-[var(--text-muted)]">
            Or register with email
          </span>
          <div className="flex-grow border-t border-[var(--border)]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius)] text-xs font-medium leading-relaxed"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              {error}
            </div>
          )}
          <div>
            <label htmlFor="signup-name" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="signup-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@agency.co"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Password (min. 8 characters)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="signup-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Create Account</span>
            {!submitting && <ArrowRight className="w-4 h-4" />}
          </button>

          <p className="text-sm text-[var(--text-muted)] text-center pt-2">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-[var(--primary)] hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { sendPasswordReset, showToast } = useAppState();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) return;
    setError('');
    setSubmitting(true);
    const res = await sendPasswordReset(email);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Unable to dispatch reset link.');
      return;
    }
    setSent(true);
    showToast('success', 'Reset instructions sent', `Check ${email} for your password recovery link.`);
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your account email and we will send a secure recovery link."
    >
      {sent ? (
        <div className="p-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold" style={{ color: 'var(--success-text)' }}>
            <CheckCircle2 className="w-5 h-5" />
            <span>Recovery link dispatched</span>
          </div>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            If an account exists for <strong className="text-[var(--text)]">{email}</strong>, password reset instructions will arrive within 1 minute.
          </p>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--primary)] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Sign In</span>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius)] text-xs font-medium"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
            >
              {error}
            </div>
          )}
          <div>
            <label htmlFor="reset-email" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Account Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@agency.co"
                required
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Send Reset Link</span>
          </button>

          <p className="text-sm text-[var(--text-muted)] text-center pt-2">
            Remembered your password?{' '}
            <Link to="/login" className="font-semibold text-[var(--primary)] hover:underline">
              Back to Sign In
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
