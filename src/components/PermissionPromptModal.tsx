import { useEffect } from 'react';
import { AlertTriangle, Camera, Mic, ShieldCheck, Video, X } from 'lucide-react';
import { usePermissions } from '../context/PermissionContext';
import { getBrowserSettingsInstructions, PERMISSION_STATUS_LABELS } from '../lib/permissions';

export function PermissionPromptModal() {
  const { activePrompt, resolvePermissionPrompt, statuses, capabilities } = usePermissions();

  useEffect(() => {
    if (!activePrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        resolvePermissionPrompt(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePrompt, resolvePermissionPrompt]);

  if (!activePrompt) return null;

  const needsMic =
    activePrompt.kind === 'microphone' ||
    activePrompt.kind === 'voice-call' ||
    activePrompt.kind === 'video-call';
  const needsCam = activePrompt.kind === 'camera' || activePrompt.kind === 'video-call';

  const micStatus = statuses.microphone;
  const camStatus = statuses.camera;

  const isDenied =
    (needsMic && micStatus === 'denied') || (needsCam && camStatus === 'denied');
  const isUnsupported =
    !capabilities.isSecureContext ||
    (needsMic && micStatus === 'unsupported') ||
    (needsCam && camStatus === 'unsupported');

  const deniedKind =
    needsCam && camStatus === 'denied' ? 'camera' : 'microphone';

  const Icon =
    activePrompt.kind === 'video-call'
      ? Video
      : activePrompt.kind === 'camera'
      ? Camera
      : Mic;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--p-backdrop)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="perm-modal-title"
    >
      <div className="glass-panel w-full max-w-md rounded-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)] shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h2 id="perm-modal-title" className="font-display text-lg font-semibold text-[var(--p-text)]">
                {activePrompt.title}
              </h2>
              <p className="text-xs text-[var(--p-muted)] mt-0.5">Device permission check</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => resolvePermissionPrompt(false)}
            aria-label="Close permission prompt"
            className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[var(--p-text-secondary)] leading-relaxed">{activePrompt.description}</p>

        <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-3.5 space-y-2 text-xs">
          {needsMic && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--p-muted)]">Microphone status</span>
              <span className="font-medium text-[var(--p-text)]">
                {PERMISSION_STATUS_LABELS[micStatus]}
              </span>
            </div>
          )}
          {needsCam && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--p-muted)]">Camera status</span>
              <span className="font-medium text-[var(--p-text)]">
                {PERMISSION_STATUS_LABELS[camStatus]}
              </span>
            </div>
          )}
        </div>

        {isUnsupported && (
          <div className="rounded-xl bg-[var(--p-warning-soft)] border border-[var(--p-border)] p-3.5 text-xs text-[var(--p-warning)] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {!capabilities.isSecureContext
                ? 'Browser media permissions require a secure HTTPS or localhost connection.'
                : 'No compatible microphone or camera device was detected by your browser. Text messaging remains fully available.'}
            </p>
          </div>
        )}

        {!isUnsupported && isDenied && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-[var(--p-border)] p-3.5 text-xs text-[var(--p-danger)] space-y-1.5">
            <p className="font-semibold">Permission is currently blocked</p>
            <p className="leading-relaxed">{getBrowserSettingsInstructions(deniedKind)}</p>
          </div>
        )}

        {!isUnsupported && !isDenied && (
          <div className="flex items-start gap-2 text-xs text-[var(--p-muted)]">
            <ShieldCheck className="w-4 h-4 text-[var(--p-signal)] shrink-0 mt-0.5" />
            <span>
              PULSE only activates your hardware during active calls or recordings and releases
              all media tracks immediately when finished.
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => resolvePermissionPrompt(false)}
            className="p-btn-secondary min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium"
          >
            Not Now
          </button>
          {!isUnsupported && (
            <button
              type="button"
              onClick={() => resolvePermissionPrompt(true)}
              className="p-btn-primary min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold"
            >
              {isDenied ? 'Retry Permission' : activePrompt.confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
