import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, ShieldAlert, Video } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatConversationTime } from '../lib/time';
import { buildDirectConversationId } from '../services/pulseService';
import { Avatar } from './Avatar';
import { OutgoingCallRequest } from './CallOverlay';

interface CallsViewProps {
  onStartCall: (req: OutgoingCallRequest) => void;
}

export function CallsView({ onStartCall }: CallsViewProps) {
  const { profile, calls, contacts } = useAuth();
  if (!profile) return null;

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)] p-6 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="border-b border-[var(--p-border)] pb-5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)]">
            Voice &amp; Video Calls
          </h1>
          <p className="text-sm text-[var(--p-muted)] mt-1">
            Peer-to-peer WebRTC calls signaled through Firestore with real-time call history.
          </p>
        </div>

        {/* Quick Call from Contacts */}
        {contacts.length > 0 && (
          <section className="rounded-2xl p-card p-5 space-y-3.5">
            <h2 className="font-display text-sm font-semibold text-[var(--p-text)]">
              Quick Start a Call
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {contacts.slice(0, 6).map((c) => {
                const convId = buildDirectConversationId(profile.uid, c.uid);
                const peerObj = {
                  uid: c.uid,
                  username: c.username,
                  displayName: c.nickname || c.displayName,
                  bio: '',
                  avatarPreset: c.avatarPreset,
                  status: 'offline' as const,
                  lastSeen: c.updatedAt,
                  createdAt: c.createdAt,
                  updatedAt: c.updatedAt,
                };
                return (
                  <div
                    key={c.uid}
                    className="p-3 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={peerObj.displayName} preset={c.avatarPreset} size="xs" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--p-text)] truncate">
                          {peerObj.displayName}
                        </p>
                        <p className="text-[11px] text-[var(--p-muted)] truncate">@{c.username}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({ peer: peerObj, callType: 'voice', conversationId: convId })
                        }
                        title="Voice Call"
                        aria-label={`Voice call ${peerObj.displayName}`}
                        className="min-h-[38px] min-w-[38px] p-2 rounded-xl bg-[var(--p-signal-soft)] hover:brightness-105 text-[var(--p-signal)] border border-[var(--p-signal-border)] flex items-center justify-center transition-all"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({ peer: peerObj, callType: 'video', conversationId: convId })
                        }
                        title="Video Call"
                        aria-label={`Video call ${peerObj.displayName}`}
                        className="min-h-[38px] min-w-[38px] p-2 rounded-xl bg-[var(--p-accent-soft)] hover:brightness-105 text-[var(--p-accent-text)] border border-[var(--p-accent-border)] flex items-center justify-center transition-all"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Call History */}
        <section className="rounded-2xl p-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--p-border)] flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[var(--p-text)]">
              Recent Call Logs
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--p-muted)]">
              {calls.length} logs
            </span>
          </div>

          {calls.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="font-display text-base font-medium text-[var(--p-text)]">
                No call history yet
              </p>
              <p className="text-xs text-[var(--p-muted)]">
                Start a 1-to-1 voice or video call from any direct chat header or contact above.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--p-border)]">
              {calls.map((c) => {
                const isOutgoing = c.callerId === profile.uid;
                const peerName = isOutgoing ? c.calleeName : c.callerName;
                const peerUsername = isOutgoing ? c.calleeUsername : c.callerUsername;
                const peerUid = isOutgoing ? c.calleeId : c.callerId;
                const peerAvatar = isOutgoing ? c.calleeAvatar : c.callerAvatar;
                const isMissed = c.status === 'missed' || c.status === 'rejected';

                return (
                  <div
                    key={c.id}
                    className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-[var(--p-surface-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={peerName} preset={peerAvatar} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--p-text)] truncate">
                            {peerName}
                          </span>
                          <span className="text-xs text-[var(--p-muted)]">@{peerUsername}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs mt-0.5">
                          {isMissed ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-[var(--p-danger)]" />
                          ) : isOutgoing ? (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                          ) : (
                            <PhoneIncoming className="w-3.5 h-3.5 text-[var(--p-success)]" />
                          )}
                          <span className={isMissed ? 'text-[var(--p-danger)]' : 'text-[var(--p-muted)]'}>
                            {c.callType === 'video' ? 'Video' : 'Voice'} · {c.status}
                            {c.durationSec > 0
                              ? ` (${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s)`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-[var(--p-muted)] font-mono-tabular">
                        {formatConversationTime(c.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onStartCall({
                            peer: {
                              uid: peerUid,
                              username: peerUsername,
                              displayName: peerName,
                              bio: '',
                              avatarPreset: peerAvatar,
                              status: 'offline',
                              lastSeen: c.createdAt,
                              createdAt: c.createdAt,
                              updatedAt: c.createdAt,
                            },
                            callType: c.callType,
                            conversationId: c.conversationId,
                          })
                        }
                        aria-label={`Call ${peerName} back`}
                        className="p-2 rounded-xl bg-[var(--p-accent-soft)] hover:brightness-105 text-[var(--p-accent-text)] border border-[var(--p-accent-border)] transition-all"
                      >
                        {c.callType === 'video' ? (
                          <Video className="w-4 h-4" />
                        ) : (
                          <Phone className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Honest WebRTC Architecture Note */}
        <section className="rounded-2xl p-card p-5 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[var(--p-signal)] shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-[var(--p-muted)] leading-relaxed">
            <p className="font-semibold text-[var(--p-text)]">Free-Tier WebRTC Calling Architecture</p>
            <p>
              Calls connect peer-to-peer using free public Google STUN servers with Firestore
              signaling. Symmetric corporate NATs or strict firewalls that block direct P2P paths
              require a paid TURN relay (excluded to stay 100% zero-cost). Multi-party group mesh
              SFU servers are planned for future scaling.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
