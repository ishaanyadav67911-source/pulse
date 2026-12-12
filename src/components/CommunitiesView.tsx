import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  ArrowRight,
  Check,
  Crown,
  Hash,
  Loader2,
  Megaphone,
  Plus,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import {
  addGroupMember,
  createCommunity,
  createCommunityChannel,
  findUserByUsername,
  joinCommunity,
  updateCommunityAnnouncement,
  updateCommunityMemberRole,
} from '../services/pulseService';
import {
  AvatarPreset,
  Community,
  CommunityChannel,
  CommunityMember,
  CommunityRole,
} from '../types/pulse';
import { Avatar, AVATAR_PRESET_STYLES } from './Avatar';

interface CommunitiesViewProps {
  onOpenChannelConversation: (conversationId: string) => void;
}

const PRESETS: AvatarPreset[] = ['violet', 'cyan', 'obsidian', 'emerald', 'amber', 'rose'];

export function CommunitiesView({ onOpenChannelConversation }: CommunitiesViewProps) {
  const { profile, conversations } = useAuth();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [commMembers, setCommMembers] = useState<CommunityMember[]>([]);
  const [isMember, setIsMember] = useState(false);

  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPreset, setNewPreset] = useState<AvatarPreset>('violet');

  const [newChannelOpen, setNewChannelOpen] = useState(false);
  const [chanName, setChanName] = useState('');
  const [chanTopic, setChanTopic] = useState('');
  const [chanAnnouncement, setChanAnnouncement] = useState(false);

  const [editingAnnouncement, setEditingAnnouncement] = useState(false);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    const q = query(collection(db, 'communities'), orderBy('createdAt', 'desc'), limit(40));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Community);
        setCommunities(list);
        if (!selectedId && list.length > 0) {
          setSelectedId(list[0].id);
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'communities');
        } catch (wrapped) {
          setError(parseFirestoreErrorMessage(wrapped));
        }
      }
    );
  }, [profile]);

  // Listen to channels & members of the selected community (if user is a member)
  useEffect(() => {
    if (!selectedId || !profile) {
      setChannels([]);
      setCommMembers([]);
      setIsMember(false);
      return;
    }

    const unsubMembers = onSnapshot(
      collection(db, 'communities', selectedId, 'members'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CommunityMember);
        setCommMembers(list);
        setIsMember(list.some((m) => m.uid === profile.uid));
      },
      () => {
        setCommMembers([]);
        setIsMember(false);
      }
    );

    const unsubChannels = onSnapshot(
      query(collection(db, 'communities', selectedId, 'channels'), orderBy('createdAt', 'asc')),
      (snap) => {
        setChannels(snap.docs.map((d) => d.data() as CommunityChannel));
      },
      () => {
        setChannels([]);
      }
    );

    return () => {
      unsubMembers();
      unsubChannels();
    };
  }, [profile, selectedId]);

  if (!profile) return null;

  const selected = communities.find((c) => c.id === selectedId) || null;
  const myMember = commMembers.find((m) => m.uid === profile.uid);
  const isAdmin = myMember?.role === 'admin';
  const canModerate = myMember?.role === 'admin' || myMember?.role === 'moderator';

  const filtered = communities.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
  });

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createCommunity({
        creator: profile,
        name: newName,
        description: newDesc,
        avatarPreset: newPreset,
      });
      setSelectedId(id);
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSelected = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await joinCommunity({ communityId: selected.id, user: profile });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !chanName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createCommunityChannel({
        communityId: selected.id,
        communityName: selected.name,
        avatarPreset: selected.avatarPreset,
        creator: profile,
        name: chanName,
        topic: chanTopic,
        isAnnouncement: chanAnnouncement,
      });
      setNewChannelOpen(false);
      setChanName('');
      setChanTopic('');
      setChanAnnouncement(false);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddMemberToChannel = async (channel: CommunityChannel, member: CommunityMember) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const userDoc = await findUserByUsername(member.username);
      if (!userDoc) return;
      await addGroupMember({
        conversationId: channel.conversationId,
        groupName: `${selected.name} · #${channel.name}`,
        groupDescription: channel.topic,
        groupAvatar: selected.avatarPreset,
        lastMessageText: `Added to #${channel.name}`,
        lastMessageSenderId: profile.uid,
        lastMessageSenderName: profile.displayName,
        newMember: userDoc,
        currentMemberCount: 1,
      });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await updateCommunityAnnouncement(selected.id, announcementDraft);
      setEditingAnnouncement(false);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCycleRole = async (member: CommunityMember) => {
    if (!selected || member.uid === profile.uid) return;
    const nextRole: CommunityRole =
      member.role === 'member' ? 'moderator' : member.role === 'moderator' ? 'admin' : 'member';
    setBusy(true);
    try {
      await updateCommunityMemberRole(selected.id, member.uid, nextRole);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row bg-[var(--p-bg)] overflow-hidden">
      {/* Left Communities List */}
      <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-[var(--p-border)] bg-[var(--p-panel)] flex flex-col shrink-0 max-h-[40vh] lg:max-h-full">
        <div className="p-4 border-b border-[var(--p-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-lg font-semibold text-[var(--p-text)]">Communities</h1>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-3 py-1.5 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--p-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Browse communities..."
              className="w-full pl-9 pr-3 py-2 rounded-xl p-input text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--p-text-secondary)]">No communities yet</p>
              <p className="text-xs text-[var(--p-muted)]">
                Create a community hub with topic channels and announcements.
              </p>
            </div>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`w-full p-3 rounded-xl flex items-center gap-3 text-left transition-colors ${
                  selectedId === c.id
                    ? 'bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)]'
                    : 'hover:bg-[var(--p-surface-hover)] border border-transparent'
                }`}
              >
                <Avatar name={c.name} preset={c.avatarPreset} isGroup size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--p-text)] truncate">{c.name}</p>
                  <p className="text-xs text-[var(--p-muted)] truncate">
                    {c.memberCount} {c.memberCount === 1 ? 'member' : 'members'}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* Main Community Workspace */}
      <main className="flex-1 overflow-y-auto p-6 sm:p-8">
        {error && (
          <div className="mb-4 rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3 text-xs text-[var(--p-danger)] flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {!selected ? (
          <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)]">
              <Users className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h2 className="font-display text-xl font-semibold text-[var(--p-text)]">
                Communities &amp; Topic Channels
              </h2>
              <p className="text-xs text-[var(--p-muted)] leading-relaxed">
                Organize multi-channel workspaces with announcements, moderator roles, and linked
                real-time group conversations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-5 py-2.5 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Create First Community
            </button>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-6">
            {/* Community Banner */}
            <section className="rounded-2xl p-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <Avatar name={selected.name} preset={selected.avatarPreset} isGroup size="lg" />
                <div className="min-w-0">
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)] truncate">
                    {selected.name}
                  </h2>
                  <p className="text-xs text-[var(--p-muted)] mt-0.5">
                    {selected.description || 'Community hub'} · {selected.memberCount} members
                  </p>
                </div>
              </div>

              {!isMember ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleJoinSelected}
                  className="px-5 py-2.5 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-2 shrink-0"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Join Community
                </button>
              ) : (
                <span className="text-xs font-semibold text-[var(--p-signal)] capitalize px-3 py-1.5 rounded-lg bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)]">
                  Role: {myMember?.role}
                </span>
              )}
            </section>

            {/* Announcement Card */}
            <section className="rounded-2xl border border-[var(--p-signal-border)] bg-[var(--p-signal-soft)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--p-signal)]">
                  <Megaphone className="w-4 h-4" />
                  <span>Community Announcement</span>
                </div>
                {canModerate && !editingAnnouncement && (
                  <button
                    type="button"
                    onClick={() => {
                      setAnnouncementDraft(selected.announcement);
                      setEditingAnnouncement(true);
                    }}
                    className="text-xs text-[var(--p-text-secondary)] hover:text-[var(--p-text)] font-medium"
                  >
                    Edit
                  </button>
                )}
              </div>

              {editingAnnouncement ? (
                <form onSubmit={handleSaveAnnouncement} className="space-y-2.5">
                  <textarea
                    rows={2}
                    value={announcementDraft}
                    onChange={(e) => setAnnouncementDraft(e.target.value)}
                    maxLength={500}
                    className="w-full px-3.5 py-2 rounded-xl p-input text-xs resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingAnnouncement(false)}
                      className="px-3 py-1.5 rounded-lg p-btn-secondary text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-3.5 py-1.5 rounded-lg p-btn-primary text-xs font-semibold"
                    >
                      Publish
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-sm text-[var(--p-text)] leading-relaxed">
                  {selected.announcement || 'No announcements posted yet.'}
                </p>
              )}
            </section>

            {isMember && (
              <div className="grid lg:grid-cols-3 gap-6">
                {/* Channels */}
                <section className="lg:col-span-2 rounded-2xl p-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                      Topic Channels ({channels.length})
                    </h3>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setNewChannelOpen(true)}
                        className="px-3 py-1.5 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Channel
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {channels.map((ch) => {
                      const inConversation = conversations.some(
                        (c) => c.conversationId === ch.conversationId
                      );
                      return (
                        <div
                          key={ch.id}
                          className="p-3.5 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-lg bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] flex items-center justify-center shrink-0">
                              {ch.isAnnouncement ? (
                                <Megaphone className="w-4 h-4 text-[var(--p-signal)]" />
                              ) : (
                                <Hash className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--p-text)] truncate">
                                #{ch.name}
                              </p>
                              <p className="text-xs text-[var(--p-muted)] truncate">
                                {ch.topic || 'Topic channel'}
                              </p>
                            </div>
                          </div>

                          {inConversation ? (
                            <button
                              type="button"
                              onClick={() => onOpenChannelConversation(ch.conversationId)}
                              className="px-3 py-1.5 rounded-lg p-btn-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                            >
                              Open
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[11px] text-[var(--p-muted)] shrink-0">
                              Ask admin to invite to chat
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Community Members & Roles */}
                <section className="rounded-2xl p-card p-5 space-y-4">
                  <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                    Members ({commMembers.length})
                  </h3>
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {commMembers.map((m) => (
                      <div
                        key={m.uid}
                        className="p-2.5 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar name={m.displayName} preset={m.avatarPreset} size="xs" />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[var(--p-text)] truncate">
                                {m.displayName}
                              </p>
                              <p className="text-[11px] text-[var(--p-muted)] capitalize">
                                @{m.username} · {m.role}
                              </p>
                            </div>
                          </div>

                          {isAdmin && m.uid !== profile.uid && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCycleRole(m)}
                              title="Cycle member role (member / moderator / admin)"
                              className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-warning)] hover:bg-[var(--p-surface-hover)]"
                            >
                              {m.role === 'admin' ? (
                                <Crown className="w-3.5 h-3.5 text-[var(--p-warning)]" />
                              ) : (
                                <Shield className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>

                        {isAdmin && m.uid !== profile.uid && channels[0] && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAddMemberToChannel(channels[0], m)}
                            className="w-full py-1 rounded-lg p-btn-secondary text-[11px] text-[var(--p-signal)]"
                          >
                            Sync to #{channels[0].name}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Create Community Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--p-backdrop)] backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCommunity}
            className="w-full max-w-md rounded-2xl glass-panel p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">
                Create Community
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-[var(--p-muted)] hover:text-[var(--p-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Community name (e.g., Design Systems)"
              maxLength={60}
              required
              className="w-full px-3.5 py-2.5 rounded-xl p-input text-sm"
            />
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="What is this community about?"
              maxLength={240}
              className="w-full px-3.5 py-2.5 rounded-xl p-input text-xs resize-none"
            />
            <div className="grid grid-cols-6 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setNewPreset(p)}
                  className={`h-8 rounded-lg flex items-center justify-center text-white ${
                    AVATAR_PRESET_STYLES[p].bg
                  } ${newPreset === p ? 'ring-2 ring-[var(--p-accent)]' : 'opacity-65'}`}
                >
                  {newPreset === p && <Check className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-xl p-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl p-btn-primary text-xs font-semibold"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Channel Modal */}
      {newChannelOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--p-backdrop)] backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateChannel}
            className="w-full max-w-md rounded-2xl glass-panel p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">
                Create Channel
              </h3>
              <button
                type="button"
                onClick={() => setNewChannelOpen(false)}
                className="text-[var(--p-muted)] hover:text-[var(--p-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={chanName}
              onChange={(e) => setChanName(e.target.value)}
              placeholder="Channel slug (e.g., releases)"
              maxLength={40}
              required
              className="w-full px-3.5 py-2.5 rounded-xl p-input text-sm"
            />
            <input
              type="text"
              value={chanTopic}
              onChange={(e) => setChanTopic(e.target.value)}
              placeholder="Channel topic description"
              maxLength={140}
              className="w-full px-3.5 py-2.5 rounded-xl p-input text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-[var(--p-text-secondary)]">
              <input
                type="checkbox"
                checked={chanAnnouncement}
                onChange={(e) => setChanAnnouncement(e.target.checked)}
                className="rounded accent-violet-500"
              />
              Mark as announcement channel
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewChannelOpen(false)}
                className="px-4 py-2 rounded-xl p-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl p-btn-primary text-xs font-semibold"
              >
                Create Channel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
