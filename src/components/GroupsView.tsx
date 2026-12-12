import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatConversationTime } from '../lib/time';
import { Avatar } from './Avatar';

interface GroupsViewProps {
  onOpenGroup: (conversationId: string) => void;
  onCreateGroup: () => void;
}

export function GroupsView({ onOpenGroup, onCreateGroup }: GroupsViewProps) {
  const { conversations } = useAuth();
  const [search, setSearch] = useState('');

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations
      .filter((c) => c.type === 'group')
      .filter((c) => {
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          c.subtitle.toLowerCase().includes(q) ||
          c.lastMessageText.toLowerCase().includes(q)
        );
      });
  }, [conversations, search]);

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)] p-6 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--p-border)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)]">
              Groups
            </h1>
            <p className="text-sm text-[var(--p-muted)] mt-1">
              Manage team channels, descriptions, and member roles.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateGroup}
            className="px-4 py-2.5 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-2 shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Create Group
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groups..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl p-input text-sm"
          />
        </div>

        {groups.length === 0 ? (
          <div className="rounded-2xl p-card p-12 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)]">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="font-display text-base font-semibold text-[var(--p-text)]">
                {search ? 'No groups match your search' : 'No group channels yet'}
              </p>
              <p className="text-xs text-[var(--p-muted)] max-w-sm mx-auto">
                Create a group to coordinate with multiple teammates with admin permissions.
              </p>
            </div>
            {!search && (
              <button
                type="button"
                onClick={onCreateGroup}
                className="px-5 py-2.5 rounded-xl p-btn-primary text-xs font-semibold"
              >
                Create First Group
              </button>
            )}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {groups.map((group) => (
              <button
                key={group.conversationId}
                type="button"
                onClick={() => onOpenGroup(group.conversationId)}
                className="rounded-2xl p-card hover:bg-[var(--p-surface-hover)] hover:border-[var(--p-border-strong)] p-5 text-left transition-all flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={group.title} preset={group.avatarPreset} isGroup size="md" />
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-semibold text-[var(--p-text)] truncate">
                        {group.title}
                      </h2>
                      <p className="text-xs text-[var(--p-muted)] truncate mt-0.5">
                        {group.subtitle}
                      </p>
                    </div>
                  </div>
                  {group.unreadCount > 0 && (
                    <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[var(--p-accent)] text-white text-[11px] font-bold font-mono-tabular flex items-center justify-center shrink-0">
                      {group.unreadCount}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-[var(--p-border)] text-xs text-[var(--p-muted)]">
                  <span className="truncate">
                    {group.lastMessageText || 'No messages yet'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--p-accent-text)] font-medium shrink-0">
                    <span className="font-mono-tabular text-[11px] text-[var(--p-muted)] mr-1">
                      {formatConversationTime(group.lastMessageAt)}
                    </span>
                    Open
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
