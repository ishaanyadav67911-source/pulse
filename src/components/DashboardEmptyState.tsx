import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  Fingerprint,
  MessageSquarePlus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';

interface DashboardEmptyStateProps {
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onGoToFind: () => void;
  onGoToAssistant: () => void;
}

export function DashboardEmptyState({
  onOpenNewChat,
  onOpenNewGroup,
  onGoToFind,
  onGoToAssistant,
}: DashboardEmptyStateProps) {
  const { profile, conversations, contacts } = useAuth();
  const [copiedId, setCopiedId] = useState(false);

  if (!profile) return null;

  const groupCount = conversations.filter((c) => c.type === 'group').length;
  const unreadTotal = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const handleCopyPulseId = async () => {
    if (!profile.pulseId) return;
    try {
      await navigator.clipboard.writeText(profile.pulseId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="h-full w-full flex items-center justify-center p-6 sm:p-10 p-chat-canvas overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="max-w-2xl w-full space-y-6"
      >
        <div className="p-card rounded-3xl p-6 sm:p-8 space-y-6 shadow-[var(--p-shadow-md)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <Avatar
                name={profile.displayName}
                preset={profile.avatarPreset}
                photoDataUrl={profile.photoDataUrl}
                status={profile.status}
                size="lg"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-mono-tabular uppercase tracking-[0.14em] text-[var(--p-signal)]">
                  PULSE Command Canvas
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--p-text)] truncate mt-0.5">
                  {profile.displayName}
                </h1>
                <p className="text-xs text-[var(--p-muted)] mt-0.5 truncate">
                  @{profile.username}
                </p>
              </div>
            </div>

            {profile.pulseId && (
              <button
                type="button"
                onClick={() => void handleCopyPulseId()}
                title="Copy your PULSE ID"
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border)] text-xs font-mono-tabular text-[var(--p-signal)] self-start sm:self-center transition-colors shrink-0"
              >
                <span>{profile.pulseId}</span>
                {copiedId ? (
                  <Check className="w-3.5 h-3.5 text-[var(--p-success)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 opacity-75" />
                )}
              </button>
            )}
          </div>

          {/* Architectural Stat Strip */}
          <div className="grid grid-cols-3 divide-x divide-[var(--p-border)] rounded-2xl border border-[var(--p-border)] bg-[var(--p-surface)] py-3.5">
            <div className="px-4">
              <p className="text-[11px] text-[var(--p-muted)]">Threads</p>
              <p className="font-display text-2xl font-semibold text-[var(--p-text)] font-mono-tabular mt-0.5">
                {conversations.length}
              </p>
            </div>
            <div className="px-4">
              <p className="text-[11px] text-[var(--p-muted)]">Groups</p>
              <p className="font-display text-2xl font-semibold text-[var(--p-text)] font-mono-tabular mt-0.5">
                {groupCount}
              </p>
            </div>
            <div className="px-4">
              <p className="text-[11px] text-[var(--p-muted)]">Contacts</p>
              <p className="font-display text-2xl font-semibold text-[var(--p-text)] font-mono-tabular mt-0.5">
                {contacts.length}
              </p>
            </div>
          </div>

          {unreadTotal > 0 && (
            <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] px-3.5 py-2.5 text-xs text-[var(--p-signal)] font-medium">
              You have <span className="font-mono-tabular font-semibold">{unreadTotal}</span> unread{' '}
              {unreadTotal === 1 ? 'message' : 'messages'} waiting in your inbox.
            </div>
          )}

          {/* Action Launchpad */}
          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onOpenNewChat}
              className="group min-h-[96px] p-4 rounded-2xl border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] hover:brightness-105 text-left flex flex-col justify-between transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              <div className="flex items-center justify-between">
                <MessageSquarePlus className="w-5 h-5 text-[var(--p-accent-text)]" />
                <ArrowRight className="w-3.5 h-3.5 text-[var(--p-accent-text)] opacity-60 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--p-text)]">New Message</p>
                <p className="text-xs text-[var(--p-muted)] mt-0.5">Start an encrypted direct thread</p>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenNewGroup}
              className="group min-h-[96px] p-4 rounded-2xl p-card hover:border-[var(--p-border-strong)] hover:bg-[var(--p-surface-hover)] text-left flex flex-col justify-between transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              <div className="flex items-center justify-between">
                <Users className="w-5 h-5 text-[var(--p-signal)]" />
                <ArrowRight className="w-3.5 h-3.5 text-[var(--p-muted)] opacity-60 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--p-text)]">Create Group</p>
                <p className="text-xs text-[var(--p-muted)] mt-0.5">Multi-member room with polls & media</p>
              </div>
            </button>

            <button
              type="button"
              onClick={onGoToFind}
              className="group min-h-[96px] p-4 rounded-2xl p-card hover:border-[var(--p-border-strong)] hover:bg-[var(--p-surface-hover)] text-left flex flex-col justify-between transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              <div className="flex items-center justify-between">
                <Fingerprint className="w-5 h-5 text-[var(--p-text-secondary)]" />
                <ArrowRight className="w-3.5 h-3.5 text-[var(--p-muted)] opacity-60 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--p-text)]">Find People</p>
                <p className="text-xs text-[var(--p-muted)] mt-0.5">Connect via PULSE ID or @handle</p>
              </div>
            </button>

            <button
              type="button"
              onClick={onGoToAssistant}
              className="group min-h-[96px] p-4 rounded-2xl border border-[var(--p-signal-border)] bg-[var(--p-signal-soft)] hover:brightness-105 text-left flex flex-col justify-between transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-signal)]"
            >
              <div className="flex items-center justify-between">
                <Bot className="w-5 h-5 text-[var(--p-signal)]" />
                <ArrowRight className="w-3.5 h-3.5 text-[var(--p-signal)] opacity-70 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--p-text)]">PULSE AI Copilot</p>
                <p className="text-xs text-[var(--p-muted)] mt-0.5">Draft, search chats & track tasks</p>
              </div>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 text-xs text-[var(--p-muted)]">
          <ShieldCheck className="w-4 h-4 text-[var(--p-signal)] shrink-0" />
          <span>
            Member-scoped security rules &amp; optional Web Crypto E2EE protect every thread.
          </span>
        </div>
      </motion.div>
    </div>
  );
}
