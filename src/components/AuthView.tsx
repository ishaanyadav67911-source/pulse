import React, { useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  formatAuthError,
  validateDisplayName,
  validateEmail,
  validatePassword,
} from '../lib/validation';
import { PulseLogo } from './PulseLogo';
import { SetupGuideModal } from './SetupGuideModal';

interface AuthViewProps {
  initialMode: 'signin' | 'signup';
  onBack: () => void;
}

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthView({ initialMode, onBack }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providerDisabled, setProviderDisabled] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const passwordChecks = useMemo(() => {
    const hasLength = password.length >= 6;
    const hasStrongLength = password.length >= 10;
    const hasMixed = /[A-Za-z]/.test(password) && /\d/.test(password);
    return { hasLength, hasStrongLength, hasMixed };
  }, [password]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setProviderDisabled(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setProviderDisabled(false);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMsg(emailErr);
      return;
    }

    if (mode === 'reset') {
      setSubmitting(true);
      try {
        await sendPasswordResetEmail(auth, email.trim());
        setInfoMsg('Password reset link sent. Check your inbox.');
      } catch (err) {
        const formatted = formatAuthError(err);
        setErrorMsg(formatted.message);
        setProviderDisabled(Boolean(formatted.isProviderDisabled));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const passwordErr = validatePassword(password);
    if (passwordErr) {
      setErrorMsg(passwordErr);
      return;
    }

    if (mode === 'signup') {
      const nameErr = validateDisplayName(displayName);
      if (nameErr) {
        setErrorMsg(nameErr);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        await sendEmailVerification(cred.user);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      const formatted = formatAuthError(err);
      setErrorMsg(formatted.message);
      setProviderDisabled(Boolean(formatted.isProviderDisabled));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setProviderDisabled(false);
    setSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      const formatted = formatAuthError(err);
      setErrorMsg(formatted.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text)] flex flex-col justify-center items-center p-5 sm:p-6 relative overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80"
        style={{
          background:
            'radial-gradient(ellipse 60% 60% at 50% 0%, rgba(102, 88, 246, 0.14), transparent 72%)',
        }}
      />

      <div className="w-full max-w-md space-y-5 relative z-10">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-2.5 -ml-2.5 rounded-xl inline-flex items-center gap-2 text-xs font-medium text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to PULSE
          </button>
          <PulseLogo size="sm" showWordmark />
        </div>

        <div className="glass-panel rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)]">
              {mode === 'signin' && 'Sign in to PULSE'}
              {mode === 'signup' && 'Create your PULSE account'}
              {mode === 'reset' && 'Reset your password'}
            </h1>
            <p className="text-sm text-[var(--p-text-secondary)]">
              {mode === 'signin' && 'Access your real-time conversations, calls, and permanent PULSE ID.'}
              {mode === 'signup' && 'Register with email and verify your identity to begin.'}
              {mode === 'reset' && 'Enter your email address to receive a password reset link.'}
            </p>
          </div>

          {mode !== 'reset' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)]">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`min-h-[38px] py-2 rounded-lg text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                  mode === 'signin'
                    ? 'bg-[var(--p-accent)] text-white shadow-sm'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`min-h-[38px] py-2 rounded-lg text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                  mode === 'signup'
                    ? 'bg-[var(--p-accent)] text-white shadow-sm'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3.5 text-xs text-[var(--p-danger)] space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{errorMsg}</p>
              </div>
              {providerDisabled && (
                <button
                  type="button"
                  onClick={() => setSetupOpen(true)}
                  className="text-[var(--p-signal)] font-medium underline underline-offset-2"
                >
                  View Email/Password Firebase Console setup steps
                </button>
              )}
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] p-3.5 text-xs text-[var(--p-signal)]">
              {infoMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-medium text-[var(--p-text-secondary)]"
                >
                  Display Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Mercer"
                    maxLength={50}
                    required
                    className="p-input w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl text-sm"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[var(--p-text-secondary)]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  maxLength={160}
                  required
                  className="p-input w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[var(--p-text-secondary)]"
                  >
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs font-medium text-[var(--p-signal)] hover:underline transition-colors"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    minLength={6}
                    required
                    className="p-input w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-xl text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--p-muted)] hover:text-[var(--p-text)]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'signup' && password.length > 0 && (
                  <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-3 space-y-1.5 text-[11px]">
                    <div
                      className={`flex items-center gap-1.5 ${
                        passwordChecks.hasLength
                          ? 'text-[var(--p-success)]'
                          : 'text-[var(--p-muted)]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>At least 6 characters (required)</span>
                    </div>
                    <div
                      className={`flex items-center gap-1.5 ${
                        passwordChecks.hasMixed
                          ? 'text-[var(--p-success)]'
                          : 'text-[var(--p-muted)]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Letters and numbers recommended</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="p-btn-primary w-full min-h-[46px] py-2.5 px-4 rounded-xl disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'signin' && 'Sign In'}
              {mode === 'signup' && 'Create Account'}
              {mode === 'reset' && 'Send Reset Link'}
            </button>
          </form>

          {mode === 'reset' ? (
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full min-h-[40px] text-center text-xs text-[var(--p-muted)] hover:text-[var(--p-text)] transition-colors"
            >
              Return to Sign In
            </button>
          ) : (
            <>
              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-[var(--p-border)]" />
                <span className="px-3 text-xs text-[var(--p-muted)]">or</span>
                <div className="flex-grow border-t border-[var(--p-border)]" />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="p-btn-secondary w-full min-h-[44px] py-2.5 px-4 rounded-xl disabled:opacity-60 text-sm font-medium flex items-center justify-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
                Continue with Google
              </button>
            </>
          )}
        </div>
      </div>

      <SetupGuideModal open={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}
