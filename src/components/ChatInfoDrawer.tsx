import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  AtSign,
  Ban,
  Bell,
  BellOff,
  Check,
  Copy,
  Crown,
  Flag,
  KeyRound,
  Loader2,
  LogOut,
  Pin,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { computeKeyFingerprint } from '../lib/crypto';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { formatLastSeen } from '../lib/time';
import { normalizeUsername, validateGroupName, validateUsername } from '../lib/validation';
import {
  addContact,
  addGroupMember,
  blockUser,
  fetchPeerPublicKey,
  findUserByUsername,
  leaveGroup,
  removeContact,
  removeGroupMember,
  submitAbuseReport,
  toggleArchiveConversation,
  toggleMuteConversation,
  togglePinConversation,
  unblockUser,
  updateGroupDetails,
  updateGroupMemberRole,
} from '../services/pulseService';
import {
  AvatarPreset,
  BLUEPRINT_LIMITS,
  Conversation,
  ConversationMember,
  UserConversation,
  UserProfile,
} from '../types/pulse';
import { Avatar, AVATAR_PRESET_STYLES } from './Avatar';

interface ChatInfoDrawerProps {
  open: boolean;
  onClose: () => void;
  conversation: Conversation;
  inboxEntry: UserConversation | null;
  members: ConversationMember[];
  peerProfile: UserProfile | null;
  onLeftGroup: () => void;
}

const PRESETS: AvatarPreset[] = ['violet', 'cyan', 'obsidian', 'emerald', 'amber', 'rose'];

