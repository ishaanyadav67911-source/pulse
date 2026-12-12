import { Bell, Check, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatConversationTime } from '../lib/time';
import { markNotificationRead } from '../services/pulseService';
import { NotificationItem } from '../types/pulse';

interface NotificationsPopoverProps {
  open: boolean;
  onClose: () => void;
  onNavigateTarget: (item: NotificationItem) => void;
}

export function NotificationsPopover({
  open,
  onClose,
  onNavigateTarget,
}: NotificationsPopoverProps) {
  const { profile, notifications } = useAuth();
  if (!open || !profile) return null;

  return (
    <div className="fixed inset-0 z-50 md:inset-auto md:left-20 md:bottom-4 md:top-auto flex items-end md:items-start justify-center p-4 md:p-0">
      <div
        className="fixed inset-0 bg-[var(--p-backdrop)] md:bg-transparent"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="glass-panel relative z-10 w-full max-w-sm rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--p-border)] bg-[var(--p-panel)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[var(--p-signal)]" />
            <h3 className="font-display text-sm font-semibold text-[var(--p-text)]">Notifications</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[var(--p-border)]">
          {notifications.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--p-muted)]">
              No notifications yet. Missed calls and alerts appear here in real time.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3.5 flex items-start justify-between gap-3 transition-colors ${
                  n.read ? 'opacity-65' : 'bg-[var(--p-accent-soft)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!n.read) void markNotificationRead(profile.uid, n.id);
                    onNavigateTarget(n);
                    onClose();
                  }}
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-xs font-semibold text-[var(--p-text)] truncate">{n.title}</p>
                  <p className="text-xs text-[var(--p-muted)] line-clamp-2 mt-0.5">{n.body}</p>
                  <p className="text-[10px] text-[var(--p-muted)] font-mono-tabular mt-1">
                    {formatConversationTime(n.createdAt)}
                  </p>
                </button>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(profile.uid, n.id)}
                    title="Mark as read"
                    className="p-1.5 rounded-lg bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border)] text-[var(--p-signal)] shrink-0 transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
