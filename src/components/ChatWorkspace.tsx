import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  ArrowLeft,
  BarChart3,
  Bot,
  Camera,
  Check,
  CheckCheck,
  Copy,
  Download,
  Edit3,
  FileText,
  Forward,
  Info,
  ListTodo,
  Loader2,
  Lock,
  LockOpen,
  Maximize2,
  Mic,
  Paperclip,
  Pause,
  Phone,
  Pin,
  PinOff,
  Play,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { stopMediaStream, usePermissions } from '../context/PermissionContext';
import {
  decryptMessageText,
  deriveSharedAesKey,
  encryptMessageText,
} from '../lib/crypto';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatBytes, prepareSparkAttachment, readBlobAsDataUrl } from '../lib/media';
import { formatDayDivider, formatLastSeen, formatMessageTime, isSameDay } from '../lib/time';
import { callConversationAi, callPersonalAi } from '../services/aiService';
import {
  createPersonalTask,
  editMessageText,
  fetchPeerPublicKey,
  markConversationRead,
  pinMessageInConversation,
  sendMessage,
  setTypingStatus,
  softDeleteMessage,
  toggleMessageReaction,
  unpinMessageInConversation,
  voteInPoll,
} from '../services/pulseService';
import {
  BLUEPRINT_LIMITS,
  Conversation,
  ConversationMember,
  Message,
  MessageAttachment,
  UserProfile,
} from '../types/pulse';
import { Avatar } from './Avatar';
import { ChatInfoDrawer } from './ChatInfoDrawer';
import { EmojiPicker } from './EmojiPicker';
import { ImageLightboxModal, type LightboxImageData } from './ImageLightboxModal';
import { InAppCameraModal, type CameraSendPayload } from './InAppCameraModal';
import { StickerPicker } from './StickerPicker';
import { StickerStoreModal } from './StickerStoreModal';
import { CustomStickerModal } from './CustomStickerModal';
import { StickerItem, CustomSticker } from '../types/sticker';
import { INITIAL_STICKER_PACKS } from '../data/stickerLibrary';
import {
  dataUrlToBlobUrl,
  formatVideoDuration,
  getVideoMetadata,
  isVideoAttachment,
  logVideoDiagnostic,
} from '../utils/videoUtils';

interface ChatWorkspaceProps {
  conversationId: string;
  onBackMobile: () => void;
  onConversationClosed: () => void;
  onStartCall?: (peer: UserProfile, callType: 'voice' | 'video', conversationId: string) => void;
}

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '😂', '😮', '🎉'];

