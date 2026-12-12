import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, Timestamp, where } from 'firebase/firestore';
import { motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  BellOff,
  Bot,
  MessageSquarePlus,
  Pin,
  Plus,
  Search,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { formatConversationTime } from '../lib/time';
import { toggleArchiveConversation } from '../services/pulseService';
import { StatusPost, UserConversation } from '../types/pulse';
import { Avatar } from './Avatar';

interface ChatListPanelProps {
  selectedConversationId: string | null;
  onSelectConversation: (conversationId: string) => void;
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onOpenStatus: () => void;
  onOpenAssistant: () => void;
}

type FilterMode = 'all' | 'direct' | 'group' | 'unread' | 'archived';

export function ChatListPanel({
  selectedConversationId,
  onSelectConversation,
  onOpenNewChat,
  onOpenNewGroup,
  onOpenStatus,
  onOpenAssistant,
}: ChatListPanelProps) {
  const { conversations, contacts, blockedUsers, profile, isOnline } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [liveStatuses, setLiveStatuses] = useState<StatusPost[]>([]);

  useEffect(() => {
    if (!profile) return;
    const q = query(
      collection(db, 'statuses'),
      where('expiresAt', '>', Timestamp.now()),
      orderBy('expiresAt', 'asc'),
      limit(18)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StatusPost);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setLiveStatuses(list);
      },
      () => {
        // Silently degrade strip if statuses query is temporarily unavailable
      }
    );
  }, [profile]);

  const storyAuthors = useMemo(() => {
    if (!profile) return [];
    const contactSet = new Set(contacts.map((c) => c.uid));
    const blockedSet = new Set(blockedUsers.map((b) => b.blockedUid));
    const seen = new Set<string>();
    const authors: StatusPost[] = [];

    for (const s of liveStatuses) {
      if (blockedSet.has(s.authorId)) continue;
      if (s.authorId === profile.uid) continue;
      if (s.visibility !== 'public' && !contactSet.has(s.authorId)) continue;
      if (seen.has(s.authorId)) continue;
      seen.add(s.authorId);
      authors.push(s);
    }
    return authors;
  }, [blockedUsers, contacts, liveStatuses, profile]);

  const myHasStory = useMemo(
    () => Boolean(profile && liveStatuses.some((s) => s.authorId === profile.uid)),
    [liveStatuses, profile]
  );

  const archivedCount = useMemo(
    () => conversations.filter((c) => Boolean(c.archived)).length,
    [conversations]
  );

  const activeCount = useMemo(
    () => conversations.filter((c) => !c.archived).length,
    [conversations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = conversations.filter((conv) => {
      const isArchived = Boolean(conv.archived);
      if (filter === 'archived') {
        if (!isArchived) return false;
      } else {
        if (isArchived) return false;
        if (filter === 'direct' && conv.type !== 'direct') return false;
        if (filter === 'group' && conv.type !== 'group') return false;
        if (filter === 'unread' && conv.unreadCount <= 0) return false;
      }
      if (!q) return true;
      return (
        conv.title.toLowerCase().includes(q) ||
        conv.subtitle.toLowerCase().includes(q) ||
        conv.lastMessageText.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const ta = a.lastMessageAt?.toMillis?.() ?? 0;
      const tb = b.lastMessageAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
  }, [conversations, filter, search]);

  return (
    <aside className="relative flex flex-col h-full bg-[var(--p-panel)] border-r border-[var(--p-border)]">
      {/* Header & Search */}
      <div className="px-4 pt-4 pb-3 border-b border-[var(--p-border)] space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--p-text)]">
              Inbox
            </h2>
            <span className="text-[11px] font-mono-tabular text-[var(--p-muted)]">
              {activeCount}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAssistant}
              title="Open PULSE AI Copilot"
              aria-label="Open PULSE AI Copilot"
              className="h-9 w-9 rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] text-[var(--p-signal)] hover:brightness-110 flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-signal)]"
            >
              <Bot className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenNewChat}
              title="New Direct Chat"
              aria-label="New Direct Chat"
              className="h-9 w-9 rounded-xl p-btn-secondary flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenNewGroup}
              title="New Group"
              aria-label="New Group"
              className="h-9 w-9 rounded-xl p-btn-primary flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              <Users className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!isOnline && (
          <div className="rounded-xl bg-[var(--p-warning-soft)] border border-[var(--p-border)] px-3 py-2 text-[11px] text-[var(--p-warning)] flex items-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline — queued updates sync automatically on reconnect.</span>
          </div>
        )}

        <div className="relative">
          <Search className="w-4 h-4 text-[var(--p-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="pulse-chat-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people, chats, or messages"
            className="w-full min-h-[38px] pl-9 pr-12 py-1.5 rounded-xl p-input text-xs"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--p-muted)] hover:text-[var(--p-text)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md border border-[var(--p-border)] bg-[var(--p-card)] text-[10px] font-mono-tabular text-[var(--p-muted)] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              ⌘K
            </kbd>
          )}
        </div>

        {/* Live 24h Stories / Status Ring Strip */}
        {profile && (
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pt-0.5 pb-0.5">
            <button
              type="button"
              onClick={onOpenStatus}
              className="flex flex-col items-center gap-1 shrink-0 group focus-visible:outline-none"
              title={myHasStory ? 'View your 24h status updates' : 'Post a 24h status update'}
            >
              <div
                className={`relative p-[2px] rounded-2xl transition-transform group-hover:scale-105 ${
                  myHasStory
                    ? 'bg-gradient-to-tr from-[var(--p-accent)] to-[var(--p-signal)]'
                    : 'border border-dashed border-[var(--p-border-strong)]'
                }`}
              >
                <div className="rounded-[14px] p-[1.5px] bg-[var(--p-panel)]">
                  <Avatar
                    name={profile.displayName}
                    preset={profile.avatarPreset}
                    photoDataUrl={profile.photoDataUrl}
                    size="sm"
                  />
                </div>
                <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-[var(--p-accent)] text-white flex items-center justify-center ring-2 ring-[var(--p-panel)]">
                  <Plus className="w-2.5 h-2.5 stroke-[2.75]" />
                </span>
              </div>
              <span className="text-[10px] font-medium text-[var(--p-muted)] group-hover:text-[var(--p-text)] max-w-[54px] truncate">
                {myHasStory ? 'Your Story' : 'Status'}
              </span>
            </button>

            {storyAuthors.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={onOpenStatus}
                className="flex flex-col items-center gap-1 shrink-0 group focus-visible:outline-none"
                title={`${st.authorName}'s 24h status`}
              >
                <div className="p-[2px] rounded-2xl bg-gradient-to-tr from-[var(--p-accent)] via-[#8b5cf6] to-[var(--p-signal)] transition-transform group-hover:scale-105">
                  <div className="rounded-[14px] p-[1.5px] bg-[var(--p-panel)]">
                    <Avatar
                      name={st.authorName}
                      preset={st.authorAvatar}
                      size="sm"
                    />
                  </div>
                </div>
                <span className="text-[10px] font-medium text-[var(--p-text-secondary)] max-w-[54px] truncate">
                  {st.authorName.split(' ')[0]}
                </span>
              </button>
            ))}

            {storyAuthors.length === 0 && (
              <button
                type="button"
                onClick={onOpenStatus}
                className="flex-1 min-w-0 text-left px-3 py-2 rounded-xl bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border)] transition-colors"
              >
                <p className="text-[11px] font-medium text-[var(--p-text-secondary)] truncate">
                  24h Stories
                </p>
                <p className="text-[10px] text-[var(--p-muted)] truncate">
                  Tap to post or view live status moments
                </p>
              </button>
            )}
          </div>
        )}

        {/* Filter Segments */}
        <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'direct', label: 'Direct' },
              { id: 'group', label: 'Groups' },
              { id: 'unread', label: 'Unread' },
              { id: 'archived', label: archivedCount > 0 ? `Arch (${archivedCount})` : 'Arch' },
            ] as const
          ).map((tab) => {
            const isActive = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`relative min-h-[30px] py-1 px-1 rounded-lg text-[10.5px] font-medium transition-colors whitespace-nowrap truncate ${
                  isActive
                    ? 'text-[var(--p-text)]'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="pulse-inbox-filter-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-lg bg-[var(--p-card)] border border-[var(--p-border)] shadow-[var(--p-shadow-sm)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto p-2 pb-20 space-y-0.5">
        {filtered.length === 0 ? (
          <div className="p-6 text-center space-y-3 mt-4">
            <p className="text-sm font-medium text-[var(--p-text-secondary)]">
              {filter === 'archived'
                ? 'No archived chats'
                : conversations.length === 0
                ? 'No conversations yet'
                : 'No matching chats'}
            </p>
            <p className="text-xs text-[var(--p-muted)] leading-relaxed">
              {filter === 'archived'
                ? 'Archived threads stay out of your main inbox until restored.'
                : conversations.length === 0
                ? 'Start a direct thread with a contact or spin up a group channel.'
                : 'Try clearing or adjusting your search query.'}
            </p>
            {conversations.length === 0 && filter !== 'archived' && (
              <button
                type="button"
                onClick={onOpenNewChat}
                className="min-h-[40px] px-4 py-2 rounded-xl p-btn-primary text-xs font-semibold"
              >
                Start First Chat
              </button>
            )}
          </div>
        ) : (
          filtered.map((conv: UserConversation) => {
            const isSelected = conv.conversationId === selectedConversationId;
            const hasUnread = conv.unreadCount > 0;
            const isMine = conv.lastMessageSenderId === profile?.uid;
            const previewText = conv.lastMessageText
              ? conv.type === 'group' && conv.lastMessageSenderName && !isMine
                ? `${conv.lastMessageSenderName}: ${conv.lastMessageText}`
                : isMine
                ? `You: ${conv.lastMessageText}`
                : conv.lastMessageText
              : 'No messages yet';

            return (
              <div
                key={conv.conversationId}
                className={`group relative rounded-xl transition-all ${
                  isSelected
                    ? 'bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] shadow-[var(--p-shadow-sm)]'
                    : 'hover:bg-[var(--p-surface-hover)] border border-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.conversationId)}
                  className="w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
                >
                  <Avatar
                    name={conv.title}
                    preset={conv.avatarPreset}
                    isGroup={conv.type === 'group'}
                    size="md"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm truncate ${
                          hasUnread || isSelected
                            ? 'font-semibold text-[var(--p-text)]'
                            : 'font-medium text-[var(--p-text)]'
                        }`}
                      >
                        {conv.title}
                      </span>
                      <span className="text-[11px] text-[var(--p-muted)] font-mono-tabular shrink-0 group-hover:opacity-0 transition-opacity">
                        {formatConversationTime(conv.lastMessageAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-xs truncate ${
                          hasUnread
                            ? 'text-[var(--p-text-secondary)] font-medium'
                            : 'text-[var(--p-muted)]'
                        }`}
                      >
                        {previewText}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {conv.muted && <BellOff className="w-3 h-3 text-[var(--p-muted)]" />}
                        {conv.pinned && <Pin className="w-3 h-3 text-[var(--p-accent-text)]" />}
                        {hasUnread && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--p-accent)] text-white text-[11px] font-bold font-mono-tabular flex items-center justify-center shadow-sm">
                            {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>

                {profile && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleArchiveConversation(profile.uid, conv);
                    }}
                    title={conv.archived ? 'Unarchive conversation' : 'Archive conversation'}
                    aria-label={conv.archived ? 'Unarchive conversation' : 'Archive conversation'}
                    className="hidden group-hover:flex absolute top-2 right-2 p-1.5 rounded-lg bg-[var(--p-card)] border border-[var(--p-border-strong)] text-[var(--p-muted)] hover:text-[var(--p-text)] shadow-[var(--p-shadow-sm)] transition-colors"
                  >
                    {conv.archived ? (
                      <ArchiveRestore className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                    ) : (
                      <Archive className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Floating New Chat Action Button */}
      <button
        type="button"
        onClick={onOpenNewChat}
        aria-label="Start new conversation"
        title="New conversation"
        className="p-btn-primary absolute bottom-4 right-4 z-20 h-12 w-12 rounded-2xl flex items-center justify-center shadow-[var(--p-shadow-lg)] hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-signal)]"
      >
        <Plus className="w-5 h-5 stroke-[2.4]" />
      </button>
    </aside>
  );
}