export function ChatInfoDrawer({
  open,
  onClose,
  conversation,
  inboxEntry,
  members,
  peerProfile,
  onLeftGroup,
}: ChatInfoDrawerProps) {
  const { profile, contacts, blockedUsers, myPublicKeyJwk } = useAuth();
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupName, setGroupName] = useState(conversation.name);
  const [groupDesc, setGroupDesc] = useState(conversation.description);
  const [groupAvatar, setGroupAvatar] = useState<AvatarPreset>(conversation.avatarPreset);
  const [addHandle, setAddHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [myFingerprint, setMyFingerprint] = useState<string | null>(null);
  const [peerFingerprint, setPeerFingerprint] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or unwanted contact');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    if (!open || !myPublicKeyJwk) return;
    void computeKeyFingerprint(myPublicKeyJwk).then(setMyFingerprint).catch(() => setMyFingerprint(null));
  }, [myPublicKeyJwk, open]);

  useEffect(() => {
    if (!open || conversation.type !== 'direct' || !peerProfile) {
      setPeerFingerprint(null);
      return;
    }
    void fetchPeerPublicKey(peerProfile.uid)
      .then((jwk) => (jwk ? computeKeyFingerprint(jwk) : null))
      .then(setPeerFingerprint)
      .catch(() => setPeerFingerprint(null));
  }, [conversation.type, open, peerProfile?.uid]);

  if (!open || !profile) return null;

  const myMember = members.find((m) => m.uid === profile.uid);
  const isAdmin = myMember?.role === 'admin';
  const isDirect = conversation.type === 'direct';
  const isSavedContact = peerProfile ? contacts.some((c) => c.uid === peerProfile.uid) : false;
  const isBlocked = peerProfile ? blockedUsers.some((b) => b.blockedUid === peerProfile.uid) : false;

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const err = validateGroupName(groupName);
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    try {
      await updateGroupDetails({
        conversationId: conversation.id,
        name: groupName,
        description: groupDesc,
        avatarPreset: groupAvatar,
        members,
      });
      setEditingGroup(false);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddMemberByHandle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = normalizeUsername(addHandle);
    const err = validateUsername(clean);
    if (err) {
      setError(err);
      return;
    }
    if (members.some((m) => m.username === clean)) {
      setError(`@${clean} is already in this group.`);
      return;
    }
    if (members.length >= BLUEPRINT_LIMITS.MAX_GROUP_MEMBERS) {
      setError(`Groups are limited to ${BLUEPRINT_LIMITS.MAX_GROUP_MEMBERS} members.`);
      return;
    }
    setBusy(true);
    try {
      const target = await findUserByUsername(clean);
      if (!target) {
        setError(`No user found with @${clean}.`);
        setBusy(false);
        return;
      }
      await addGroupMember({
        conversationId: conversation.id,
        groupName: conversation.name,
        groupDescription: conversation.description,
        groupAvatar: conversation.avatarPreset,
        lastMessageText: conversation.lastMessageText,
        lastMessageSenderId: conversation.lastMessageSenderId,
        lastMessageSenderName: conversation.lastMessageSenderName,
        newMember: target,
        currentMemberCount: members.length,
      });
      setAddHandle('');
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddContactMember = async (contactUid: string) => {
    setError(null);
    const c = contacts.find((item) => item.uid === contactUid);
    if (!c || members.some((m) => m.uid === c.uid)) return;
    setBusy(true);
    try {
      const target = await findUserByUsername(c.username);
      if (!target) {
        setError('Could not load user profile.');
        setBusy(false);
        return;
      }
      await addGroupMember({
        conversationId: conversation.id,
        groupName: conversation.name,
        groupDescription: conversation.description,
        groupAvatar: conversation.avatarPreset,
        lastMessageText: conversation.lastMessageText,
        lastMessageSenderId: conversation.lastMessageSenderId,
        lastMessageSenderName: conversation.lastMessageSenderName,
        newMember: target,
        currentMemberCount: members.length,
      });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRole = async (member: ConversationMember) => {
    setError(null);
    setBusy(true);
    try {
      await updateGroupMemberRole(
        conversation.id,
        member.uid,
        member.role === 'admin' ? 'member' : 'admin'
      );
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (member: ConversationMember) => {
    setError(null);
    setBusy(true);
    try {
      await removeGroupMember({
        conversationId: conversation.id,
        memberUid: member.uid,
        currentMemberCount: members.length,
      });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveGroup = async () => {
    setError(null);
    setBusy(true);
    try {
      await leaveGroup({
        conversationId: conversation.id,
        uid: profile.uid,
        currentMemberCount: members.length,
      });
      onLeftGroup();
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleContact = async () => {
    if (!peerProfile) return;
    setError(null);
    setBusy(true);
    try {
      if (isSavedContact) {
        await removeContact(profile.uid, peerProfile.uid);
      } else {
        await addContact(profile.uid, peerProfile);
      }
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!peerProfile) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      if (isBlocked) {
        await unblockUser(profile.uid, peerProfile.uid);
        setFeedback(`Unblocked @${peerProfile.username}.`);
      } else {
        await blockUser({
          ownerUid: profile.uid,
          peerUid: peerProfile.uid,
          username: peerProfile.username,
          displayName: peerProfile.displayName,
        });
        setFeedback(`Blocked @${peerProfile.username}. Their messages are hidden in your inbox.`);
      }
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await submitAbuseReport({
        reporterId: profile.uid,
        targetUid: peerProfile?.uid || conversation.createdBy || '',
        conversationId: conversation.id,
        reason: reportReason,
        details: reportDetails.trim() || 'Submitted via chat safety drawer',
      });
      setReportOpen(false);
      setReportDetails('');
      setFeedback('Safety report recorded in Firestore.');
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const copyInviteCode = async () => {
    if (!conversation.inviteCode) return;
    try {
      await navigator.clipboard.writeText(conversation.inviteCode);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const availableContacts = contacts.filter((c) => !members.some((m) => m.uid === c.uid));

  return (
    <aside className="w-full sm:w-88 h-full border-l border-[var(--p-border)] bg-[var(--p-panel)] flex flex-col shrink-0 overflow-y-auto">
      <div className="h-16 px-4 border-b border-[var(--p-border)] flex items-center justify-between shrink-0">
        <h3 className="font-display text-sm font-semibold text-[var(--p-text)]">
          {isDirect ? 'Conversation Details' : 'Group Info'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="p-2 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-5">
        {error && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3 text-xs text-[var(--p-danger)]">
            {error}
          </div>
        )}
        {feedback && (
          <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] p-3 text-xs text-[var(--p-signal)]">
            {feedback}
          </div>
        )}

        {/* Header summary */}
        <div className="flex flex-col items-center text-center space-y-3">
          <Avatar
            name={isDirect ? peerProfile?.displayName || inboxEntry?.title || 'User' : conversation.name}
            preset={isDirect ? peerProfile?.avatarPreset || conversation.avatarPreset : conversation.avatarPreset}
            photoDataUrl={isDirect ? peerProfile?.photoDataUrl : undefined}
            isGroup={!isDirect}
            status={isDirect ? peerProfile?.status : undefined}
            size="xl"
          />
          <div>
            <h4 className="font-display text-lg font-semibold text-[var(--p-text)]">
              {isDirect ? peerProfile?.displayName || inboxEntry?.title : conversation.name}
            </h4>
            <p className="text-xs text-[var(--p-muted)] mt-0.5">
              {isDirect
                ? `@${peerProfile?.username || inboxEntry?.subtitle.replace(/^@/, '')}`
                : `${members.length} members`}
            </p>
            {isDirect && peerProfile && (
              <p className="text-[11px] text-[var(--p-signal)] mt-1 font-medium">
                {peerProfile.status === 'online'
                  ? 'Online'
                  : formatLastSeen(peerProfile.lastSeen)}
              </p>
            )}
          </div>
          {isDirect && peerProfile?.bio && (
            <p className="text-xs text-[var(--p-text-secondary)] leading-relaxed p-card rounded-xl p-3 w-full">
              {peerProfile.bio}
            </p>
          )}
          {!isDirect && conversation.description && !editingGroup && (
            <p className="text-xs text-[var(--p-text-secondary)] leading-relaxed p-card rounded-xl p-3 w-full">
              {conversation.description}
            </p>
          )}
        </div>

        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-2">
          {inboxEntry && (
            <>
              <button
                type="button"
                onClick={() => togglePinConversation(profile.uid, inboxEntry)}
                className="p-2.5 rounded-xl p-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Pin className="w-3.5 h-3.5 text-[var(--p-accent-text)]" />
                {inboxEntry.pinned ? 'Unpin' : 'Pin Chat'}
              </button>
              <button
                type="button"
                onClick={() => toggleMuteConversation(profile.uid, inboxEntry)}
                className="p-2.5 rounded-xl p-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5"
              >
                {inboxEntry.muted ? (
                  <Bell className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-[var(--p-muted)]" />
                )}
                {inboxEntry.muted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => toggleArchiveConversation(profile.uid, inboxEntry)}
                className="col-span-2 p-2.5 rounded-xl p-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5"
              >
                {inboxEntry.archived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                    Restore from Archive
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5 text-[var(--p-muted)]" />
                    Archive Conversation
                  </>
                )}
              </button>
            </>
          )}

          {isDirect && peerProfile && (
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleContact}
              className="col-span-2 p-2.5 rounded-xl p-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5"
            >
              {isSavedContact ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                  Saved in Contacts (Remove)
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5 text-[var(--p-accent-text)]" />
                  Save to Contacts
                </>
              )}
            </button>
          )}
        </div>

        {/* Cryptography & E2EE Fingerprint Verification */}
        {isDirect && (
          <div className="rounded-xl p-card p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--p-text)]">
              <KeyRound className="w-3.5 h-3.5 text-[var(--p-signal)]" />
              <span>Encryption Verification</span>
            </div>
            <p className="text-[11px] text-[var(--p-muted)] leading-relaxed">
              Standard chats use HTTPS/TLS transport encryption. When E2EE lock is enabled in this
              chat, messages use browser Web Crypto (ECDH P-256 + AES-GCM-256).
            </p>
            {myFingerprint && (
              <div className="text-[11px] space-y-1 pt-1">
                <p className="text-[var(--p-muted)]">
                  Your Key: <span className="font-mono-tabular text-[var(--p-text)]">{myFingerprint}</span>
                </p>
                <p className="text-[var(--p-muted)]">
                  Peer Key:{' '}
                  <span className="font-mono-tabular text-[var(--p-signal)]">
                    {peerFingerprint || 'Not published yet'}
                  </span>
                </p>
              </div>
            )}
          </div>
        )}

        {/* Group Invite Code */}
        {!isDirect && conversation.inviteCode && (
          <div className="rounded-xl p-card p-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-[var(--p-muted)]">Group Reference Code</p>
              <p className="text-xs font-mono-tabular font-semibold text-[var(--p-signal)]">
                {conversation.inviteCode}
              </p>
            </div>
            <button
              type="button"
              onClick={copyInviteCode}
              className="px-2.5 py-1.5 rounded-lg p-btn-secondary text-xs inline-flex items-center gap-1"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5 text-[var(--p-success)]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedInvite ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}

        {/* Safety: Block & Report */}
        <div className="border-t border-[var(--p-border)] pt-4 space-y-2">
          {isDirect && peerProfile && (
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleBlock}
              className={`w-full py-2 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                isBlocked
                  ? 'border-[var(--p-signal-border)] bg-[var(--p-signal-soft)] text-[var(--p-signal)]'
                  : 'border-rose-500/25 bg-[var(--p-danger-soft)] text-[var(--p-danger)]'
              }`}
            >
              {isBlocked ? <ShieldCheck className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
              {isBlocked ? `Unblock @${peerProfile.username}` : `Block @${peerProfile.username}`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setReportOpen((v) => !v)}
            className="w-full py-2 px-3 rounded-xl p-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Flag className="w-3.5 h-3.5 text-[var(--p-warning)]" />
            Report Conversation
          </button>

          {reportOpen && (
            <form onSubmit={handleSubmitReport} className="rounded-xl p-card p-3 space-y-2.5">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg p-input text-xs"
              >
                <option value="Spam or unwanted contact">Spam or unwanted contact</option>
                <option value="Harassment or abusive behavior">Harassment or abusive behavior</option>
                <option value="Impersonation or scam">Impersonation or scam</option>
                <option value="Other safety concern">Other safety concern</option>
              </select>
              <textarea
                rows={2}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened..."
                maxLength={500}
                className="w-full px-3 py-2 rounded-lg p-input text-xs resize-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="flex-1 py-1.5 rounded-lg p-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold"
                >
                  Submit Report
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Group Admin Edit */}
        {!isDirect && isAdmin && (
          <div className="border-t border-[var(--p-border)] pt-4 space-y-3">
            {!editingGroup ? (
              <button
                type="button"
                onClick={() => {
                  setGroupName(conversation.name);
                  setGroupDesc(conversation.description);
                  setGroupAvatar(conversation.avatarPreset);
                  setEditingGroup(true);
                }}
                className="w-full py-2 px-3 rounded-xl p-btn-secondary text-xs font-medium"
              >
                Edit Group Name &amp; Description
              </button>
            ) : (
              <form onSubmit={handleSaveGroup} className="space-y-3">
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX}
                  placeholder="Group name"
                  required
                  className="w-full px-3 py-2 rounded-xl p-input text-xs"
                />
                <input
                  type="text"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.CONVERSATION_DESC_MAX}
                  placeholder="Group description"
                  className="w-full px-3 py-2 rounded-xl p-input text-xs"
                />
                <div className="grid grid-cols-6 gap-1.5">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setGroupAvatar(preset)}
                      className={`h-7 rounded-lg flex items-center justify-center text-white ${
                        AVATAR_PRESET_STYLES[preset].bg
                      } ${groupAvatar === preset ? 'ring-2 ring-[var(--p-accent)]' : 'opacity-65'}`}
                    >
                      {groupAvatar === preset && <Check className="w-3 h-3" />}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingGroup(false)}
                    className="flex-1 py-2 rounded-xl p-btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 py-2 rounded-xl p-btn-primary text-xs font-semibold"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Group Member Management */}
        {!isDirect && (
          <div className="border-t border-[var(--p-border)] pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--p-text-secondary)]">
                Members ({members.length})
              </span>
            </div>

            {isAdmin && (
              <div className="space-y-2">
                <form onSubmit={handleAddMemberByHandle} className="flex gap-1.5">
                  <div className="relative flex-1">
                    <AtSign className="w-3.5 h-3.5 text-[var(--p-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={addHandle}
                      onChange={(e) => setAddHandle(e.target.value)}
                      placeholder="Add @username"
                      className="w-full pl-8 pr-2.5 py-2 rounded-xl p-input text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !addHandle.trim()}
                    className="px-3 py-2 rounded-xl p-btn-primary disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  </button>
                </form>

                {availableContacts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {availableContacts.slice(0, 5).map((c) => (
                      <button
                        key={c.uid}
                        type="button"
                        disabled={busy}
                        onClick={() => handleAddContactMember(c.uid)}
                        className="px-2.5 py-1 rounded-lg p-btn-secondary text-[11px] inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3 text-[var(--p-signal)]" />
                        {c.nickname || c.displayName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              {members.map((m) => {
                const isSelf = m.uid === profile.uid;
                return (
                  <div
                    key={m.uid}
                    className="p-2.5 rounded-xl p-card flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={m.displayName} preset={m.avatarPreset} size="xs" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--p-text)] truncate">
                          {m.displayName} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="text-[11px] text-[var(--p-muted)] truncate">
                          @{m.username} · {m.role === 'admin' ? 'Admin' : 'Member'}
                        </p>
                      </div>
                    </div>

                    {isAdmin && !isSelf && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleRole(m)}
                          title={m.role === 'admin' ? 'Demote to member' : 'Promote to admin'}
                          className={`p-1.5 rounded-lg transition-colors ${
                            m.role === 'admin'
                              ? 'text-[var(--p-warning)] bg-[var(--p-warning-soft)]'
                              : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
                          }`}
                        >
                          {m.role === 'admin' ? (
                            <Crown className="w-3.5 h-3.5" />
                          ) : (
                            <Shield className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveMember(m)}
                          title="Remove from group"
                          className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleLeaveGroup}
              className="w-full py-2.5 px-4 rounded-xl border border-rose-500/30 bg-[var(--p-danger-soft)] text-xs font-semibold text-[var(--p-danger)] flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Group
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
