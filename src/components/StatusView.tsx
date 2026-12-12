import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { compressImageToDataUrl, formatBytes, readBlobAsDataUrl } from '../lib/media';
import { formatConversationTime } from '../lib/time';
import { dataUrlToBlobUrl, formatVideoDuration, getVideoMetadata } from '../utils/videoUtils';
import {
  createStatusPost,
  deleteStatusPost,
  findUserByUsername,
  sendMessage,
  sendMessageRequest,
  startOrOpenDirectChat,
  toggleStatusReaction,
} from '../services/pulseService';
import { AvatarPreset, StatusPost } from '../types/pulse';
import { Avatar, AVATAR_PRESET_STYLES } from './Avatar';
import { ImageLightboxModal, LightboxImageData } from './ImageLightboxModal';

interface StatusViewProps {
  onOpenConversation: (conversationId: string) => void;
}

const PRESETS: AvatarPreset[] = ['violet', 'cyan', 'obsidian', 'emerald', 'amber', 'rose'];
const STATUS_EMOJIS = ['🔥', '❤️', '👏', '😮', '🚀'];

function StatusVideoPlayer({ src, maxHeightClass = 'max-h-64' }: { src: string; maxHeightClass?: string }) {
  const [playableSrc, setPlayableSrc] = useState<string>('');
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const converted = dataUrlToBlobUrl(src, 'video/webm');
    setPlayableSrc(converted.url);
    void getVideoMetadata(src).then((meta) => {
      if (!active) return;
      if (meta.duration > 0) setDurationSec(meta.duration);
      if (meta.thumbnail) setPosterUrl(meta.thumbnail);
    });
    return () => {
      active = false;
      if (converted.isObjectUrl && converted.url) {
        URL.revokeObjectURL(converted.url);
      }
    };
  }, [src]);

  return (
    <div className="relative bg-black text-white">
      <video
        src={playableSrc || undefined}
        poster={posterUrl || undefined}
        controls
        playsInline
        preload="metadata"
        className={`w-full ${maxHeightClass} object-contain bg-black`}
      />
      {durationSec > 0 && (
        <span className="pointer-events-none absolute top-2 right-2 px-2 py-0.5 rounded-md bg-black/75 text-[10px] font-mono-tabular text-cyan-300 border border-white/15">
          {formatVideoDuration(durationSec)}
        </span>
      )}
    </div>
  );
}

