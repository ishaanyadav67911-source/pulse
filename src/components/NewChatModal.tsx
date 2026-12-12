import React, { useState } from 'react';
import {
  AtSign,
  Check,
  Clock,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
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
  acceptMessageRequest,
  addContact,
  buildDirectConversationId,
  findUserByPulseId,
  findUserByUsername,
  sendMessageRequest,
  startOrOpenDirectChat,
} from '../services/pulseService';
import { PublicUserProfile, UserProfile } from '../types/pulse';
import { Avatar } from './Avatar';

interface NewChatModalProps {
  open: boolean;
  onClose: () => void;
  onConversationOpened: (conversationId: string) => void;
}

export function NewChatModal({ open, onClose, onConversationOpened }: NewChatModalProps) {
  const { profile, contacts, conversations, incomingRequests, outgoingRequests } = useAuth();
  const [queryText, setQueryText] = useState('');
  const [lookupResult, setLookupResult] = useState<PublicUserProfile | null>(null);
  const [searching, setSearching] = useState(false);
  const [startingUid, setStartingUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!open || !profile) return null;

  const filteredContacts = contacts.filter((c) => {
    const q = queryText.trim().toLowerCase();
    if (!q) return true;
    return (
      c.displayName.toLowerCase().includes(q) ||
      c.username.toLowerCase().includes(q) ||
      c.nickname.toLowerCase().includes(q)
    );
  });

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLookupResult(null);

    const trimmed = queryText.trim();
    const isIdQuery = trimmed.toUpperCase().startsWith('PLS-');

    if (isIdQuery) {
      const cleanId = normalizePulseId(trimmed);
      const err = validatePulseId(cleanId);
      if (err) {
        setError(err);
        return;
      }
      if (profile.pulseId && cleanId === profile.pulseId) {
        setError('You cannot start a direct chat with yourself.');
        return;
      }
      setSearching(true);
      try {
        const found = await findUserByPulseId(cleanId, profile.uid);
        if (!found) {
          setError(`No discoverable PULSE user found with ID ${cleanId}.`);
        } else {
          setLookupResult(found);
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
      setError('You cannot start a direct chat with yourself.');
      return;
    }

    setSearching(true);
    try {
      const found = await findUserByUsername(clean, profile.uid);
      if (!found) {
        setError(`No discoverable PULSE user found with @${clean}.`);
      } else {
        setLookupResult(found);
      }
    } catch (err2) {
      setError(parseFirestoreErrorMessage(err2));
    } finally {
      setSearching(false);
    }
  };

  const handleStartChat = async (peer: UserProfile | PublicUserProfile, saveAsContact = false) => {
    setError(null);
    setStartingUid(peer.uid);
    try {
      if (saveAsContact && !contacts.some((c) => c.uid === peer.uid)) {
        await addContact(profile.uid, peer);
      }
      const convId = await startOrOpenDirectChat(profile, peer);
      onConversationOpened(convId);
      onClose();
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setStartingUid(null);
    }
  };

  const handleSendRequest = async (peer: PublicUserProfile) => {
    setError(null);
    setInfoMsg(null);
    setStartingUid(peer.uid);
    try {
      await sendMessageRequest({ fromUser: profile, toUser: peer });
      setInfoMsg(`Message request sent to ${peer.displayName}. You can chat once they accept.`);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setStartingUid(null);
    }
  };

  const lookupConvId = lookupResult ? buildDirectConversationId(profile.uid, lookupResult.uid) : '';
  const lookupIncoming = lookupResult
    ? incomingRequests.find((r) => r.fromUid === lookupResult.uid)
    : undefined;
  const lookupOutgoing = lookupResult
    ? outgoingRequests.find((r) => r.toUid === lookupResult.uid)
    : undefined;
  const canChatLookup = Boolean(
    lookupResult &&
      (contacts.some((c) => c.uid === lookupResult.uid) ||
        conversations.some((c) => c.conversationId === lookupConvId) ||
        lookupIncoming?.status === 'accepted' ||
        lookupOutgoing?.status === 'accepted')
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--p-backdrop)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-chat-title"
    >
      <div className="glass-panel max-w-md w-full rounded-2xl p-6 space-y-5 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between gap-4">
          <h2 id="new-chat-title" className="font-display text-lg font-semibold text-[var(--p-text)]">
            Start Direct Chat
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleLookup} className="flex gap-2">
          <div className="relative flex-1">
            <AtSign className="w-4 h-4 text-[var(--p-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="@username or PLS-XXXX-XXXX"
              className="p-input w-full pl-9 pr-3 py-2.5 rounded-xl text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !queryText.trim()}
            className="p-btn-primary px-4 py-2.5 rounded-xl disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Lookup
          </button>
        </form>

        {error && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-[var(--p-border)] p-3 text-xs text-[var(--p-danger)]">
            {error}
          </div>
        )}

        {infoMsg && (
          <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] p-3 text-xs text-[var(--p-signal)]">
            {infoMsg}
          </div>
        )}

        {lookupResult && (
          <div className="rounded-xl border border-[var(--p-signal-border)] bg-[var(--p-signal-soft)] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar
                name={lookupResult.displayName}
                preset={lookupResult.avatarPreset}
                photoDataUrl={lookupResult.photoDataUrl}
                status={lookupResult.status}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--p-text)] truncate">{lookupResult.displayName}</p>
                <p className="text-xs text-[var(--p-muted)] truncate">
                  @{lookupResult.username}
                  {lookupResult.pulseId ? ` · ${lookupResult.pulseId}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {canChatLookup ? (
                <>
                  {!contacts.some((c) => c.uid === lookupResult.uid) && (
                    <button
                      type="button"
                      disabled={startingUid === lookupResult.uid}
                      onClick={() => handleStartChat(lookupResult, true)}
                      title="Add contact and message"
                      className="p-btn-secondary px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Save &amp; Chat
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={startingUid === lookupResult.uid}
                    onClick={() => handleStartChat(lookupResult, false)}
                    className="p-btn-primary px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {startingUid === lookupResult.uid ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                    )}
                    Chat
                  </button>
                </>
              ) : lookupIncoming?.status === 'pending' ? (
                <button
                  type="button"
                  disabled={startingUid === lookupResult.uid}
                  onClick={async () => {
                    setStartingUid(lookupResult.uid);
                    try {
                      const convId = await acceptMessageRequest({
                        request: lookupIncoming,
                        currentUser: profile,
                      });
                      onConversationOpened(convId);
                      onClose();
                    } catch (err2) {
                      setError(parseFirestoreErrorMessage(err2));
                    } finally {
                      setStartingUid(null);
                    }
                  }}
                  className="px-3 py-2 rounded-lg bg-[var(--p-signal)] hover:opacity-90 text-xs font-semibold text-white transition-opacity inline-flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  Accept &amp; Chat
                </button>
              ) : lookupOutgoing?.status === 'pending' ? (
                <span className="px-2.5 py-1.5 rounded-lg bg-[var(--p-warning-soft)] border border-[var(--p-border)] text-xs text-[var(--p-warning)] inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Pending
                </span>
              ) : (
                <button
                  type="button"
                  disabled={startingUid === lookupResult.uid}
                  onClick={() => handleSendRequest(lookupResult)}
                  className="p-btn-primary px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                >
                  {startingUid === lookupResult.uid ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Send Request
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[160px]">
          <p className="text-xs font-medium text-[var(--p-muted)] pb-1">Saved Contacts</p>
          {filteredContacts.length === 0 ? (
            <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-5 text-center text-xs text-[var(--p-muted)]">
              {contacts.length === 0
                ? 'No saved contacts yet. Look up a teammate by @username above.'
                : 'No contacts match your filter. Press Lookup to search globally by @username.'}
            </div>
          ) : (
            filteredContacts.map((c) => (
              <button
                key={c.uid}
                type="button"
                disabled={startingUid === c.uid}
                onClick={() =>
                  handleStartChat({
                    uid: c.uid,
                    username: c.username,
                    displayName: c.nickname || c.displayName,
                    bio: '',
                    avatarPreset: c.avatarPreset,
                    status: 'offline',
                    lastSeen: c.updatedAt,
                    createdAt: c.createdAt,
                    updatedAt: c.updatedAt,
                  })
                }
                className="w-full p-2.5 rounded-xl hover:bg-[var(--p-surface-hover)] transition-colors flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={c.nickname || c.displayName} preset={c.avatarPreset} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--p-text)] truncate">
                      {c.nickname || c.displayName}
                    </p>
                    <p className="text-xs text-[var(--p-muted)] truncate">@{c.username}</p>
                  </div>
                </div>
                {startingUid === c.uid && <Loader2 className="w-4 h-4 animate-spin text-[var(--p-accent-text)]" />}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
