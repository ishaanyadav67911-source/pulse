import React, { useState } from 'react';
import {
  AtSign,
  Check,
  Clock,
  Edit3,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import {
  normalizePulseId,
  normalizeUsername,
  validatePulseId,
  validateUsername,
} from '../lib/validation';
import {
  addContact,
  buildDirectConversationId,
  findUserByPulseId,
  findUserByUsername,
  removeContact,
  sendMessageRequest,
  startOrOpenDirectChat,
  updateContactNickname,
} from '../services/pulseService';
import { BLUEPRINT_LIMITS, Contact, PublicUserProfile } from '../types/pulse';
import { Avatar } from './Avatar';

interface ContactsViewProps {
  onOpenConversation: (conversationId: string) => void;
}

export function ContactsView({ onOpenConversation }: ContactsViewProps) {
  const { profile, contacts, conversations, incomingRequests, outgoingRequests } = useAuth();
  const [filter, setFilter] = useState('');
  const [addUsername, setAddUsername] = useState('');
  const [addNickname, setAddNickname] = useState('');
  const [foundUser, setFoundUser] = useState<PublicUserProfile | null>(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editNick, setEditNick] = useState('');
  const [openingUid, setOpeningUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!profile) return null;

  const filteredContacts = contacts.filter((c) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      c.displayName.toLowerCase().includes(q) ||
      c.username.toLowerCase().includes(q) ||
      c.nickname.toLowerCase().includes(q)
    );
  });

  const handleSearchUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setFoundUser(null);

    const trimmed = addUsername.trim();
    const isIdQuery = trimmed.toUpperCase().startsWith('PLS-');

    if (isIdQuery) {
      const cleanId = normalizePulseId(trimmed);
      const err = validatePulseId(cleanId);
      if (err) {
        setError(err);
        return;
      }
      if (profile.pulseId && cleanId === profile.pulseId) {
        setError('You cannot add yourself as a contact.');
        return;
      }
      setSearching(true);
      try {
        const user = await findUserByPulseId(cleanId, profile.uid);
        if (!user) {
          setError(`No discoverable PULSE user found with ID ${cleanId}.`);
        } else {
          setFoundUser(user);
        }
      } catch (err2) {
        setError(parseFirestoreErrorMessage(err2));
      } finally {
        setSearching(false);
      }
      return;
    }

    const clean = normalizeUsername(trimmed);
    const err = validateUsername(clean);
    if (err) {
      setError(err);
      return;
    }
    if (clean === profile.username) {
      setError('You cannot add yourself as a contact.');
      return;
    }

    setSearching(true);
    try {
      const user = await findUserByUsername(clean, profile.uid);
      if (!user) {
        setError(`No discoverable PULSE user found with @${clean}.`);
      } else {
        setFoundUser(user);
      }
    } catch (err2) {
      setError(parseFirestoreErrorMessage(err2));
    } finally {
      setSearching(false);
    }
  };

  const handleSaveContact = async () => {
    if (!foundUser) return;
    setError(null);
    setSaving(true);
    try {
      await addContact(profile.uid, foundUser, addNickname);
      setSuccessMsg(`Added @${foundUser.username} to contacts.`);
      setFoundUser(null);
      setAddUsername('');
      setAddNickname('');
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSendRequestFromContacts = async () => {
    if (!foundUser) return;
    setError(null);
    setSaving(true);
    try {
      await sendMessageRequest({ fromUser: profile, toUser: foundUser });
      setSuccessMsg(
        `Message request sent to @${foundUser.username}. Once accepted, you can chat and add them to contacts.`
      );
      setFoundUser(null);
      setAddUsername('');
      setAddNickname('');
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const isFoundUserConnected = Boolean(
    foundUser &&
      (contacts.some((c) => c.uid === foundUser.uid) ||
        conversations.some(
          (c) => c.conversationId === buildDirectConversationId(profile.uid, foundUser.uid)
        ) ||
        incomingRequests.some((r) => r.fromUid === foundUser.uid && r.status === 'accepted') ||
        outgoingRequests.some((r) => r.toUid === foundUser.uid && r.status === 'accepted'))
  );
  const foundPendingOutgoing = foundUser
    ? outgoingRequests.find((r) => r.toUid === foundUser.uid && r.status === 'pending')
    : undefined;

  const handleMessageContact = async (c: Contact) => {
    setError(null);
    setOpeningUid(c.uid);
    try {
      const convId = await startOrOpenDirectChat(profile, {
        uid: c.uid,
        username: c.username,
        displayName: c.nickname || c.displayName,
        bio: '',
        avatarPreset: c.avatarPreset,
        status: 'offline',
        lastSeen: c.updatedAt,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      });
      onOpenConversation(convId);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setOpeningUid(null);
    }
  };

  const handleSaveNickname = async (contactUid: string) => {
    setError(null);
    try {
      await updateContactNickname(profile.uid, contactUid, editNick);
      setEditingUid(null);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    }
  };

  const handleRemove = async (contactUid: string) => {
    setError(null);
    try {
      await removeContact(profile.uid, contactUid);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)] p-6 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--p-border)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)]">
              Contacts
            </h1>
            <p className="text-sm text-[var(--p-muted)] mt-1">
              Manage saved contacts or look up someone by @username or PLS-XXXX-XXXX.
            </p>
          </div>
          <span className="text-xs font-mono-tabular text-[var(--p-muted)]">
            {contacts.length} saved
          </span>
        </div>

        {/* Add Contact / Connect Panel */}
        <section className="rounded-2xl p-card p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-[var(--p-text)]">
            Find &amp; Connect
          </h2>

          <form onSubmit={handleSearchUser} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <AtSign className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={addUsername}
                onChange={(e) => setAddUsername(e.target.value)}
                placeholder="Enter exact @username or PLS-XXXX-XXXX"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl p-input text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !addUsername.trim()}
              className="px-5 py-2.5 rounded-xl p-btn-primary disabled:opacity-50 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Find User
            </button>
          </form>

          {error && (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3 text-xs text-[var(--p-danger)]">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] p-3 text-xs text-[var(--p-signal)]">
              {successMsg}
            </div>
          )}

          {foundUser && (
            <div className="rounded-xl border border-[var(--p-signal-border)] bg-[var(--p-signal-soft)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Avatar
                  name={foundUser.displayName}
                  preset={foundUser.avatarPreset}
                  photoDataUrl={foundUser.photoDataUrl}
                  status={foundUser.status}
                  size="md"
                />
                <div>
                  <p className="text-sm font-semibold text-[var(--p-text)]">{foundUser.displayName}</p>
                  <p className="text-xs text-[var(--p-muted)]">
                    @{foundUser.username}
                    {foundUser.pulseId ? ` · ${foundUser.pulseId}` : ''}
                  </p>
                  {foundUser.bio && (
                    <p className="text-xs text-[var(--p-text-secondary)] mt-1">{foundUser.bio}</p>
                  )}
                </div>
              </div>

              {isFoundUserConnected ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={addNickname}
                    onChange={(e) => setAddNickname(e.target.value)}
                    placeholder="Optional nickname"
                    maxLength={BLUEPRINT_LIMITS.NICKNAME_MAX}
                    className="px-3 py-2 rounded-xl p-input text-xs"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveContact}
                    className="px-4 py-2 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                    Save Contact
                  </button>
                </div>
              ) : foundPendingOutgoing ? (
                <span className="px-3 py-1.5 rounded-lg bg-[var(--p-warning-soft)] border border-amber-400/25 text-xs text-[var(--p-warning)] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Request Pending
                </span>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSendRequestFromContacts}
                  className="px-4 py-2 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Send Message Request
                </button>
              )}
            </div>
          )}
        </section>

        {/* Saved Contacts List */}
        <section className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter saved contacts..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl p-input text-sm"
            />
          </div>

          {filteredContacts.length === 0 ? (
            <div className="rounded-2xl p-card p-10 text-center space-y-2">
              <p className="font-display text-base font-medium text-[var(--p-text)]">
                {contacts.length === 0 ? 'Your contact book is empty' : 'No matching contacts'}
              </p>
              <p className="text-xs text-[var(--p-muted)]">
                {contacts.length === 0
                  ? 'Look up a friend or teammate by their @username above to add them.'
                  : 'Try another name or @username.'}
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {filteredContacts.map((c) => {
                const isEditing = editingUid === c.uid;
                return (
                  <div
                    key={c.uid}
                    className="rounded-2xl p-card p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar
                        name={c.nickname || c.displayName}
                        preset={c.avatarPreset}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editNick}
                              onChange={(e) => setEditNick(e.target.value)}
                              maxLength={BLUEPRINT_LIMITS.NICKNAME_MAX}
                              placeholder={c.displayName}
                              className="w-full px-2.5 py-1 rounded-lg p-input text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveNickname(c.uid)}
                              aria-label="Save nickname"
                              className="p-1.5 rounded-lg p-btn-primary"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingUid(null)}
                              aria-label="Cancel nickname edit"
                              className="p-1.5 rounded-lg p-btn-secondary"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <p className="text-sm font-semibold text-[var(--p-text)] truncate">
                              {c.nickname || c.displayName}
                            </p>
                            <p className="text-xs text-[var(--p-muted)] truncate">
                              @{c.username}
                              {c.nickname && c.nickname !== c.displayName
                                ? ` · ${c.displayName}`
                                : ''}
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={openingUid === c.uid}
                          onClick={() => handleMessageContact(c)}
                          title="Send message"
                          aria-label={`Message ${c.displayName}`}
                          className="p-2 rounded-xl bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] hover:brightness-105 transition-all"
                        >
                          {openingUid === c.uid ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <MessageSquare className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUid(c.uid);
                            setEditNick(c.nickname);
                          }}
                          title="Edit nickname"
                          aria-label={`Edit nickname for ${c.displayName}`}
                          className="p-2 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemove(c.uid)}
                          title="Remove contact"
                          aria-label={`Remove ${c.displayName}`}
                          className="p-2 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
