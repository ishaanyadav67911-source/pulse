import { useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { CheckCircle2, Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PulseLogo } from './PulseLogo';

export function VerifyEmailView() {
  const { firebaseUser, refreshUserToken, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    setFeedback(null);
    setError(null);
    try {
      const verified = await refreshUserToken();
      if (!verified) {
        setFeedback('Email is not verified yet. Open the link in your inbox, then check again.');
      }
    } catch {
      setError('Could not refresh verification status. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (!firebaseUser) return;
    setResending(true);
    setFeedback(null);
    setError(null);
    try {
      await sendEmailVerification(firebaseUser);
      setFeedback('Verification link re-sent to your inbox.');
    } catch {
      setError('Please wait a minute before requesting another verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text)] flex items-center justify-center p-5 sm:p-6">
      <div className="w-full max-w-md space-y-5">
        <div className="flex justify-center">
          <PulseLogo size="sm" showWordmark />
        </div>
        <div className="glass-panel rounded-2xl p-7 sm:p-8 space-y-6">
          <div className="h-12 w-12 rounded-2xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)]">
            <MailCheck className="w-6 h-6" />
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-2xl font-semibold text-[var(--p-text)]">
              Verify your email
            </h1>
            <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">
              PULSE enforces verified identities on all Firestore operations. We sent a verification
              link to <span className="text-[var(--p-text)] font-medium">{firebaseUser?.email}</span>.
            </p>
          </div>

          {feedback && (
            <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] p-3.5 text-xs text-[var(--p-signal)] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{feedback}</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3.5 text-xs text-[var(--p-danger)]">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={checking}
              onClick={handleCheck}
              className="p-btn-primary w-full min-h-[44px] py-2.5 px-4 rounded-xl disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              {checking ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              I Verified My Email
            </button>

            <button
              type="button"
              disabled={resending}
              onClick={handleResend}
              className="p-btn-secondary w-full min-h-[44px] py-2.5 px-4 rounded-xl disabled:opacity-60 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              {resending ? 'Sending...' : 'Resend Verification Email'}
            </button>

            <button
              type="button"
              onClick={logout}
              className="w-full min-h-[40px] py-2 text-xs text-[var(--p-muted)] hover:text-[var(--p-text)] transition-colors flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
