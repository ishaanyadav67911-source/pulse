import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AtSign,
  Ban,
  Check,
  Clock,
  Fingerprint,
  Inbox,
  Loader2,
  MessageSquare,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { formatLastSeen, formatMessageTime } from '../lib/time';
import {
  normalizePulseId,
  normalizeUsername,
  validatePulseId,
  validateUsername,
} from '../lib/validation';
import {
  acceptMessageRequest,
  addContact,
  blockUser,
  buildDirectConversationId,
  cancelMessageRequest,
  declineMessageRequest,
  findUserByPulseId,
  findUserByUsername,
  sendMessageRequest,
  startOrOpenDirectChat,
} from '../services/pulseService';
import { BLUEPRINT_LIMITS, MessageRequest, PublicUserProfile } from '../types/pulse';
import { Avatar } from './Avatar';

interface FindPeopleViewProps {
  onOpenConversation: (conversationId: string) => void;
}

type SearchMode = 'pulseId' | 'username';
type RequestTab = 'incoming' | 'outgoing';

export function FindPeopleView({ onOpenConversation }: FindPeopleViewProps) {
  const { profile, contacts, blockedUsers, conversations, incomingRequests, outgoingRequests } =
    useAuth();

  const [mode, setMode] = useState<SearchMode>('pulseId');
  const [queryInput, setQueryInput] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [foundUser, setFoundUser] = useState<PublicUserProfile | null>(null);

  const [reqTab, setReqTab] = useState<RequestTab>('incoming');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const pendingIncomingCount = useMemo(
    () => incomingRequests.filter((r) => r.status === 'pending').length,
    [incomingRequests]
  );

  if (!profile) return null;

  const switchMode = (next: SearchMode) => {
    setMode(next);
    setQueryInput('');
    setSearchError(null);
    setFoundUser(null);
    setHasSearched(false);
    setActionFeedback(null);
    setActionError(null);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    setActionFeedback(null);
    setActionError(null);
    setFoundUser(null);

    if (mode === 'pulseId') {
      const cleanId = normalizePulseId(queryInput);
      const err = validatePulseId(cleanId);
      if (err) {
        setSearchError(err);
        setHasSearched(false);
        return;
      }
      if (profile.pulseId && cleanId === profile.pulseId) {
        setSearchError('That is your own permanent PULSE ID.');
        setHasSearched(false);
        return;
      }

      setSearching(true);
      setHasSearched(true);
      try {
        const res = await findUserByPulseId(cleanId, profile.uid);
        setFoundUser(res);
      } catch (err2) {
        setSearchError(parseFirestoreErrorMessage(err2));
      } finally {
        setSearching(false);
      }
    } else {
      const cleanUser = normalizeUsername(queryInput);
      const err = validateUsername(cleanUser);
      if (err) {
        setSearchError(err);
        setHasSearched(false);
        return;
      }
      if (cleanUser === profile.username) {
        setSearchError('That is your own username.');
        setHasSearched(false);
        return;
      }

      setSearching(true);
      setHasSearched(true);
      try {
        const res = await findUserByUsername(cleanUser, profile.uid);
        setFoundUser(res);
      } catch (err2) {
        setSearchError(parseFirestoreErrorMessage(err2));
      } finally {
        setSearching(false);
      }
    }
  };

  // Relationship evaluation for the found user
  const relationship = useMemo(() => {
    if (!foundUser) return null;
    const isBlocked = blockedUsers.some((b) => b.blockedUid === foundUser.uid);
    const isContact = contacts.some((c) => c.uid === foundUser.uid);
    const convId = buildDirectConversationId(profile.uid, foundUser.uid);
    const hasConversation = conversations.some((c) => c.conversationId === convId);
    const incoming = incomingRequests.find((r) => r.fromUid === foundUser.uid);
    const outgoing = outgoingRequests.find((r) => r.toUid === foundUser.uid);
    const isAccepted =
      isContact ||
      hasConversation ||
      incoming?.status === 'accepted' ||
      outgoing?.status === 'accepted';
    return { isBlocked, isContact, hasConversation, incoming, outgoing, isAccepted };
  }, [blockedUsers, contacts, conversations, foundUser, incomingRequests, outgoingRequests, profile.uid]);

  const handleSendRequest = async () => {
    if (!foundUser) return;
    setActionError(null);
    setActionFeedback(null);
    setBusyId(`send:${foundUser.uid}`);
    try {
      await sendMessageRequest({
        fromUser: profile,
        toUser: foundUser,
        note: requestNote,
      });
      setRequestNote('');
      setActionFeedback(`Message request sent to ${foundUser.displayName}.`);
    } catch (err) {
      setActionError(parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenChat = async (peer: PublicUserProfile) => {
    setActionError(null);
    setBusyId(`chat:${peer.uid}`);
    try {
      const convId = await startOrOpenDirectChat(profile, peer);
      onOpenConversation(convId);
    } catch (err) {
      setActionError(parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveContact = async (peer: PublicUserProfile) => {
    setActionError(null);
    setBusyId(`save:${peer.uid}`);
    try {
      await addContact(profile.uid, peer);
      setActionFeedback(`Saved @${peer.username} to your contacts.`);
    } catch (err) {
      setActionError(parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (req: MessageRequest) => {
    setActionError(null);
    setActionFeedback(null);
    setBusyId(`accept:${req.id}`);
    try {
      const convId = await acceptMessageRequest({ request: req, currentUser: profile });
      onOpenConversation(convId);
    } catch (err) {
      setActionError(parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (req: MessageRequest) => {
    setActionError(null);
    setActionFeedback(null);
    setBusyId(`decline:${req.id}`);
    try {
      await declineMessageRequest(req.id);
      setActionFeedback(`Declined request from @${req.fromUsername}.`);
    } catch (err) {
      setActionError(parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (req: MessageRequest) => {
    setActionError(null);
    setActionFeedback(null);
    setBusyId(`cancel:${req.id}`);
    try {
      await cancelMessageRequest(req.id);
      setActionFeedback(`Cancelled pending request to @${req.toUsername}.`);
    } catch (err) {
      setActionError(parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleBlockSender = async (req: MessageRequest) => {
    setActionError(null);
    setActionFeedback(null);
    setBusyId(`block:${req.id}`);
    try {
      await blockUser({
        ownerUid: profile.uid,
        peerUid: req.fromUid,
        username: req.fromUsername,
        displayName: req.fromName,
        reason: 'Blocked from incoming message request',
      });
      if (req.status === 'pending') {
        await declineMessageRequest(req.id).catch(() => {});
      }
      setActionFeedback(`Blocked @${req.fromUsername}. They can no longer send requests or messages.`);
    } catch (err) {
      setActionError(parseFirestoreErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)] p-6 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--p-border)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)]">
              Find People
            </h1>
            <p className="text-sm text-[var(--p-muted)] mt-1">
              Look up verified accounts by exact PULSE ID or @username. Public profiles only — emails
              and phone numbers stay private.
            </p>
          </div>
          {profile.pulseId && (
            <div className="rounded-xl p-card px-3.5 py-2 shrink-0">
              <p className="text-[10px] uppercase tracking-wider text-[var(--p-muted)]">Your PULSE ID</p>
              <p className="text-xs font-mono-tabular text-[var(--p-signal)] font-semibold mt-0.5">
                {profile.pulseId}
              </p>
            </div>
          )}
        </div>

        {/* Exact Lookup Section */}
        <section className="rounded-2xl p-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-[var(--p-text)]">
              Exact Directory Lookup
            </h2>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)]">
              <button
                type="button"
                onClick={() => switchMode('pulseId')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  mode === 'pulseId'
                    ? 'p-btn-primary'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                }`}
              >
                <Fingerprint className="w-3.5 h-3.5" />
                PULSE ID
              </button>
              <button
                type="button"
                onClick={() => switchMode('username')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  mode === 'username'
                    ? 'p-btn-primary'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                }`}
              >
                <AtSign className="w-3.5 h-3.5" />
                Username
              </button>
            </div>
          </div>

          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              {mode === 'pulseId' ? (
                <Fingerprint className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              ) : (
                <AtSign className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              )}
              <input
                type="text"
                value={queryInput}
                onChange={(e) => {
                  setQueryInput(
                    mode === 'pulseId'
                      ? e.target.value.toUpperCase()
                      : e.target.value.replace(/\s+/g, '')
                  );
                  setSearchError(null);
                }}
                placeholder={
                  mode === 'pulseId'
                    ? 'Enter exact PULSE ID (e.g. PLS-8472-1936)'
                    : 'Enter exact @username (case-insensitive)'
                }
                aria-label={mode === 'pulseId' ? 'Search by PULSE ID' : 'Search by username'}
                className={`w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl p-input text-sm ${
                  mode === 'pulseId' ? 'font-mono-tabular' : ''
                }`}
              />
            </div>
            <button
              type="submit"
              disabled={searching || !queryInput.trim()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl p-btn-primary disabled:opacity-50 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Search
            </button>
          </form>

          {/* Search Status States: Error / Loading / Empty / Result */}
          {searchError && (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3.5 text-xs text-[var(--p-danger)] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{searchError}</span>
            </div>
          )}

          {actionError && (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3.5 text-xs text-[var(--p-danger)] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
          )}

          {actionFeedback && (
            <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] p-3.5 text-xs text-[var(--p-signal)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{actionFeedback}</span>
            </div>
          )}

          {searching && (
            <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-5 flex items-center gap-3 text-xs text-[var(--p-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--p-accent)]" />
              <span>Looking up directory record...</span>
            </div>
          )}

          {!searching && hasSearched && !foundUser && !searchError && (
            <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-6 text-center space-y-1.5">
              <p className="text-sm font-medium text-[var(--p-text)]">
                No matching discoverable profile
              </p>
              <p className="text-xs text-[var(--p-muted)]">
                No account matched that exact {mode === 'pulseId' ? 'PULSE ID' : 'username'}, or
                the user has disabled discovery for this lookup method.
              </p>
            </div>
          )}

          {!searching && foundUser && relationship && (
            <div className="rounded-xl border border-[var(--p-signal-border)] bg-[var(--p-surface)] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <Avatar
                    name={foundUser.displayName}
                    preset={foundUser.avatarPreset}
                    photoDataUrl={foundUser.photoDataUrl}
                    status={foundUser.status}
                    size="lg"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-base font-semibold text-[var(--p-text)] truncate">
                        {foundUser.displayName}
                      </p>
                      {foundUser.pulseId && (
                        <span className="text-xs font-mono-tabular text-[var(--p-signal)]">
                          · {foundUser.pulseId}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--p-muted)]">
                      @{foundUser.username} · {foundUser.status === 'online' ? 'Online' : formatLastSeen(foundUser.lastSeen)}
                    </p>
                    {foundUser.bio && (
                      <p className="text-xs text-[var(--p-text-secondary)] leading-relaxed pt-0.5">
                        {foundUser.bio}
                      </p>
                    )}
                  </div>
                </div>

                {relationship.isAccepted && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!relationship.isContact && (
                      <button
                        type="button"
                        disabled={busyId === `save:${foundUser.uid}`}
                        onClick={() => void handleSaveContact(foundUser)}
                        className="px-3.5 py-2 rounded-xl p-btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Save Contact
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === `chat:${foundUser.uid}`}
                      onClick={() => void handleOpenChat(foundUser)}
                      className="px-4 py-2 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {busyId === `chat:${foundUser.uid}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                      Open Chat
                    </button>
                  </div>
                )}
              </div>

              {!relationship.isAccepted && (
                <div className="pt-3 border-t border-[var(--p-border)] space-y-3">
                  {relationship.incoming?.status === 'pending' ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-[var(--p-signal)]">
                        {foundUser.displayName} already sent you a message request.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === `accept:${relationship.incoming.id}`}
                          onClick={() => void handleAccept(relationship.incoming!)}
                          className="px-3.5 py-2 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Accept &amp; Chat
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `decline:${relationship.incoming.id}`}
                          onClick={() => void handleDecline(relationship.incoming!)}
                          className="px-3.5 py-2 rounded-xl p-btn-secondary text-xs"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ) : relationship.outgoing?.status === 'pending' ? (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-[var(--p-warning)] inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        Message request pending approval
                      </span>
                      <button
                        type="button"
                        disabled={busyId === `cancel:${relationship.outgoing.id}`}
                        onClick={() => void handleCancel(relationship.outgoing!)}
                        className="px-3 py-1.5 rounded-lg p-btn-secondary text-xs"
                      >
                        Cancel Request
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={requestNote}
                        onChange={(e) => setRequestNote(e.target.value)}
                        maxLength={BLUEPRINT_LIMITS.REQUEST_NOTE_MAX}
                        placeholder={
                          relationship.outgoing?.status === 'declined'
                            ? `Previous request declined (${relationship.outgoing.attemptCount}/${BLUEPRINT_LIMITS.MAX_REQUEST_ATTEMPTS} attempts) — optional note`
                            : 'Optional intro note (e.g. Hey, let’s connect on PULSE)'
                        }
                        className="flex-1 px-3.5 py-2 rounded-xl p-input text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === `send:${foundUser.uid}`}
                        onClick={() => void handleSendRequest()}
                        className="px-4 py-2 rounded-xl p-btn-primary disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        {busyId === `send:${foundUser.uid}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        {relationship.outgoing?.status === 'declined'
                          ? 'Re-send Request'
                          : 'Send Message Request'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Message Requests Queue */}
        <section className="rounded-2xl p-card overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[var(--p-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4 text-[var(--p-signal)]" />
              <h2 className="font-display text-base font-semibold text-[var(--p-text)]">
                Message Requests
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)]">
              <button
                type="button"
                onClick={() => setReqTab('incoming')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  reqTab === 'incoming'
                    ? 'p-btn-primary'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                }`}
              >
                Incoming ({pendingIncomingCount})
              </button>
              <button
                type="button"
                onClick={() => setReqTab('outgoing')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  reqTab === 'outgoing'
                    ? 'p-btn-primary'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                }`}
              >
                Sent ({outgoingRequests.length})
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--p-border)]">
            {reqTab === 'incoming' ? (
              incomingRequests.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <p className="text-sm font-medium text-[var(--p-text)]">
                    No incoming message requests
                  </p>
                  <p className="text-xs text-[var(--p-muted)]">
                    When someone finds you by your PULSE ID or @username, their request appears here
                    for your approval.
                  </p>
                </div>
              ) : (
                incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <Avatar name={req.fromName} preset={req.fromAvatar} size="md" />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[var(--p-text)] truncate">
                            {req.fromName}
                          </p>
                          {req.fromPulseId && (
                            <span className="text-[11px] font-mono-tabular text-[var(--p-signal)]">
                              {req.fromPulseId}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--p-muted)]">
                          @{req.fromUsername} · {formatMessageTime(req.updatedAt)}
                        </p>
                        {req.note && (
                          <p className="text-xs text-[var(--p-text-secondary)] bg-[var(--p-surface)] border border-[var(--p-border)] rounded-lg px-2.5 py-1.5 mt-1">
                            “{req.note}”
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {req.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === `accept:${req.id}`}
                            onClick={() => void handleAccept(req)}
                            className="px-3.5 py-2 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            {busyId === `accept:${req.id}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyId === `decline:${req.id}`}
                            onClick={() => void handleDecline(req)}
                            className="px-3 py-2 rounded-xl p-btn-secondary text-xs inline-flex items-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" />
                            Decline
                          </button>
                          <button
                            type="button"
                            disabled={busyId === `block:${req.id}`}
                            onClick={() => void handleBlockSender(req)}
                            title="Block user"
                            aria-label={`Block ${req.fromName}`}
                            className="p-2 rounded-xl border border-rose-500/25 text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)]"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : req.status === 'accepted' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenConversation(buildDirectConversationId(req.fromUid, req.toUid))
                          }
                          className="px-3.5 py-2 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] text-xs font-semibold text-[var(--p-accent-text)] inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Open Chat
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--p-muted)] font-medium">Declined</span>
                      )}
                    </div>
                  </div>
                ))
              )
            ) : outgoingRequests.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-[var(--p-text)]">No sent message requests</p>
                <p className="text-xs text-[var(--p-muted)]">
                  Search for someone above using their PULSE ID or @username to send a request.
                </p>
              </div>
            ) : (
              outgoingRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Avatar name={req.toName} preset={req.toAvatar} size="md" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--p-text)] truncate">
                          {req.toName}
                        </p>
                        {req.toPulseId && (
                          <span className="text-[11px] font-mono-tabular text-[var(--p-signal)]">
                            {req.toPulseId}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--p-muted)]">
                        @{req.toUsername} · Attempt {req.attemptCount}/{BLUEPRINT_LIMITS.MAX_REQUEST_ATTEMPTS} ·{' '}
                        {formatMessageTime(req.updatedAt)}
                      </p>
                      {req.note && (
                        <p className="text-xs text-[var(--p-text-secondary)] truncate">
                          Note: “{req.note}”
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {req.status === 'pending' && (
                      <>
                        <span className="text-xs text-[var(--p-warning)] font-medium px-2">
                          Pending
                        </span>
                        <button
                          type="button"
                          disabled={busyId === `cancel:${req.id}`}
                          onClick={() => void handleCancel(req)}
                          className="px-3 py-1.5 rounded-lg p-btn-secondary text-xs"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                    {req.status === 'accepted' && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenConversation(buildDirectConversationId(req.fromUid, req.toUid))
                        }
                        className="px-3.5 py-2 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] text-xs font-semibold text-[var(--p-accent-text)] inline-flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Open Chat
                      </button>
                    )}
                    {req.status === 'declined' && (
                      <span className="text-xs text-[var(--p-muted)] font-medium">Declined</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