export function StatusView({ onOpenConversation }: StatusViewProps) {
  const { profile, contacts, blockedUsers, conversations, incomingRequests, outgoingRequests } =
    useAuth();
  const [statuses, setStatuses] = useState<StatusPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyNotice, setReplyNotice] = useState<string | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<'text' | 'image' | 'video'>('text');
  const [text, setText] = useState('');
  const [bgPreset, setBgPreset] = useState<AvatarPreset>('violet');
  const [visibility, setVisibility] = useState<'contacts' | 'public'>('public');
  const [mediaDataUrl, setMediaDataUrl] = useState('');
  const [posting, setPosting] = useState(false);

  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [replyingPostId, setReplyingPostId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<LightboxImageData | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!profile) return;
    const q = query(
      collection(db, 'statuses'),
      where('expiresAt', '>', Timestamp.now()),
      orderBy('expiresAt', 'asc'),
      limit(50)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StatusPost);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setStatuses(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'statuses');
        } catch (wrapped) {
          setError(parseFirestoreErrorMessage(wrapped));
        }
      }
    );
  }, [profile]);

  const visibleStatuses = useMemo(() => {
    if (!profile) return [];
    const contactSet = new Set(contacts.map((c) => c.uid));
    const blockedSet = new Set(blockedUsers.map((b) => b.blockedUid));

    return statuses.filter((s) => {
      if (blockedSet.has(s.authorId)) return false;
      if (s.authorId === profile.uid) return true;
      if (s.visibility === 'public') return true;
      return contactSet.has(s.authorId);
    });
  }, [blockedUsers, contacts, profile, statuses]);

  if (!profile) return null;

  const handlePickMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      if (file.type.startsWith('image/')) {
        const compressed = await compressImageToDataUrl(file, 960, 420_000);
        setKind('image');
        setMediaDataUrl(compressed.dataUrl);
      } else if (file.type.startsWith('video/')) {
        if (file.size > 350_000) {
          setError(
            `Video clip is ${formatBytes(file.size)}. Status clips are capped at 350 KB under Firebase Spark inline storage.`
          );
          return;
        }
        const dataUrl = await readBlobAsDataUrl(file);
        if (dataUrl.length > 475_000) {
          setError('Encoded video clip exceeds the 475 KB Spark status media limit.');
          return;
        }
        setKind('video');
        setMediaDataUrl(dataUrl);
      } else {
        setError('Choose an image or short video file for a status update.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare media.');
    }
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !mediaDataUrl) return;
    setPosting(true);
    setError(null);
    try {
      await createStatusPost({
        author: profile,
        kind,
        text: text.trim(),
        bgPreset,
        mediaDataUrl,
        visibility,
      });
      setText('');
      setMediaDataUrl('');
      setKind('text');
      setComposerOpen(false);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setPosting(false);
    }
  };

  const handleReplyDm = async (post: StatusPost) => {
    const msgText = (replyTextMap[post.id] || '').trim();
    if (!msgText || replyingPostId) return;
    setError(null);
    setReplyNotice(null);
    setReplyingPostId(post.id);

    try {
      const isContact = contacts.some((c) => c.uid === post.authorId);
      const hasDirectConv = conversations.some(
        (c) => c.type === 'direct' && c.peerUid === post.authorId
      );
      const hasAcceptedRequest =
        incomingRequests.some((r) => r.fromUid === post.authorId && r.status === 'accepted') ||
        outgoingRequests.some((r) => r.toUid === post.authorId && r.status === 'accepted');

      if (isContact || hasDirectConv || hasAcceptedRequest) {
        const convId = await startOrOpenDirectChat(profile, {
          uid: post.authorId,
          pulseId: '',
          username: post.authorUsername,
          normalizedUsername: post.authorUsername.toLowerCase(),
          displayName: post.authorName,
          bio: '',
          avatarPreset: post.authorAvatar,
          discoverableById: true,
          discoverableByUsername: true,
          status: 'offline',
          lastSeen: post.createdAt,
          createdAt: post.createdAt,
          updatedAt: post.createdAt,
        });
        await sendMessage({
          conversationId: convId,
          sender: profile,
          text: `Replied to your status "${post.text || post.kind}": ${msgText}`,
          members: [],
        });
        setReplyTextMap((prev) => ({ ...prev, [post.id]: '' }));
        onOpenConversation(convId);
        return;
      }

      const pendingIncoming = incomingRequests.find(
        (r) => r.fromUid === post.authorId && r.status === 'pending'
      );
      if (pendingIncoming) {
        setError(
          `${post.authorName} already sent you a pending message request. Accept it in Find People to chat.`
        );
        return;
      }

      const targetProfile = await findUserByUsername(post.authorUsername, profile.uid);
      if (!targetProfile) {
        setError(
          `Cannot reach @${post.authorUsername} directly because their discovery privacy is restricted.`
        );
        return;
      }

      await sendMessageRequest({
        fromUser: profile,
        toUser: targetProfile,
        note: `Status reply: ${msgText}`,
      });
      setReplyTextMap((prev) => ({ ...prev, [post.id]: '' }));
      setReplyNotice(
        `Message request sent to ${post.authorName} (@${post.authorUsername}) with your reply note.`
      );
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setReplyingPostId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)] p-5 pb-24 sm:p-8 sm:pb-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--p-border)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--p-text)]">
              24h Status Updates
            </h1>
            <p className="text-sm text-[var(--p-muted)] mt-1">
              Share ephemeral moments visible to your contacts or everyone for 24 hours.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="px-4 py-2.5 rounded-xl p-btn-primary text-xs font-semibold inline-flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Post Status
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3.5 text-xs text-[var(--p-danger)] flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {replyNotice && (
          <div className="rounded-xl bg-[var(--p-success-soft)] border border-emerald-500/30 p-3.5 text-xs text-[var(--p-success)] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {replyNotice}
            </span>
            <button type="button" onClick={() => setReplyNotice(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-12 flex items-center justify-center gap-2 text-sm text-[var(--p-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--p-accent)]" />
            Loading active statuses...
          </div>
        ) : visibleStatuses.length === 0 ? (
          <div className="rounded-2xl p-card p-12 text-center space-y-3">
            <div className="mx-auto h-12 w-12 rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] flex items-center justify-center text-[var(--p-signal)]">
              <Sparkles className="w-6 h-6" />
            </div>
            <p className="font-display text-base font-semibold text-[var(--p-text)]">
              No active 24h statuses right now
            </p>
            <p className="text-xs text-[var(--p-muted)] max-w-sm mx-auto">
              Post a quick text update or compressed snapshot that automatically expires in 24 hours.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {visibleStatuses.map((post) => {
              const isMine = post.authorId === profile.uid;
              const myEmoji = post.reactions?.[profile.uid];
              const counts = Object.values(post.reactions || {}).reduce<Record<string, number>>(
                (acc, e) => {
                  acc[e] = (acc[e] || 0) + 1;
                  return acc;
                },
                {}
              );

              return (
                <article
                  key={post.id}
                  className="rounded-2xl p-card overflow-hidden flex flex-col"
                >
                  <div className="p-4 flex items-center justify-between gap-3 border-b border-[var(--p-border)]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={post.authorName} preset={post.authorAvatar} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--p-text)] truncate">
                          {post.authorName}
                        </p>
                        <p className="text-[11px] text-[var(--p-muted)]">
                          @{post.authorUsername} · {formatConversationTime(post.createdAt)} ·{' '}
                          {post.visibility === 'contacts' ? 'Contacts' : 'Everyone'}
                        </p>
                      </div>
                    </div>
                    {isMine && (
                      <button
                        type="button"
                        onClick={() => void deleteStatusPost(post.id)}
                        aria-label="Delete status"
                        className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {post.kind === 'text' && !post.mediaDataUrl ? (
                    <div
                      className={`p-8 min-h-[160px] flex items-center justify-center text-center text-white ${
                        AVATAR_PRESET_STYLES[post.bgPreset]?.bg || AVATAR_PRESET_STYLES.violet.bg
                      }`}
                    >
                      <p className="font-display text-lg font-medium leading-relaxed">
                        {post.text}
                      </p>
                    </div>
                  ) : (
                    <div className="bg-[var(--p-surface)]">
                      {post.kind === 'video' ? (
                        <StatusVideoPlayer src={post.mediaDataUrl} maxHeightClass="max-h-64" />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: post.mediaDataUrl,
                              name: post.text || `${post.authorName} status`,
                              senderName: post.authorName,
                              timestampLabel: formatConversationTime(post.createdAt),
                            })
                          }
                          className="block w-full text-left group cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
                        >
                          <img
                            src={post.mediaDataUrl}
                            alt={post.text || 'Status media'}
                            className="w-full max-h-64 object-cover group-hover:opacity-95 transition-opacity"
                          />
                        </button>
                      )}
                      {post.text && (
                        <p className="px-4 py-3 text-xs text-[var(--p-text-secondary)] border-t border-[var(--p-border)]">
                          {post.text}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="p-4 space-y-3 mt-auto">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {STATUS_EMOJIS.map((emo) => {
                        const count = counts[emo] || 0;
                        const active = myEmoji === emo;
                        return (
                          <button
                            key={emo}
                            type="button"
                            onClick={() =>
                              void toggleStatusReaction({
                                statusId: post.id,
                                uid: profile.uid,
                                emoji: emo,
                                currentEmoji: myEmoji,
                              })
                            }
                            className={`px-2 py-1 rounded-lg text-xs border transition-colors ${
                              active
                                ? 'bg-[var(--p-accent-soft)] border-[var(--p-accent-border)] text-[var(--p-accent-text)]'
                                : 'bg-[var(--p-surface)] border-[var(--p-border)] text-[var(--p-text-secondary)] hover:bg-[var(--p-surface-hover)]'
                            }`}
                          >
                            {emo} {count > 0 ? count : ''}
                          </button>
                        );
                      })}
                    </div>

                    {!isMine && (
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <MessageSquare className="w-3.5 h-3.5 text-[var(--p-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={replyTextMap[post.id] || ''}
                            onChange={(e) =>
                              setReplyTextMap((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            placeholder="Reply privately via DM..."
                            className="w-full pl-8 pr-3 py-2 rounded-xl p-input text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleReplyDm(post)}
                          disabled={!(replyTextMap[post.id] || '').trim() || replyingPostId === post.id}
                          aria-label="Send status reply"
                          className="p-2 rounded-xl p-btn-primary disabled:opacity-40"
                        >
                          {replyingPostId === post.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Status Composer Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--p-backdrop)] backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handlePost}
            className="w-full max-w-md rounded-2xl glass-panel p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">
                Post 24h Status
              </h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close composer"
                className="text-[var(--p-muted)] hover:text-[var(--p-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Share what's happening..."
              maxLength={500}
              className="w-full px-3.5 py-2.5 rounded-xl p-input text-sm resize-none"
            />

            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/*"
              onChange={handlePickMedia}
              className="hidden"
            />

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3 py-2 rounded-xl p-btn-secondary text-xs inline-flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                {mediaDataUrl ? 'Change Media' : 'Add Image / Clip'}
              </button>

              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'contacts' | 'public')}
                className="px-3 py-2 rounded-xl p-input text-xs"
              >
                <option value="public">Visible to Everyone</option>
                <option value="contacts">Contacts Only</option>
              </select>
            </div>

            {mediaDataUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-[var(--p-border)]">
                {kind === 'video' ? (
                  <StatusVideoPlayer src={mediaDataUrl} maxHeightClass="max-h-48" />
                ) : (
                  <img src={mediaDataUrl} alt="Preview" className="w-full max-h-48 object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMediaDataUrl('');
                    setKind('text');
                  }}
                  aria-label="Remove media"
                  className="absolute top-2 right-2 p-1 rounded-lg bg-black/70 text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-6 gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setBgPreset(p)}
                    className={`h-8 rounded-lg ${AVATAR_PRESET_STYLES[p].bg} ${
                      bgPreset === p ? 'ring-2 ring-[var(--p-accent)]' : 'opacity-65'
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-xl p-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={posting || (!text.trim() && !mediaDataUrl)}
                className="px-4 py-2 rounded-xl p-btn-primary disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {posting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Publish 24h Status
              </button>
            </div>
          </form>
        </div>
      )}

      <ImageLightboxModal
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