function VoiceNotePlayer({
  attachment,
  isMine,
}: {
  attachment: MessageAttachment;
  isMine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(attachment.durationSec || 0);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = speed;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const cycleSpeed = () => {
    const next: 1 | 1.5 | 2 = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const seekToBar = (barIndex: number, totalBars: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const ratio = (barIndex + 1) / totalBars;
    audio.currentTime = Math.min(audio.duration, Math.max(0, ratio * audio.duration));
    setProgress(ratio * 100);
  };

  const bars = [35, 62, 48, 85, 70, 42, 92, 65, 52, 78, 88, 56, 44, 72, 60, 40];

  return (
    <div
      className={`flex items-center gap-2.5 min-w-[220px] sm:min-w-[260px] rounded-xl px-3 py-2 ${
        isMine
          ? 'bg-black/20 text-white'
          : 'bg-[var(--p-surface)] border border-[var(--p-border)] text-[var(--p-text)]'
      }`}
    >
      <audio
        ref={audioRef}
        src={attachment.dataUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(Math.round(d));
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) setProgress((el.currentTime / el.duration) * 100);
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
          isMine
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-[var(--p-accent-soft)] hover:bg-[var(--p-accent-border)] text-[var(--p-accent-text)]'
        }`}
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1.5">
        <div
          className="flex items-end gap-[3px] h-5 cursor-pointer"
          role="slider"
          aria-label="Voice note playback progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
        >
          {bars.map((height, idx) => {
            const threshold = ((idx + 1) / bars.length) * 100;
            const active = progress >= threshold;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => seekToBar(idx, bars.length)}
                aria-label={`Seek to ${Math.round(threshold)}%`}
                className={`flex-1 rounded-full transition-colors ${
                  playing ? 'animate-pulse-eq' : ''
                } ${
                  active
                    ? isMine
                      ? 'bg-cyan-300'
                      : 'bg-[var(--p-accent)]'
                    : isMine
                    ? 'bg-white/25 hover:bg-white/40'
                    : 'bg-[var(--p-border-strong)] hover:bg-[var(--p-muted)]'
                }`}
                style={{
                  height: `${height}%`,
                  animationDelay: playing ? `${idx * 55}ms` : undefined,
                }}
              />
            );
          })}
        </div>
        <div className="flex justify-between text-[10px] font-mono-tabular opacity-80">
          <span>{playing ? 'Playing' : 'Voice note'}</span>
          <span>
            {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={cycleSpeed}
        aria-label={`Playback speed ${speed}x`}
        className={`px-2 py-1 rounded-lg text-[10px] font-mono-tabular font-semibold shrink-0 transition-colors ${
          isMine
            ? 'bg-white/15 hover:bg-white/25 text-white'
            : 'bg-[var(--p-card)] border border-[var(--p-border)] hover:bg-[var(--p-surface-hover)] text-[var(--p-text-secondary)]'
        }`}
      >
        {speed}x
      </button>
    </div>
  );
}

function VideoPlayer({
  attachment,
  isMine,
}: {
  attachment: MessageAttachment;
  isMine: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error'>(
    'loading'
  );
  const [duration, setDuration] = useState<number>(
    typeof attachment.durationSec === 'number' &&
      Number.isFinite(attachment.durationSec) &&
      attachment.durationSec > 0
      ? attachment.durationSec
      : 0
  );
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [playableSrc, setPlayableSrc] = useState<string>('');
  const [loadingMetadata, setLoadingMetadata] = useState<boolean>(true);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const initialDuration =
      typeof attachment.durationSec === 'number' &&
      Number.isFinite(attachment.durationSec) &&
      attachment.durationSec > 0
        ? attachment.durationSec
        : 0;

    setDuration(initialDuration);
    setThumbnailUrl(null);
    setStatus('loading');
    setLoadingMetadata(true);
    setLoadProgress(15);
    setErrorDetail(null);

    const converted = dataUrlToBlobUrl(
      attachment.dataUrl || '',
      attachment.mimeType || 'video/webm'
    );

    if (!converted.url) {
      setStatus('error');
      setLoadingMetadata(false);
      setErrorDetail('Video data is missing or invalid.');
      return () => {
        active = false;
      };
    }

    setPlayableSrc(converted.url);
    setLoadProgress(45);

    void getVideoMetadata(attachment.dataUrl || '')
      .then((meta) => {
        if (!active) return;
        const resolvedDuration =
          Number.isFinite(meta.duration) && meta.duration > 0 ? meta.duration : initialDuration;
        if (resolvedDuration > 0) {
          setDuration(resolvedDuration);
        }
        if (meta.thumbnail) {
          setThumbnailUrl(meta.thumbnail);
        }
        setLoadProgress(100);
        setLoadingMetadata(false);
        setStatus((prev) => (prev === 'loading' ? 'ready' : prev));
        logVideoDiagnostic('player_metadata_ready', {
          name: attachment.name,
          mimeType: attachment.mimeType,
          storedDuration: initialDuration,
          resolvedDuration,
          hasThumbnail: Boolean(meta.thumbnail),
          isObjectUrl: converted.isObjectUrl,
        });
      })
      .catch(() => {
        if (!active) return;
        setLoadingMetadata(false);
        setStatus((prev) => (prev === 'loading' ? 'ready' : prev));
      });

    return () => {
      active = false;
      if (converted.isObjectUrl && converted.url) {
        URL.revokeObjectURL(converted.url);
      }
    };
  }, [attachment.dataUrl, attachment.durationSec, attachment.mimeType, attachment.name]);

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video || status === 'error') return;

    if (status === 'playing') {
      video.pause();
      setStatus('paused');
      return;
    }

    try {
      setIsBuffering(true);
      video.muted = isMuted;
      if (video.ended || status === 'ended') {
        video.currentTime = 0;
      }
      await video.play();
      setStatus('playing');
      setIsBuffering(false);
    } catch (err) {
      setIsBuffering(false);
      // Fallback: if browser blocks unmuted playback despite user gesture, retry muted cleanly
      try {
        video.muted = true;
        setIsMuted(true);
        await video.play();
        setStatus('playing');
      } catch {
        setStatus('error');
        setErrorDetail(
          err instanceof Error ? err.message : 'Unable to play this video format in your browser.'
        );
      }
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const showOverlayControls = status !== 'playing';
  const durationLabel =
    duration > 0 ? formatVideoDuration(duration) : loadingMetadata ? 'Loading...' : 'Video';

  return (
    <div
      className={`relative rounded-2xl overflow-hidden bg-black border border-white/15 w-full max-w-[280px] sm:max-w-[330px] shadow-[var(--p-shadow-md)] group text-white ${
        isMine ? 'ml-auto' : ''
      }`}
    >
      <div className="relative flex items-center justify-center bg-black min-h-[160px] max-h-[360px]">
        {thumbnailUrl && showOverlayControls && (
          <img
            src={thumbnailUrl}
            alt={attachment.name || 'Video preview'}
            className="w-full max-h-[360px] object-contain rounded-2xl pointer-events-none select-none block"
          />
        )}

        <video
          ref={videoRef}
          src={playableSrc || undefined}
          poster={thumbnailUrl || undefined}
          preload="metadata"
          playsInline
          muted={isMuted}
          controls={!showOverlayControls}
          className={`w-full max-h-[360px] object-contain bg-black rounded-2xl block ${
            thumbnailUrl && showOverlayControls ? 'absolute inset-0 h-full opacity-0 pointer-events-none' : 'relative'
          }`}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(Math.max(1, Math.round(d)));
            }
            setLoadingMetadata(false);
            setStatus((prev) => (prev === 'loading' ? 'ready' : prev));
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(Math.max(1, Math.round(d)));
            }
          }}
          onProgress={(e) => {
            const el = e.currentTarget;
            if (el.buffered.length > 0 && Number.isFinite(el.duration) && el.duration > 0) {
              const pct = Math.round((el.buffered.end(el.buffered.length - 1) / el.duration) * 100);
              setLoadProgress(Math.min(100, Math.max(45, pct)));
            }
          }}
          onCanPlay={() => {
            setIsBuffering(false);
            setLoadProgress(100);
            setLoadingMetadata(false);
            setStatus((prev) => (prev === 'loading' ? 'ready' : prev));
          }}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => {
            setIsBuffering(false);
            setStatus('playing');
          }}
          onPause={() => {
            setIsBuffering(false);
            setStatus((prev) => (prev === 'ended' || prev === 'error' ? prev : 'paused'));
          }}
          onEnded={() => {
            setIsBuffering(false);
            setStatus('ended');
          }}
          onError={() => {
            setIsBuffering(false);
            setLoadingMetadata(false);
            setStatus('error');
            setErrorDetail('Unable to play this video format in this browser.');
          }}
        />

        {status === 'error' && (
          <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-2 p-4 text-center z-20">
            <Video className="w-6 h-6 text-rose-400" />
            <p className="text-xs text-rose-200 font-medium">
              {errorDetail || 'Unable to play video.'}
            </p>
            {playableSrc && (
              <a
                href={playableSrc}
                download={attachment.name || 'pulse-video.webm'}
                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download Video ({formatBytes(attachment.size)})
              </a>
            )}
          </div>
        )}

        {showOverlayControls && status !== 'error' && (
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            aria-label="Play video"
            className="absolute inset-0 flex items-center justify-center bg-black/30 hover:bg-black/45 transition z-10"
          >
            <div className="h-14 w-14 rounded-full bg-[#5646f5]/95 hover:bg-[#6658f6] text-white flex items-center justify-center shadow-lg transition-transform group-hover:scale-105 ring-1 ring-white/25">
              {isBuffering || (loadingMetadata && !playableSrc) ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Play className="w-6 h-6 ml-0.5 fill-current" />
              )}
            </div>
          </button>
        )}

        {loadingMetadata && status !== 'error' && (
          <div className="absolute top-2 left-2 right-12 h-1 rounded-full bg-white/15 overflow-hidden z-20 pointer-events-none">
            <div
              className="h-full bg-cyan-400 transition-all duration-200"
              style={{ width: `${Math.min(100, loadProgress)}%` }}
            />
          </div>
        )}

        {status !== 'playing' && status !== 'error' && (
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
            className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white border border-white/15 z-20"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        )}

        {status !== 'playing' && status !== 'error' && (
          <div className="absolute bottom-2 right-2 px-2.5 py-0.5 rounded-lg bg-black/75 backdrop-blur-md text-[11px] font-mono-tabular text-cyan-300 pointer-events-none shadow-md border border-white/15 z-20">
            {durationLabel}
          </div>
        )}
      </div>
    </div>
  );
}

export function ChatWorkspace({
  conversationId,
  onBackMobile,
  onConversationClosed,
  onStartCall,
}: ChatWorkspaceProps) {
  const { profile, settings, conversations, blockedUsers, myPrivateKey } = useAuth();
  const { capabilities, statuses, acquireMicrophone, openPermissionPrompt } = usePermissions();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [members, setMembers] = useState<ConversationMember[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [msgLimit, setMsgLimit] = useState(50);
  const [peerProfile, setPeerProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [unreadAnchorId, setUnreadAnchorId] = useState<string | null>(null);

  // E2EE per-chat session
  const [e2eeActive, setE2eeActive] = useState(false);
  const [sharedAesKey, setSharedAesKey] = useState<CryptoKey | null>(null);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});

  // Attachments, Voice Recording, Polls
  const [pendingAttachment, setPendingAttachment] = useState<MessageAttachment | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedVoice, setRecordedVoice] = useState<MessageAttachment | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordSecRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);

  const [installedPackIds, setInstalledPackIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('pulse_installed_packs');
      if (stored) return JSON.parse(stored);
      return INITIAL_STICKER_PACKS.map(p => p.id);
    } catch {
      return INITIAL_STICKER_PACKS.map(p => p.id);
    }
  });

  const [favoritePackIds, setFavoritePackIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('pulse_favorite_packs') || '[]');
    } catch {
      return [];
    }
  });

  const [customStickers, setCustomStickers] = useState<CustomSticker[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('pulse_custom_stickers') || '[]');
    } catch {
      return [];
    }
  });

  const [stickerStoreOpen, setStickerStoreOpen] = useState(false);
  const [customStickerModalOpen, setCustomStickerModalOpen] = useState(false);
  const [recentStickerIds, setRecentStickerIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('pulse_recent_stickers') || '[]');
    } catch {
      return [];
    }
  });
  const [lightboxImage, setLightboxImage] = useState<LightboxImageData | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);

  const handleCameraSendMedia = async ({
    blob,
    type,
    name,
    mimeType,
    durationSec,
    caption,
  }: CameraSendPayload) => {
    if (!profile) {
      throw new Error('Please sign in to send media.');
    }
    if (isPeerBlocked) {
      throw new Error('Unblock this user before sending media.');
    }
    const file = new File([blob], name, {
      type: mimeType || blob.type || (type === 'video' ? 'video/webm' : 'image/jpeg'),
    });
    const prepared = await prepareSparkAttachment(file, { durationSec });
    logVideoDiagnostic('camera_send_prepared', {
      type,
      name: prepared.name,
      mimeType: prepared.mimeType,
      size: prepared.size,
      durationSec: prepared.durationSec,
    });
    setSending(true);
    setError(null);
    try {
      await sendMessage({
        conversationId,
        sender: profile,
        text: caption.trim(),
        members,
        kind: 'file',
        attachment: prepared,
      });
    } catch (err) {
      const msg = parseFirestoreErrorMessage(err);
      setError(msg);
      throw new Error(msg);
    } finally {
      setSending(false);
    }
  };

  const handleSelectSticker = async (item: StickerItem | CustomSticker) => {
    setStickerPickerOpen(false);
    try {
      const assetUrl = 'assetUrl' in item ? item.assetUrl : '';
      const name = 'id' in item ? item.id : 'sticker';
      if (!assetUrl) return;

      let blob: Blob;
      let mimeType = 'image/svg+xml';
      if (assetUrl.startsWith('data:')) {
        const parts = assetUrl.split(',');
        const mimeMatch = parts[0]?.match(/:(.*?);/);
        if (mimeMatch) mimeType = mimeMatch[1];
        const bstr = atob(parts[1] || '');
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        blob = new Blob([u8arr], { type: mimeType });
      } else {
        const res = await fetch(assetUrl);
        blob = await res.blob();
        mimeType = blob.type || 'image/svg+xml';
      }

      const file = new File([blob], `${name}.svg`, { type: mimeType });
      const prepared = await prepareSparkAttachment(file);

      if (!profile || isPeerBlocked) return;
      setSending(true);
      await sendMessage({
        conversationId,
        sender: profile,
        text: `[Sticker]`,
        members,
        kind: 'file',
        attachment: prepared,
      });

      setRecentStickerIds((prev) => {
        const next = [name, ...prev.filter((id) => id !== name)].slice(0, 16);
        try {
          localStorage.setItem('pulse_recent_stickers', JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    } catch {
      setError('Failed to send sticker.');
    } finally {
      setSending(false);
    }
  };

  // AI Conversation Assistant
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [aiLanguage, setAiLanguage] = useState('Spanish');
  const [aiTone, setAiTone] = useState('concise and professional');

  const [nowTick, setNowTick] = useState(() => Date.now());
  const typingTimeoutRef = useRef<number | null>(null);
  const isTypingActiveRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const inboxEntry = useMemo(
    () => conversations.find((c) => c.conversationId === conversationId) || null,
    [conversations, conversationId]
  );

  // Refresh typing clock every 2s
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, []);

  // Reset per-chat UI state on conversation change & release any dangling voice stream
  useEffect(() => {
    setMsgLimit(50);
    setReplyTo(null);
    setEditingMsg(null);
    setForwardingMsg(null);
    setShowEmojiPicker(false);
    setReactionTargetId(null);
    setSearchOpen(false);
    setChatSearch('');
    setPendingAttachment(null);
    setRecordedVoice(null);
    setPollOpen(false);
    setAiOpen(false);
    setAiResult(null);
    setAiSuggestions([]);
    setUnreadAnchorId(null);
    setError(null);
    setNotice(null);
    setLoading(true);
    isTypingActiveRef.current = false;

    return () => {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = () => {};
        mediaRecorderRef.current.stop();
      }
      stopMediaStream(voiceStreamRef.current);
      voiceStreamRef.current = null;
      setRecordingVoice(false);
    };
  }, [conversationId]);

  // Real-time listeners: conversation, members, paginated messages
  useEffect(() => {
    if (!profile) return;

    const unsubConv = onSnapshot(
      doc(db, 'conversations', conversationId),
      (snap) => {
        setConversation(snap.exists() ? (snap.data() as Conversation) : null);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `conversations/${conversationId}`);
        } catch (wrapped) {
          setError(parseFirestoreErrorMessage(wrapped));
        }
      }
    );

    const unsubMembers = onSnapshot(
      collection(db, 'conversations', conversationId, 'members'),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as ConversationMember));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `conversations/${conversationId}/members`);
        } catch (wrapped) {
          setError(parseFirestoreErrorMessage(wrapped));
        }
      }
    );

    const msgQuery = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(msgLimit)
    );
    const unsubMessages = onSnapshot(
      msgQuery,
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as Message).reverse();
        setMessages(docs);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, `conversations/${conversationId}/messages`);
        } catch (wrapped) {
          setError(parseFirestoreErrorMessage(wrapped));
        }
      }
    );

    return () => {
      unsubConv();
      unsubMembers();
      unsubMessages();
    };
  }, [conversationId, msgLimit, profile]);

  const peerMember = useMemo(() => {
    if (!profile || conversation?.type !== 'direct') return null;
    return members.find((m) => m.uid !== profile.uid) || null;
  }, [conversation?.type, members, profile]);

  const isPeerBlocked = useMemo(() => {
    if (!peerMember) return false;
    return blockedUsers.some((b) => b.blockedUid === peerMember.uid);
  }, [blockedUsers, peerMember]);

  useEffect(() => {
    if (!peerMember) {
      setPeerProfile(null);
      return;
    }
    const unsubPeer = onSnapshot(
      doc(db, 'users', peerMember.uid),
      (snap) => {
        setPeerProfile(snap.exists() ? (snap.data() as UserProfile) : null);
      },
      () => setPeerProfile(null)
    );
    return unsubPeer;
  }, [peerMember?.uid]);

  // Derive Web Crypto shared AES key when direct chat + keys exist
  useEffect(() => {
    if (conversation?.type !== 'direct' || !peerMember || !myPrivateKey) {
      setSharedAesKey(null);
      setE2eeActive(false);
      return;
    }
    let active = true;
    void fetchPeerPublicKey(peerMember.uid)
      .then((jwk) => (jwk ? deriveSharedAesKey(myPrivateKey, jwk) : null))
      .then((key) => {
        if (!active) return;
        setSharedAesKey(key);
        setE2eeActive(Boolean(key && settings?.e2eeEnabled));
      })
      .catch(() => {
        if (active) {
          setSharedAesKey(null);
          setE2eeActive(false);
        }
      });
    return () => {
      active = false;
    };
  }, [conversation?.type, myPrivateKey, peerMember?.uid, settings?.e2eeEnabled]);

  // Decrypt any E2EE messages in view when shared key is ready
  useEffect(() => {
    if (!sharedAesKey) return;
    const encryptedMsgs = messages.filter(
      (m) => m.kind === 'encrypted' && m.encryption && !decryptedMap[m.id]
    );
    if (encryptedMsgs.length === 0) return;

    void Promise.all(
      encryptedMsgs.map(async (m) => {
        try {
          const text = await decryptMessageText(sharedAesKey, m.encryption!);
          return [m.id, text] as const;
        } catch {
          return [m.id, '[Unable to decrypt with current browser key]'] as const;
        }
      })
    ).then((pairs) => {
      setDecryptedMap((prev) => {
        const next = { ...prev };
        for (const [id, text] of pairs) {
          next[id] = text;
        }
        return next;
      });
    });
  }, [decryptedMap, messages, sharedAesKey]);

  // Capture unread separator anchor before marking conversation read
  useEffect(() => {
    if (!profile || loading || unreadAnchorId !== null) return;
    if (inboxEntry && inboxEntry.unreadCount > 0 && messages.length > 0) {
      const idx = Math.max(0, messages.length - inboxEntry.unreadCount);
      setUnreadAnchorId(messages[idx]?.id || null);
    }
  }, [inboxEntry?.unreadCount, loading, messages.length, profile, unreadAnchorId]);

  const latestMsgId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!profile || !conversationId || loading) return;
    const allowWatermark = settings ? settings.readReceipts : true;
    if (inboxEntry && inboxEntry.unreadCount > 0) {
      void markConversationRead(conversationId, profile.uid, allowWatermark).catch(() => {});
    } else if (latestMsgId && allowWatermark) {
      const latestMsg = messages[messages.length - 1];
      if (latestMsg && latestMsg.senderId !== profile.uid) {
        void markConversationRead(conversationId, profile.uid, true).catch(() => {});
      }
    }
  }, [conversationId, inboxEntry?.unreadCount, latestMsgId, loading, profile, settings]);

  useEffect(() => {
    if (!searchOpen && msgLimit === 50) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, conversationId, searchOpen, msgLimit]);

  const typingMembers = useMemo(() => {
    if (!profile) return [];
    return members.filter((m) => {
      if (m.uid === profile.uid || !m.isTyping) return false;
      const ms = m.typingAt?.toMillis?.();
      if (!ms) return false;
      return nowTick - ms < 6000;
    });
  }, [members, nowTick, profile]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!profile || (settings && !settings.typingIndicators)) return;

    const shouldBeTyping = value.trim().length > 0;
    if (shouldBeTyping && !isTypingActiveRef.current) {
      isTypingActiveRef.current = true;
      void setTypingStatus(conversationId, profile.uid, true).catch(() => {});
    }

    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }

    if (shouldBeTyping) {
      typingTimeoutRef.current = window.setTimeout(() => {
        isTypingActiveRef.current = false;
        void setTypingStatus(conversationId, profile.uid, false).catch(() => {});
      }, 3200);
    } else if (isTypingActiveRef.current) {
      isTypingActiveRef.current = false;
      void setTypingStatus(conversationId, profile.uid, false).catch(() => {});
    }
  };

  const getDisplayText = (m: Message): string => {
    if (m.isDeleted) return 'This message was deleted';
    if (m.kind === 'encrypted') return decryptedMap[m.id] || 'Encrypted message';
    return m.text;
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!profile || sending || isPeerBlocked) return;
    const hasPayload = Boolean(draft.trim() || pendingAttachment || recordedVoice);
    if (!hasPayload) return;

    const textToSend = draft;
    const attachmentToSend = recordedVoice || pendingAttachment || undefined;
    const replyRef = replyTo;

    setDraft('');
    setPendingAttachment(null);
    setRecordedVoice(null);
    setReplyTo(null);
    setShowEmojiPicker(false);

    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    isTypingActiveRef.current = false;

    setSending(true);
    setError(null);
    try {
      let encryption: { iv: string; ciphertext: string; alg: 'AES-GCM-256' } | undefined;
      let kind: 'text' | 'voice' | 'file' | 'encrypted' = 'text';

      if (recordedVoice) {
        kind = 'voice';
      } else if (attachmentToSend) {
        kind = 'file';
      } else if (e2eeActive && sharedAesKey && textToSend.trim()) {
        encryption = await encryptMessageText(sharedAesKey, textToSend.trim());
        kind = 'encrypted';
      }

      await sendMessage({
        conversationId,
        sender: profile,
        text: textToSend,
        members,
        replyTo: replyRef,
        kind,
        attachment: attachmentToSend,
        encryption,
      });
    } catch (err) {
      setDraft(textToSend);
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const prepared = await prepareSparkAttachment(file);
      setPendingAttachment(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach file.');
    }
  };

  const startVoiceRecording = async () => {
    setError(null);
    if (!capabilities.supportsGetUserMedia || !capabilities.supportsMediaRecorder) {
      setError(
        !capabilities.isSecureContext
          ? 'Voice recording requires a secure HTTPS or localhost connection.'
          : 'Audio recording is not supported in this browser. You can still send text messages and files.'
      );
      return;
    }

    if (statuses.microphone !== 'granted') {
      const confirmed = await openPermissionPrompt({
        kind: 'microphone',
        title: 'Microphone access for voice notes',
        description:
          'PULSE needs temporary microphone access to record voice messages (up to 45 seconds). Microphone tracks turn off immediately when you stop or cancel.',
        confirmLabel: 'Allow Microphone',
      });
      if (!confirmed) return;
    }

    const res = await acquireMicrophone();
    if (!res.stream) {
      setError(res.error || 'Microphone permission denied or unavailable.');
      return;
    }

    const stream = res.stream;
    voiceStreamRef.current = stream;

    try {
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24_000 })
        : new MediaRecorder(stream);

      recordChunksRef.current = [];
      recordSecRef.current = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopMediaStream(stream);
        voiceStreamRef.current = null;
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        if (blob.size > BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES) {
          setError('Voice note exceeded the 360 KB Spark-plan inline limit. Please record a shorter clip.');
          return;
        }
        const dataUrl = await readBlobAsDataUrl(blob);
        setRecordedVoice({
          name: `voice-note-${Date.now()}.webm`,
          mimeType: blob.type || 'audio/webm',
          size: blob.size,
          dataUrl,
          durationSec: Math.max(1, recordSecRef.current),
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordingVoice(true);

      recordTimerRef.current = window.setInterval(() => {
        recordSecRef.current += 1;
        setRecordSeconds(recordSecRef.current);
        if (recordSecRef.current >= 45) {
          stopVoiceRecording();
        }
      }, 1000);
    } catch {
      stopMediaStream(stream);
      voiceStreamRef.current = null;
      setError('Unable to initialize audio recorder in this browser.');
    }
  };

  const stopVoiceRecording = () => {
    setRecordingVoice(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopMediaStream(voiceStreamRef.current);
      voiceStreamRef.current = null;
    }
  };

  const cancelVoiceRecording = () => {
    setRecordingVoice(false);
    recordChunksRef.current = [];
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = () => {};
      mediaRecorderRef.current.stop();
    }
    stopMediaStream(voiceStreamRef.current);
    voiceStreamRef.current = null;
    setRecordedVoice(null);
  };

  const handleCopyMessage = async (msg: Message) => {
    const content = getDisplayText(msg);
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId((curr) => (curr === msg.id ? null : curr)), 1800);
    } catch {
      setError('Clipboard access unavailable in this browser.');
    }
  };

  const handleSendPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const cleanQ = pollQuestion.trim();
    const validOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!cleanQ || validOpts.length < 2) {
      setError('Enter a poll question and at least 2 options.');
      return;
    }
    setSending(true);
    try {
      await sendMessage({
        conversationId,
        sender: profile,
        text: `Poll: ${cleanQ}`,
        members,
        kind: 'poll',
        poll: { question: cleanQ, options: validOpts },
      });
      setPollOpen(false);
      setPollQuestion('');
      setPollOptions(['', '']);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMsg || !editDraft.trim()) return;
    try {
      await editMessageText({
        conversationId,
        messageId: editingMsg.id,
        newText: editDraft,
      });
      setEditingMsg(null);
      setEditDraft('');
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    }
  };

  const handleForwardMessage = async (targetConvId: string) => {
    if (!profile || !forwardingMsg) return;
    const targetConv = conversations.find((c) => c.conversationId === targetConvId);
    setError(null);
    try {
      await sendMessage({
        conversationId: targetConvId,
        sender: profile,
        text: getDisplayText(forwardingMsg),
        members: [],
        kind:
          forwardingMsg.kind === 'voice'
            ? 'voice'
            : forwardingMsg.attachment
            ? 'file'
            : 'text',
        forwardedFrom: forwardingMsg.senderName,
        attachment: forwardingMsg.attachment,
      });
      setForwardingMsg(null);
      setNotice(`Forwarded message to ${targetConv?.title || 'conversation'}.`);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    }
  };

  const handleSoftDelete = async (msg: Message) => {
    setError(null);
    const isLatest = messages[messages.length - 1]?.id === msg.id;
    try {
      await softDeleteMessage({
        conversationId,
        messageId: msg.id,
        isLatestMessage: isLatest,
        members,
      });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    }
  };

  const handleReact = async (msg: Message, emoji: string) => {
    if (!profile) return;
    setReactionTargetId(null);
    try {
      await toggleMessageReaction({
        conversationId,
        messageId: msg.id,
        uid: profile.uid,
        emoji,
        currentEmoji: msg.reactions?.[profile.uid],
      });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    }
  };

  const handleRunAi = async (
    action:
      | 'suggest_replies'
      | 'rewrite'
      | 'grammar'
      | 'translate'
      | 'explain'
      | 'summarize'
      | 'action_items'
      | 'draft_poll',
    overrideText?: string
  ) => {
    setAiLoading(true);
    setError(null);
    setAiResult(null);
    setAiSuggestions([]);
    try {
      const recent = messages
        .filter((m) => !m.isDeleted && m.kind !== 'encrypted')
        .slice(-20)
        .map((m) => ({ sender: m.senderName, text: getDisplayText(m) }));

      const res = await callConversationAi({
        action,
        text: overrideText ?? draft,
        targetLanguage: aiLanguage,
        tone: aiTone,
        conversationTitle: title,
        messages: recent,
      });

      if (res.suggestions && res.suggestions.length > 0) {
        setAiSuggestions(res.suggestions);
      } else if (res.poll) {
        setPollQuestion(res.poll.question);
        setPollOptions(res.poll.options.length >= 2 ? res.poll.options : ['', '']);
        setPollOpen(true);
        setAiOpen(false);
      } else if (res.result) {
        if ((action === 'rewrite' || action === 'grammar' || action === 'translate') && !overrideText) {
          setDraft(res.result);
          setNotice(`Applied AI ${action} to your draft.`);
        } else {
          setAiResult(res.result);
          setAiOpen(true);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI assistant unavailable.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleExtractTask = async (msg: Message) => {
    if (!profile) return;
    setError(null);
    try {
      const res = await callPersonalAi({
        prompt: `${msg.senderName}: ${getDisplayText(msg)}`,
        mode: 'extract_task',
      });
      await createPersonalTask({
        userId: profile.uid,
        title: res.task?.title || getDisplayText(msg).slice(0, 100),
        dueLabel: res.task?.dueLabel || '',
        sourceConversationId: conversationId,
      });
      setNotice('Saved message as a task in your AI Assistant.');
    } catch {
      await createPersonalTask({
        userId: profile.uid,
        title: getDisplayText(msg).slice(0, 100),
        sourceConversationId: conversationId,
      });
      setNotice('Saved message to your personal tasks list.');
    }
  };

  const scrollToMessage = (messageId: string) => {
    const el = messageRefs.current[messageId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => setHighlightedMsgId(null), 1600);
  };

  const displayedMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        !m.isDeleted &&
        (getDisplayText(m).toLowerCase().includes(q) || m.senderName.toLowerCase().includes(q))
    );
  }, [chatSearch, decryptedMap, messages]);

  const title =
    conversation?.type === 'direct'
      ? peerProfile?.displayName || inboxEntry?.title || 'Direct Chat'
      : conversation?.name || inboxEntry?.title || 'Group Chat';

  const subtitle = useMemo(() => {
    if (typingMembers.length === 1) return `${typingMembers[0].displayName} is typing...`;
    if (typingMembers.length > 1) return `${typingMembers.length} people are typing...`;
    if (conversation?.type === 'direct') {
      if (!peerProfile) return inboxEntry?.subtitle || '';
      return peerProfile.status === 'online' ? 'Online' : formatLastSeen(peerProfile.lastSeen);
    }
    return `${members.length} members`;
  }, [conversation?.type, inboxEntry?.subtitle, members.length, peerProfile, typingMembers]);

  const compact = Boolean(settings?.compactMode);
  const enterToSend = settings ? settings.enterToSend : true;

  const isMessageReadByPeer = (msg: Message): boolean => {
    if (!profile || !msg.createdAt) return false;
    const msgMs = msg.createdAt.toMillis?.();
    if (!msgMs) return false;
    const others = members.filter((m) => m.uid !== profile.uid);
    return others.some((m) => (m.lastReadAt?.toMillis?.() ?? 0) >= msgMs);
  };

  const resolvedPeerForCall: UserProfile | null = useMemo(() => {
    if (conversation?.type !== 'direct') return null;
    if (peerProfile) return peerProfile;
    if (!peerMember) return null;
    return {
      uid: peerMember.uid,
      username: peerMember.username,
      displayName: peerMember.displayName,
      bio: '',
      avatarPreset: peerMember.avatarPreset,
      status: 'offline',
      lastSeen: peerMember.updatedAt,
      createdAt: peerMember.joinedAt,
      updatedAt: peerMember.updatedAt,
    };
  }, [conversation?.type, peerMember, peerProfile]);

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--p-bg)]">
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Chat Header */}
        <header className="h-16 px-4 sm:px-6 border-b border-[var(--p-border)] bg-[var(--p-panel)]/90 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Back to conversations"
              className="md:hidden p-2 -ml-2 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Avatar
              name={title}
              preset={peerProfile?.avatarPreset || conversation?.avatarPreset || inboxEntry?.avatarPreset}
              photoDataUrl={conversation?.type === 'direct' ? peerProfile?.photoDataUrl : undefined}
              isGroup={conversation?.type === 'group'}
              status={conversation?.type === 'direct' ? peerProfile?.status : undefined}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-semibold tracking-tight text-[var(--p-text)] truncate">
                  {title}
                </h2>
                {e2eeActive && (
                  <span title="End-to-end encryption active (ECDH P-256 + AES-GCM)" className="inline-flex shrink-0">
                    <Lock className="w-3.5 h-3.5 text-[var(--p-success)]" />
                  </span>
                )}
              </div>
              <p
                className={`text-xs truncate ${
                  typingMembers.length > 0
                    ? 'text-[var(--p-signal)] font-medium'
                    : 'text-[var(--p-muted)]'
                }`}
              >
                {subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] shrink-0">
            {conversation?.type === 'direct' && resolvedPeerForCall && onStartCall && !isPeerBlocked && (
              <>
                <button
                  type="button"
                  onClick={() => onStartCall(resolvedPeerForCall, 'voice', conversationId)}
                  aria-label="Start voice call"
                  title="Voice Call"
                  className="p-2 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-signal)] hover:bg-[var(--p-card)] transition-colors"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(resolvedPeerForCall, 'video', conversationId)}
                  aria-label="Start video call"
                  title="Video Call"
                  className="p-2 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-accent-text)] hover:bg-[var(--p-card)] transition-colors"
                >
                  <Video className="w-4 h-4" />
                </button>
              </>
            )}

            {conversation?.type === 'direct' && sharedAesKey && (
              <button
                type="button"
                onClick={() => setE2eeActive((v) => !v)}
                aria-label={e2eeActive ? 'Disable E2EE for new messages' : 'Enable E2EE for new messages'}
                title={
                  e2eeActive
                    ? 'E2EE On (AES-GCM-256) — click to switch to standard TLS'
                    : 'Standard TLS — click to enable Web Crypto E2EE'
                }
                className={`p-2 rounded-lg transition-colors ${
                  e2eeActive
                    ? 'bg-[var(--p-success-soft)] text-[var(--p-success)]'
                    : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-card)]'
                }`}
              >
                {e2eeActive ? <Lock className="w-4 h-4" /> : <LockOpen className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setAiOpen((v) => !v)}
              aria-label="AI Chat Assistant"
              title="AI Chat Assistant"
              className={`p-2 rounded-lg transition-colors ${
                aiOpen
                  ? 'bg-[var(--p-signal-soft)] text-[var(--p-signal)]'
                  : 'text-[var(--p-muted)] hover:text-[var(--p-signal)] hover:bg-[var(--p-card)]'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                setChatSearch('');
              }}
              aria-label="Search in conversation"
              className={`p-2 rounded-lg transition-colors ${
                searchOpen
                  ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)]'
                  : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-card)]'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              aria-label="Conversation info"
              className={`p-2 rounded-lg transition-colors ${
                infoOpen
                  ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)]'
                  : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-card)]'
              }`}
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Pinned Message Banner */}
        {conversation?.pinnedMessageId && (
          <div className="px-4 sm:px-6 py-2 border-b border-[var(--p-border)] bg-[var(--p-accent-soft)] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => scrollToMessage(conversation.pinnedMessageId!)}
              className="flex items-center gap-2 min-w-0 text-left flex-1"
            >
              <Pin className="w-3.5 h-3.5 text-[var(--p-accent-text)] shrink-0" />
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-[var(--p-accent-text)] mr-1.5">
                  Pinned · {conversation.pinnedMessageSender}:
                </span>
                <span className="text-xs text-[var(--p-text-secondary)] truncate">
                  {conversation.pinnedMessageText}
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => void unpinMessageInConversation(conversationId)}
              aria-label="Unpin message"
              className="p-1 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)]"
            >
              <PinOff className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search-in-chat bar */}
        <AnimatePresence initial={false}>
          {searchOpen && (
            <motion.div
              key="chat-search-bar"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="overflow-hidden border-b border-[var(--p-border)] bg-[var(--p-panel)]"
            >
              <div className="px-4 sm:px-6 py-2.5 flex items-center gap-3">
                <Search className="w-4 h-4 text-[var(--p-muted)] shrink-0" />
                <input
                  type="search"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Filter messages in this conversation..."
                  autoFocus
                  className="flex-1 bg-transparent text-xs text-[var(--p-text)] placeholder:text-[var(--p-muted)] focus:outline-none"
                />
                <span className="text-[11px] text-[var(--p-muted)] font-mono-tabular">
                  {displayedMessages.length} shown
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setChatSearch('');
                  }}
                  aria-label="Close message filter"
                  className="text-[var(--p-muted)] hover:text-[var(--p-text)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* AI Chat Assistant Drawer Strip */}
        <AnimatePresence initial={false}>
          {aiOpen && (
            <motion.div
              key="chat-ai-copilot-bar"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden border-b border-[var(--p-border)] bg-[var(--p-panel)]"
            >
              <div className="px-4 sm:px-6 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--p-signal)]">
                    <Bot className="w-4 h-4" />
                    <span>PULSE AI Chat Copilot</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAi('suggest_replies')}
                      className="px-2.5 py-1 rounded-lg p-btn-secondary text-[11px]"
                    >
                      Suggest Replies
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAi('summarize')}
                      className="px-2.5 py-1 rounded-lg p-btn-secondary text-[11px]"
                    >
                      Summarize
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAi('action_items')}
                      className="px-2.5 py-1 rounded-lg p-btn-secondary text-[11px]"
                    >
                      Action Items
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAi('draft_poll')}
                      className="px-2.5 py-1 rounded-lg p-btn-secondary text-[11px]"
                    >
                      Draft Poll
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiOpen(false)}
                      aria-label="Close AI Copilot"
                      className="p-1 text-[var(--p-muted)] hover:text-[var(--p-text)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {draft.trim() && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[var(--p-muted)] mr-1">Draft tools:</span>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAi('grammar')}
                      className="px-2.5 py-1 rounded-lg bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] border border-[var(--p-accent-border)]"
                    >
                      Fix Grammar
                    </button>
                    <select
                      value={aiTone}
                      onChange={(e) => setAiTone(e.target.value)}
                      className="px-2 py-1 rounded-lg p-input text-[11px]"
                    >
                      <option value="concise and professional">Professional</option>
                      <option value="friendly and warm">Friendly</option>
                      <option value="direct and crisp">Direct</option>
                    </select>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAi('rewrite')}
                      className="px-2.5 py-1 rounded-lg bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] border border-[var(--p-accent-border)]"
                    >
                      Rewrite
                    </button>
                    <select
                      value={aiLanguage}
                      onChange={(e) => setAiLanguage(e.target.value)}
                      className="px-2 py-1 rounded-lg p-input text-[11px]"
                    >
                      <option value="Spanish">Spanish</option>
                      <option value="French">French</option>
                      <option value="German">German</option>
                      <option value="Japanese">Japanese</option>
                      <option value="Hindi">Hindi</option>
                      <option value="English">English</option>
                    </select>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAi('translate')}
                      className="px-2.5 py-1 rounded-lg bg-[var(--p-signal-soft)] text-[var(--p-signal)] border border-[var(--p-signal-border)]"
                    >
                      Translate
                    </button>
                  </div>
                )}

                {aiLoading && (
                  <div className="flex items-center gap-2 text-xs text-[var(--p-muted)]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--p-signal)]" />
                    Thinking with Gemini...
                  </div>
                )}

                {aiSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {aiSuggestions.map((s, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleDraftChange(s)}
                        className="px-3 py-1.5 rounded-xl p-btn-secondary text-xs text-left"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                {aiResult && (
                  <div className="rounded-xl p-card p-3 text-xs text-[var(--p-text-secondary)] whitespace-pre-wrap leading-relaxed">
                    {aiResult}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {error && (
          <div className="mx-4 mt-3 rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 px-4 py-2.5 text-xs text-[var(--p-danger)] flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="opacity-75 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {notice && (
          <div className="mx-4 mt-3 rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] px-4 py-2.5 text-xs text-[var(--p-signal)] flex items-center justify-between gap-2">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="opacity-75 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-5 p-chat-canvas">
          {!loading && messages.length >= msgLimit && (
            <div className="flex justify-center pb-3">
              <button
                type="button"
                onClick={() => setMsgLimit((n) => n + 50)}
                className="px-3.5 py-1.5 rounded-xl p-btn-secondary text-xs"
              >
                Load older messages
              </button>
            </div>
          )}

          {loading ? (
            <div className="h-full flex items-center justify-center text-[var(--p-muted)] gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--p-accent)]" />
              Loading messages...
            </div>
          ) : displayedMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
              <div className="p-card rounded-2xl px-6 py-5 max-w-sm space-y-1.5">
                <p className="font-display text-base font-semibold text-[var(--p-text)]">
                  {chatSearch ? 'No matching messages' : `Start talking with ${title}`}
                </p>
                <p className="text-xs text-[var(--p-muted)] leading-relaxed">
                  {chatSearch
                    ? 'Try another search phrase.'
                    : 'Messages sync in real time with voice notes, camera clips, stickers, polls, optional E2EE, and AI tools.'}
                </p>
              </div>
            </div>
          ) : (
            displayedMessages.map((msg, idx) => {
              const prev = displayedMessages[idx - 1];
              const showDivider = !prev || !isSameDay(prev.createdAt, msg.createdAt);
              const showUnreadDivider = unreadAnchorId === msg.id;
              const isMine = msg.senderId === profile?.uid;
              const isGroup = conversation?.type === 'group';
              const readByPeer = isMine && isMessageReadByPeer(msg);
              const displayText = getDisplayText(msg);

              const prevMs = prev?.createdAt?.toMillis?.() ?? 0;
              const currMs = msg.createdAt?.toMillis?.() ?? 0;
              const isGroupedWithPrev =
                !showDivider &&
                !showUnreadDivider &&
                Boolean(prev) &&
                prev.senderId === msg.senderId &&
                !prev.isDeleted &&
                currMs > 0 &&
                prevMs > 0 &&
                currMs - prevMs < 3 * 60 * 1000;

              const isStickerMsg =
                msg.text === '[Sticker]' &&
                Boolean(msg.attachment?.mimeType.startsWith('image/')) &&
                !msg.isDeleted;

              const reactionEntries = Object.entries(msg.reactions || {});
              const reactionCounts = reactionEntries.reduce<Record<string, number>>((acc, [, emo]) => {
                acc[emo] = (acc[emo] || 0) + 1;
                return acc;
              }, {});
              const myReaction = profile ? msg.reactions?.[profile.uid] : undefined;

              const totalVotes = msg.poll ? Object.keys(msg.poll.votes || {}).length : 0;
              const myVote = msg.poll && profile ? msg.poll.votes?.[profile.uid] : undefined;

              const bubbleShapeClass = isMine
                ? isGroupedWithPrev
                  ? 'rounded-2xl rounded-tr-md rounded-br-md'
                  : 'rounded-2xl rounded-br-md'
                : isGroupedWithPrev
                ? 'rounded-2xl rounded-tl-md rounded-bl-md'
                : 'rounded-2xl rounded-bl-md';

              return (
                <React.Fragment key={msg.id}>
                  {showDivider && (
                    <div className="flex items-center justify-center py-3">
                      <span className="text-[11px] font-medium text-[var(--p-muted)] px-3 py-1 rounded-lg p-card">
                        {formatDayDivider(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  {showUnreadDivider && (
                    <div className="flex items-center gap-3 py-2">
                      <div className="flex-1 h-px bg-[var(--p-signal)]/40" />
                      <span className="text-[11px] font-semibold text-[var(--p-signal)]">
                        Unread messages
                      </span>
                      <div className="flex-1 h-px bg-[var(--p-signal)]/40" />
                    </div>
                  )}

                  <div
                    ref={(el) => {
                      messageRefs.current[msg.id] = el;
                    }}
                    className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'} ${
                      isGroupedWithPrev ? 'mt-0.5' : compact ? 'mt-2' : 'mt-3'
                    }`}
                  >
                    <div
                      className={`flex items-end gap-2 max-w-[88%] sm:max-w-[74%] ${
                        isMine ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      {isStickerMsg && msg.attachment ? (
                        <div
                          className={`relative p-1 transition-all ${
                            highlightedMsgId === msg.id ? 'ring-2 ring-[var(--p-signal)] rounded-2xl' : ''
                          }`}
                        >
                          {isGroup && !isMine && !isGroupedWithPrev && (
                            <p className="text-[11px] font-semibold text-[var(--p-signal)] mb-1 px-1">
                              {msg.senderName}
                            </p>
                          )}
                          <img
                            src={msg.attachment.dataUrl}
                            alt="Sticker"
                            className="w-32 h-32 sm:w-36 sm:h-36 object-contain drop-shadow-md select-none"
                          />
                          <div
                            className={`flex items-center justify-end gap-1.5 mt-1 px-2 py-0.5 rounded-lg p-card w-fit text-[10px] font-mono-tabular text-[var(--p-muted)] ${
                              isMine ? 'ml-auto' : ''
                            }`}
                          >
                            <span>{formatMessageTime(msg.createdAt)}</span>
                            {isMine && (
                              <span>
                                {!msg.createdAt ? (
                                  <Check className="w-3 h-3 opacity-70" />
                                ) : readByPeer ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                                ) : (
                                  <CheckCheck className="w-3.5 h-3.5 opacity-75" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`relative px-4 ${compact ? 'py-2' : 'py-2.5'} transition-colors ${bubbleShapeClass} ${
                            highlightedMsgId === msg.id ? 'ring-2 ring-[var(--p-signal)]' : ''
                          } ${isMine ? 'p-bubble-out' : 'p-bubble-in'}`}
                        >
                          {isGroup && !isMine && !isGroupedWithPrev && (
                            <p className="text-[11px] font-semibold text-[var(--p-signal)] mb-1">
                              {msg.senderName}
                            </p>
                          )}

                          {msg.forwardedFrom && !msg.isDeleted && (
                            <p className="text-[10px] opacity-75 italic mb-1 flex items-center gap-1">
                              <Forward className="w-3 h-3" />
                              Forwarded from {msg.forwardedFrom}
                            </p>
                          )}

                          {msg.replyToId && (
                            <button
                              type="button"
                              onClick={() => scrollToMessage(msg.replyToId)}
                              className={`w-full text-left mb-2 rounded-xl px-3 py-2 text-xs transition-colors ${
                                isMine
                                  ? 'bg-black/20 hover:bg-black/30 text-white/95'
                                  : 'bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] text-[var(--p-text-secondary)] border border-[var(--p-border)]'
                              }`}
                            >
                              <p className="font-semibold text-[11px] opacity-90">
                                {msg.replyToSenderName}
                              </p>
                              <p className="truncate opacity-75">{msg.replyToText}</p>
                            </button>
                          )}

                          {msg.isDeleted ? (
                            <p className="text-xs italic opacity-70">This message was deleted</p>
                          ) : editingMsg?.id === msg.id ? (
                            <form onSubmit={handleSaveEdit} className="space-y-2 min-w-[220px]">
                              <input
                                type="text"
                                value={editDraft}
                                onChange={(e) => setEditDraft(e.target.value)}
                                autoFocus
                                className="w-full px-2.5 py-1.5 rounded-lg bg-black/25 border border-white/25 text-xs text-white focus:outline-none"
                              />
                              <div className="flex justify-end gap-1.5 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => setEditingMsg(null)}
                                  className="px-2 py-1 rounded bg-black/20 text-white"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  className="px-2.5 py-1 rounded bg-white text-slate-950 font-semibold"
                                >
                                  Save
                                </button>
                              </div>
                            </form>
                          ) : (
                            <div className="space-y-2">
                              {/* Voice Note */}
                              {msg.kind === 'voice' && msg.attachment && (
                                <VoiceNotePlayer attachment={msg.attachment} isMine={isMine} />
                              )}

                              {/* File / Image / Video Attachment */}
                              {msg.kind !== 'voice' && msg.attachment && (
                                <div className="space-y-1.5">
                                  {msg.attachment.mimeType.startsWith('image/') ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLightboxImage({
                                          url: msg.attachment!.dataUrl,
                                          name: msg.attachment!.name,
                                          size: msg.attachment!.size,
                                          senderName: msg.senderName,
                                          timestampLabel: formatMessageTime(msg.createdAt),
                                        })
                                      }
                                      className="group/img relative block overflow-hidden rounded-xl border border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-signal)]"
                                      aria-label={`Open full screen preview of ${msg.attachment.name}`}
                                    >
                                      <img
                                        src={msg.attachment.dataUrl}
                                        alt={msg.attachment.name}
                                        className="max-h-64 w-auto object-cover transition-transform duration-200 group-hover/img:scale-[1.02]"
                                      />
                                      <span className="pointer-events-none opacity-0 group-hover/img:opacity-100 transition-opacity absolute bottom-2 right-2 h-7 w-7 rounded-lg bg-black/70 text-white border border-white/20 flex items-center justify-center">
                                        <Maximize2 className="w-3.5 h-3.5" />
                                      </span>
                                    </button>
                                  ) : isVideoAttachment(msg.attachment) ? (
                                    <VideoPlayer attachment={msg.attachment} isMine={isMine} />
                                  ) : (
                                    <a
                                      href={msg.attachment.dataUrl}
                                      download={msg.attachment.name}
                                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs ${
                                        isMine
                                          ? 'bg-black/20 hover:bg-black/30 text-white'
                                          : 'bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] border border-[var(--p-border)] text-[var(--p-text)]'
                                      }`}
                                    >
                                      <FileText className={`w-4 h-4 shrink-0 ${isMine ? 'text-cyan-200' : 'text-[var(--p-signal)]'}`} />
                                      <div className="min-w-0 flex-1">
                                        <p className="font-medium truncate">{msg.attachment.name}</p>
                                        <p className="text-[10px] opacity-75">
                                          {formatBytes(msg.attachment.size)}
                                        </p>
                                      </div>
                                      <Download className="w-3.5 h-3.5 shrink-0" />
                                    </a>
                                  )}
                                </div>
                              )}

                              {/* Interactive Poll */}
                              {msg.poll && (
                                <div className="space-y-2 min-w-[220px]">
                                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                                    <BarChart3 className={`w-3.5 h-3.5 ${isMine ? 'text-cyan-200' : 'text-[var(--p-signal)]'}`} />
                                    <span>{msg.poll.question}</span>
                                  </div>
                                  <div className="space-y-1.5">
                                    {msg.poll.options.map((opt, oIdx) => {
                                      const count = Object.values(msg.poll?.votes || {}).filter(
                                        (v) => v === oIdx
                                      ).length;
                                      const pct =
                                        totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                                      const picked = myVote === oIdx;
                                      return (
                                        <button
                                          key={oIdx}
                                          type="button"
                                          onClick={() =>
                                            profile &&
                                            void voteInPoll({
                                              conversationId,
                                              messageId: msg.id,
                                              uid: profile.uid,
                                              optionIndex: oIdx,
                                            })
                                          }
                                          className={`w-full relative overflow-hidden rounded-lg border px-3 py-1.5 text-left text-xs transition-colors ${
                                            picked
                                              ? isMine
                                                ? 'border-cyan-300 bg-white/20'
                                                : 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)]'
                                              : isMine
                                              ? 'border-white/20 bg-black/20 hover:bg-black/30'
                                              : 'border-[var(--p-border)] bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)]'
                                          }`}
                                        >
                                          <div
                                            className={`absolute inset-y-0 left-0 transition-all ${
                                              isMine ? 'bg-white/15' : 'bg-[var(--p-accent-soft)]'
                                            }`}
                                            style={{ width: `${pct}%` }}
                                          />
                                          <div className="relative flex items-center justify-between gap-2">
                                            <span className="truncate">{opt}</span>
                                            <span className="font-mono-tabular text-[10px] opacity-80">
                                              {count} ({pct}%)
                                            </span>
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                  <p className="text-[10px] opacity-75">{totalVotes} total votes</p>
                                </div>
                              )}

                              {/* Text body */}
                              {(!msg.poll && !(msg.kind === 'voice' && !msg.text) && displayText) && (
                                <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">
                                  {displayText}
                                </p>
                              )}
                            </div>
                          )}

                          <div
                            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono-tabular ${
                              isMine ? 'text-white/75' : 'text-[var(--p-muted)]'
                            }`}
                          >
                            {msg.kind === 'encrypted' && (
                              <span title="End-to-end encrypted" className="inline-flex">
                                <Lock className={`w-2.5 h-2.5 ${isMine ? 'text-emerald-200' : 'text-[var(--p-success)]'}`} />
                              </span>
                            )}
                            {msg.isEdited && <span>(edited)</span>}
                            <span>{formatMessageTime(msg.createdAt)}</span>
                            {isMine && (
                              <span
                                title={
                                  !msg.createdAt
                                    ? 'Sending'
                                    : readByPeer
                                    ? 'Read'
                                    : 'Delivered'
                                }
                              >
                                {!msg.createdAt ? (
                                  <Check className="w-3 h-3 opacity-70" />
                                ) : readByPeer ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-cyan-200" />
                                ) : (
                                  <CheckCheck className="w-3.5 h-3.5 opacity-75" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Floating Message Action Bar */}
                      {!msg.isDeleted && (
                        <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity glass-surface rounded-xl px-1 py-0.5 flex items-center gap-0.5 mb-1 relative">
                          <button
                            type="button"
                            onClick={() =>
                              setReactionTargetId((prevId) => (prevId === msg.id ? null : msg.id))
                            }
                            aria-label="React to message"
                            className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]"
                          >
                            <Smile className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyTo(msg)}
                            aria-label="Reply to message"
                            title="Reply"
                            className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                          {displayText && !isStickerMsg && (
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg)}
                              aria-label="Copy message"
                              title={copiedMsgId === msg.id ? 'Copied' : 'Copy text'}
                              className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-signal)] hover:bg-[var(--p-surface-hover)]"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-[var(--p-success)]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setForwardingMsg(msg)}
                            aria-label="Forward message"
                            title="Forward"
                            className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]"
                          >
                            <Forward className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void pinMessageInConversation({
                                conversationId,
                                messageId: msg.id,
                                text: displayText,
                                senderName: msg.senderName,
                              })
                            }
                            aria-label="Pin message"
                            title="Pin message"
                            className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-accent-text)] hover:bg-[var(--p-surface-hover)]"
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          {msg.kind !== 'encrypted' && displayText && !isStickerMsg && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleRunAi('explain', displayText)}
                                aria-label="Explain with AI"
                                title="Explain with AI"
                                className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-signal)] hover:bg-[var(--p-surface-hover)]"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleExtractTask(msg)}
                                aria-label="Save as task"
                                title="Save as task"
                                className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-success)] hover:bg-[var(--p-surface-hover)]"
                              >
                                <ListTodo className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {isMine && (!msg.kind || msg.kind === 'text') && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsg(msg);
                                setEditDraft(msg.text);
                              }}
                              aria-label="Edit message"
                              title="Edit"
                              className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => void handleSoftDelete(msg)}
                              aria-label="Delete message"
                              className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {reactionTargetId === msg.id && (
                            <div
                              className={`absolute bottom-9 z-20 glass-panel rounded-xl p-1.5 flex items-center gap-1 ${
                                isMine ? 'right-0' : 'left-0'
                              }`}
                            >
                              {QUICK_REACTIONS.map((emo) => (
                                <button
                                  key={emo}
                                  type="button"
                                  onClick={() => void handleReact(msg, emo)}
                                  className={`h-7 w-7 rounded-lg text-sm flex items-center justify-center hover:bg-[var(--p-surface-hover)] ${
                                    myReaction === emo ? 'bg-[var(--p-accent-soft)]' : ''
                                  }`}
                                >
                                  {emo}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {Object.keys(reactionCounts).length > 0 && !msg.isDeleted && (
                      <div className="flex flex-wrap gap-1 mt-1 px-1">
                        {Object.entries(reactionCounts).map(([emo, count]) => (
                          <button
                            key={emo}
                            type="button"
                            onClick={() => void handleReact(msg, emo)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs border transition-colors ${
                              myReaction === emo
                                ? 'bg-[var(--p-accent-soft)] border-[var(--p-accent-border)] text-[var(--p-accent-text)]'
                                : 'p-card text-[var(--p-text-secondary)] hover:bg-[var(--p-surface-hover)]'
                            }`}
                          >
                            <span>{emo}</span>
                            <span className="font-mono-tabular text-[11px]">{count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Message Composer Dock */}
        <div className="px-3 sm:px-6 py-3 border-t border-[var(--p-border)] bg-[var(--p-panel)]/95 backdrop-blur-xl shrink-0 relative">
          <AnimatePresence>
            {showEmojiPicker && (
              <motion.div
                key="emoji-picker-popover"
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="absolute bottom-22 left-4 z-30"
              >
                <EmojiPicker
                  onSelect={(emo) => handleDraftChange(draft + emo)}
                  onClose={() => setShowEmojiPicker(false)}
                />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {stickerPickerOpen && (
              <motion.div
                key="sticker-picker-popover"
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="absolute bottom-22 left-4 z-30"
              >
                <StickerPicker
                  open={stickerPickerOpen}
                  onClose={() => setStickerPickerOpen(false)}
                  onSelectSticker={(item) => void handleSelectSticker(item)}
                  installedPackIds={installedPackIds}
                  favoritePackIds={favoritePackIds}
                  customStickers={customStickers}
                  recentStickerIds={recentStickerIds}
                  onOpenStickerStore={() => {
                    setStickerPickerOpen(false);
                    setStickerStoreOpen(true);
                  }}
                  onOpenCustomCreator={() => {
                    setStickerPickerOpen(false);
                    setCustomStickerModalOpen(true);
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {attachMenuOpen && (
              <motion.div
                key="attach-menu-popover"
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="glass-panel absolute bottom-22 left-3 sm:left-6 z-30 w-56 rounded-2xl p-1.5 space-y-1"
              >
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-[var(--p-surface-hover)] flex items-center gap-2.5 text-xs font-medium text-[var(--p-text)] transition-colors"
                >
                  <Paperclip className="w-4 h-4 text-[var(--p-signal)]" />
                  Gallery &amp; Document
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    setCameraOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-[var(--p-surface-hover)] flex items-center gap-2.5 text-xs font-medium text-[var(--p-text)] transition-colors"
                >
                  <Camera className="w-4 h-4 text-[var(--p-accent-text)]" />
                  In-App Camera
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    setPollOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-[var(--p-surface-hover)] flex items-center gap-2.5 text-xs font-medium text-[var(--p-text)] transition-colors"
                >
                  <BarChart3 className="w-4 h-4 text-[var(--p-warning)]" />
                  Create Interactive Poll
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {isPeerBlocked ? (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/25 px-4 py-3 text-xs text-[var(--p-danger)] text-center">
              You have blocked @{peerProfile?.username || 'this user'}. Unblock them in Conversation Info or Settings to send messages.
            </div>
          ) : (
            <div className="p-card-elevated rounded-2xl p-2 space-y-2">
              {replyTo && (
                <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] px-3.5 py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[var(--p-signal)]">
                      Replying to {replyTo.senderName}
                    </p>
                    <p className="text-xs text-[var(--p-muted)] truncate">{getDisplayText(replyTo)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    aria-label="Cancel reply"
                    className="p-1 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {pendingAttachment && (
                <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] px-3.5 py-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isVideoAttachment(pendingAttachment) ? (
                      <Video className="w-4 h-4 text-[var(--p-accent-text)] shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-[var(--p-signal)] shrink-0" />
                    )}
                    <span className="text-xs text-[var(--p-text)] truncate">{pendingAttachment.name}</span>
                    {isVideoAttachment(pendingAttachment) && pendingAttachment.durationSec ? (
                      <span className="text-[11px] font-mono-tabular text-[var(--p-signal)] shrink-0">
                        {formatVideoDuration(pendingAttachment.durationSec)}
                      </span>
                    ) : null}
                    <span className="text-[11px] text-[var(--p-muted)] shrink-0">
                      {formatBytes(pendingAttachment.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    aria-label="Remove attachment"
                    className="p-1 text-[var(--p-muted)] hover:text-[var(--p-text)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {recordedVoice && (
                <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-signal-border)] px-3.5 py-2 flex items-center justify-between gap-3">
                  <VoiceNotePlayer attachment={recordedVoice} isMine={false} />
                  <button
                    type="button"
                    onClick={() => setRecordedVoice(null)}
                    aria-label="Discard voice note"
                    className="p-1.5 rounded-lg text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                onChange={handlePickFile}
                className="hidden"
                accept="image/*,application/pdf,text/*,audio/*,video/*"
              />

              {recordingVoice ? (
                <div className="flex items-center justify-between gap-3 h-11 px-3.5 rounded-xl bg-[var(--p-danger-soft)] border border-rose-400/35">
                  <div className="flex items-center gap-2.5 text-xs text-[var(--p-danger)] font-medium min-w-0">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                    <div className="flex items-end gap-0.5 h-3.5 shrink-0" aria-hidden="true">
                      {[45, 90, 65, 100, 55, 80].map((h, i) => (
                        <span
                          key={i}
                          className="w-[3px] rounded-full bg-rose-500 animate-pulse-eq"
                          style={{ height: `${h}%`, animationDelay: `${i * 80}ms` }}
                        />
                      ))}
                    </div>
                    <span className="font-mono-tabular truncate">
                      {Math.floor(recordSeconds / 60)}:
                      {String(recordSeconds % 60).padStart(2, '0')} / 0:45
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={cancelVoiceRecording}
                      className="px-2.5 py-1 rounded-lg p-btn-secondary text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={stopVoiceRecording}
                      className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Square className="w-3 h-3" />
                      Stop
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSend} className="flex items-end gap-1.5 sm:gap-2">
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen((v) => !v);
                        setShowEmojiPicker(false);
                        setStickerPickerOpen(false);
                      }}
                      aria-label="Open attachments and poll menu"
                      title="Attach media, camera, or poll"
                      className={`h-10 w-9 sm:w-10 rounded-xl flex items-center justify-center transition-colors ${
                        attachMenuOpen
                          ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)]'
                          : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
                      }`}
                    >
                      <Plus className={`w-[18px] h-[18px] transition-transform ${attachMenuOpen ? 'rotate-45' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowEmojiPicker((v) => !v);
                        setAttachMenuOpen(false);
                        setStickerPickerOpen(false);
                      }}
                      aria-label="Insert emoji"
                      title="Emoji"
                      className={`h-10 w-9 sm:w-10 rounded-xl flex items-center justify-center transition-colors ${
                        showEmojiPicker
                          ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)]'
                          : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
                      }`}
                    >
                      <Smile className="w-[18px] h-[18px]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        setCameraOpen(true);
                      }}
                      aria-label="In-app camera"
                      title="Take Photo or Video"
                      className="flex h-10 w-9 sm:w-10 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-signal)] hover:bg-[var(--p-surface-hover)] items-center justify-center transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setStickerPickerOpen((v) => !v);
                        setShowEmojiPicker(false);
                        setAttachMenuOpen(false);
                      }}
                      aria-label="Sticker picker"
                      title="Send Sticker"
                      className={`h-10 w-9 sm:w-10 rounded-xl flex items-center justify-center transition-colors ${
                        stickerPickerOpen
                          ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)]'
                          : 'text-[var(--p-muted)] hover:text-[var(--p-warning)] hover:bg-[var(--p-surface-hover)]'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </button>
                  </div>

                  <textarea
                    rows={1}
                    value={draft}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && enterToSend) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={
                      e2eeActive ? 'Write an E2EE encrypted message...' : 'Message...'
                    }
                    maxLength={BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX}
                    className="flex-1 min-h-[40px] max-h-32 px-2.5 py-2 bg-transparent text-sm text-[var(--p-text)] placeholder:text-[var(--p-muted)] focus:outline-none resize-none"
                  />

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={startVoiceRecording}
                      aria-label="Record voice note"
                      title="Record voice note"
                      className="h-10 w-9 sm:w-10 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-signal)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center transition-colors"
                    >
                      <Mic className="w-4 h-4" />
                    </button>

                    <button
                      type="submit"
                      disabled={(!draft.trim() && !pendingAttachment && !recordedVoice) || sending}
                      aria-label="Send message"
                      className="h-10 px-3.5 sm:px-4 rounded-xl p-btn-primary disabled:opacity-45 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {sending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span className="hidden sm:inline">Send</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Create Poll Modal */}
      {pollOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--p-backdrop)] backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSendPoll}
            className="w-full max-w-md rounded-2xl glass-panel p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">Create Poll</h3>
              <button
                type="button"
                onClick={() => setPollOpen(false)}
                aria-label="Close poll modal"
                className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Ask a question..."
              maxLength={140}
              required
              className="w-full px-3.5 py-2.5 rounded-xl p-input text-sm"
            />
            <div className="space-y-2">
              {pollOptions.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  value={opt}
                  onChange={(e) =>
                    setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Option ${idx + 1}`}
                  maxLength={60}
                  className="w-full px-3.5 py-2 rounded-xl p-input text-xs"
                />
              ))}
              {pollOptions.length < 6 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="text-xs text-[var(--p-signal)] inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add option
                </button>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPollOpen(false)}
                className="px-4 py-2 rounded-xl p-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="px-4 py-2 rounded-xl p-btn-primary text-xs font-semibold"
              >
                Post Poll
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div className="fixed inset-0 z-50 bg-[var(--p-backdrop)] backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl glass-panel p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--p-text)]">Forward Message</h3>
              <button
                type="button"
                onClick={() => setForwardingMsg(null)}
                aria-label="Close forward modal"
                className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--p-muted)] p-card rounded-xl p-3 line-clamp-3">
              {getDisplayText(forwardingMsg)}
            </p>
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {conversations
                .filter((c) => c.conversationId !== conversationId)
                .map((c) => (
                  <button
                    key={c.conversationId}
                    type="button"
                    onClick={() => void handleForwardMessage(c.conversationId)}
                    className="w-full p-2.5 rounded-xl p-card hover:bg-[var(--p-surface-hover)] flex items-center gap-3 text-left transition-colors"
                  >
                    <Avatar
                      name={c.title}
                      preset={c.avatarPreset}
                      isGroup={c.type === 'group'}
                      size="xs"
                    />
                    <span className="text-xs font-medium text-[var(--p-text)] truncate flex-1">
                      {c.title}
                    </span>
                    <Forward className="w-3.5 h-3.5 text-[var(--p-accent-text)]" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {conversation && (
        <ChatInfoDrawer
          open={infoOpen}
          onClose={() => setInfoOpen(false)}
          conversation={conversation}
          inboxEntry={inboxEntry}
          members={members}
          peerProfile={peerProfile}
          onLeftGroup={() => {
            setInfoOpen(false);
            onConversationClosed();
          }}
        />
      )}

      <InAppCameraModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onSendMedia={handleCameraSendMedia}
      />

      <StickerStoreModal
        open={stickerStoreOpen}
        onClose={() => setStickerStoreOpen(false)}
        installedPackIds={installedPackIds}
        favoritePackIds={favoritePackIds}
        onToggleInstallPack={(packId: string) => {
          const updated = installedPackIds.includes(packId)
            ? installedPackIds.filter(id => id !== packId)
            : [...installedPackIds, packId];
          setInstalledPackIds(updated);
          localStorage.setItem('pulse_installed_packs', JSON.stringify(updated));
        }}
        onToggleFavoritePack={(packId: string) => {
          const updated = favoritePackIds.includes(packId)
            ? favoritePackIds.filter(id => id !== packId)
            : [...favoritePackIds, packId];
          setFavoritePackIds(updated);
          localStorage.setItem('pulse_favorite_packs', JSON.stringify(updated));
        }}
      />

      <CustomStickerModal
        open={customStickerModalOpen}
        onClose={() => setCustomStickerModalOpen(false)}
        onSaveCustomSticker={(sticker) => {
          const updated = [sticker, ...customStickers];
          setCustomStickers(updated);
          localStorage.setItem('pulse_custom_stickers', JSON.stringify(updated));
        }}
      />

      <ImageLightboxModal
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
