import { CheckCircle2, ExternalLink, Shield, Sparkles, X } from 'lucide-react';
import { firebaseProjectId, firestoreDatabaseId } from '../lib/firebase';

interface SetupGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function SetupGuideModal({ open, onClose }: SetupGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--p-backdrop)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-guide-title"
    >
      <div className="glass-panel max-w-2xl w-full rounded-2xl p-6 sm:p-8 max-h-[88vh] overflow-y-auto space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="setup-guide-title" className="text-xl font-display font-semibold text-[var(--p-text)]">
              Firebase Spark Setup & Architecture
            </h2>
            <p className="text-sm text-[var(--p-muted)] mt-1">
              Configured for zero-cost operation without Cloud Storage, Cloud Functions, or paid APIs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="p-2 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm text-[var(--p-text-secondary)]">
          <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-4 space-y-2">
            <div className="flex items-center gap-2 font-medium text-[var(--p-text)]">
              <Shield className="w-4 h-4 text-[var(--p-accent-text)]" />
              <span>1. Enable Email & Password Sign-In</span>
            </div>
            <p className="text-[var(--p-muted)] leading-relaxed">
              Google Sign-In is provisioned automatically. To use Email & Password registration and
              login, enable the provider in your Firebase Console:
            </p>
            <ol className="list-decimal list-inside space-y-1 text-[var(--p-text-secondary)] pl-1">
              <li>
                Open Firebase Console for project{' '}
                <code className="font-mono-tabular text-[var(--p-signal)]">{firebaseProjectId}</code>
              </li>
              <li>Go to Authentication → Sign-in method → Add new provider</li>
              <li>Select Email/Password, enable it, and save</li>
              <li>Verify your app domain is listed under Authentication → Settings → Authorized domains</li>
            </ol>
            <a
              href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--p-signal)] hover:opacity-80 pt-1"
            >
              Open Authentication Providers
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-4 space-y-2">
            <div className="flex items-center gap-2 font-medium text-[var(--p-text)]">
              <CheckCircle2 className="w-4 h-4 text-[var(--p-signal)]" />
              <span>2. Spark Plan Compatibility Guarantees</span>
            </div>
            <ul className="space-y-1.5 text-[var(--p-muted)]">
              <li>
                • Cloud Firestore database:{' '}
                <code className="font-mono-tabular text-[var(--p-text)]">{firestoreDatabaseId}</code>
              </li>
              <li>• Zero Firebase Cloud Storage: compressed avatars, voice notes, and attachments stay safely under 360 KB inside Firestore</li>
              <li>• Zero Cloud Functions: WebRTC P2P calling uses Firestore signaling + free Google STUN servers</li>
              <li>• Zero-Trust Rules: users can only read/write conversations, communities, and calls they belong to</li>
            </ul>
          </div>

          <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-4 space-y-2">
            <div className="flex items-center gap-2 font-medium text-[var(--p-text)]">
              <Sparkles className="w-4 h-4 text-[var(--p-accent-text)]" />
              <span>3. Server-Side Gemini AI Endpoints</span>
            </div>
            <p className="text-[var(--p-muted)] leading-relaxed">
              Smart replies, rewriting, translation, summarization, personal assistant chat, and AI conversation search run through Express routes{' '}
              <code className="font-mono-tabular text-[var(--p-text)]">/api/ai/*</code> using{' '}
              <code className="font-mono-tabular text-[var(--p-text)]">GEMINI_API_KEY</code> on the server.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="p-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
