import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Loader2,
  Mic,
  MicOff,
  Phone,
  RefreshCw,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { stopMediaStream, usePermissions } from '../context/PermissionContext';
import { getBrowserSettingsInstructions, PERMISSION_STATUS_LABELS } from '../lib/permissions';
import { Avatar } from './Avatar';
import { OutgoingCallRequest } from './CallOverlay';

interface VideoCallPreviewModalProps {
  request: OutgoingCallRequest | null;
  onCancel: () => void;
  onConfirmStart: (request: OutgoingCallRequest) => void;
}

export function VideoCallPreviewModal({
  request,
  onCancel,
  onConfirmStart,
}: VideoCallPreviewModalProps) {
  const { capabilities, statuses, preferredVideoId, acquireCamera } = usePermissions();
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(preferredVideoId || '');
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewHint, setPreviewHint] = useState<string | null>(null);
  const [streamReady, setStreamReady] = useState(false);

  const previewStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const stopPreview = useCallback(() => {
    stopMediaStream(previewStreamRef.current);
    previewStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamReady(false);
  }, []);

  const startPreview = useCallback(
    async (opts?: { deviceId?: string; facing?: 'user' | 'environment' }) => {
      stopPreview();
      setPreviewError(null);
      setPreviewHint(null);
      setLoadingPreview(true);
      const nextFacing = opts?.facing || facingMode;
      const nextDevId = opts?.deviceId !== undefined ? opts.deviceId : selectedDeviceId;

      const res = await acquireCamera({
        deviceId: nextDevId || undefined,
        facingMode: nextDevId ? undefined : nextFacing,
        includeAudio: true,
      });

      setLoadingPreview(false);
      if (!res.stream) {
        setPreviewError(res.error || 'Camera preview unavailable.');
        setPreviewHint(res.hint || null);
        return;
      }

      previewStreamRef.current = res.stream;
      setStreamReady(true);
      if (videoRef.current) {
        videoRef.current.srcObject = res.stream;
        void videoRef.current.play().catch(() => {});
      }
    },
    [acquireCamera, facingMode, selectedDeviceId, stopPreview]
  );

  useEffect(() => {
    if (!request) {
      stopPreview();
      return;
    }
    setCamEnabled(true);
    setMicEnabled(true);
    setSelectedDeviceId(preferredVideoId || '');
    void startPreview({ deviceId: preferredVideoId || undefined, facing: 'user' });
    return () => {
      stopPreview();
    };
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (streamReady && videoRef.current && previewStreamRef.current) {
      videoRef.current.srcObject = previewStreamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [streamReady, camEnabled]);

  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopPreview();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, request, stopPreview]);

  if (!request) return null;

  const toggleCam = () => {
    const next = !camEnabled;
    previewStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
  };

  const toggleMic = () => {
    const next = !micEnabled;
    previewStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
  };

  const handleSwitchCamera = async () => {
    if (capabilities.videoInputs.length > 1) {
      const idx = capabilities.videoInputs.findIndex((d) => d.deviceId === selectedDeviceId);
      const nextDev = capabilities.videoInputs[(idx + 1) % capabilities.videoInputs.length];
      setSelectedDeviceId(nextDev.deviceId);
      await startPreview({ deviceId: nextDev.deviceId });
      return;
    }
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    setSelectedDeviceId('');
    await startPreview({ deviceId: '', facing: nextFacing });
  };

  const handleStartVideoCall = () => {
    // Transfer live stream directly to CallOverlay without releasing Android camera HAL
    const streamToTransfer = previewStreamRef.current;
    previewStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamReady(false);

    if (streamToTransfer && !camEnabled) {
      streamToTransfer.getVideoTracks().forEach((track) => {
        track.stop();
        streamToTransfer.removeTrack(track);
      });
    }

    onConfirmStart({
      ...request,
      callType: camEnabled ? 'video' : 'voice',
      preacquiredStream: streamToTransfer || undefined,
    });
  };

  const handleFallbackVoiceCall = () => {
    stopPreview();
    onConfirmStart({
      ...request,
      callType: 'voice',
    });
  };

  const handleClose = () => {
    stopPreview();
    onCancel();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--p-backdrop)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-preview-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="glass-panel w-full max-w-lg rounded-3xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-[var(--p-border)] bg-[var(--p-panel)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar
              name={request.peer.displayName}
              preset={request.peer.avatarPreset}
              photoDataUrl={request.peer.photoDataUrl}
              size="sm"
            />
            <div className="min-w-0">
              <h2 id="video-preview-title" className="font-display text-base font-semibold text-[var(--p-text)] truncate">
                Video call with {request.peer.displayName}
              </h2>
              <p className="text-xs text-[var(--p-muted)] truncate">
                @{request.peer.username} · Camera {PERMISSION_STATUS_LABELS[statuses.camera]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cancel video call"
            className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Dark Cinema Camera Viewport (kept intentionally black/white HUD for media contrast) */}
          <div className="relative rounded-2xl overflow-hidden border border-[var(--p-border-strong)] bg-black aspect-video flex items-center justify-center">
            {streamReady && camEnabled ? (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-6 space-y-2.5 text-white">
                <div className="h-12 w-12 rounded-xl bg-white/[0.08] border border-white/15 flex items-center justify-center">
                  {loadingPreview ? (
                    <Loader2 className="w-5 h-5 animate-spin text-cyan-300" />
                  ) : (
                    <VideoOff className="w-5 h-5 text-zinc-400" />
                  )}
                </div>
                <p className="text-xs text-zinc-200 font-medium">
                  {loadingPreview
                    ? 'Preparing camera preview...'
                    : !camEnabled
                    ? 'Camera muted for call start'
                    : 'Camera preview unavailable'}
                </p>
              </div>
            )}

            {streamReady && (
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMic}
                    aria-label={micEnabled ? 'Mute mic' : 'Unmute mic'}
                    className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center border backdrop-blur-md transition-colors ${
                      micEnabled
                        ? 'bg-black/65 border-white/20 text-white hover:bg-black/85'
                        : 'bg-rose-600/90 border-rose-400/50 text-white'
                    }`}
                  >
                    {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleCam}
                    aria-label={camEnabled ? 'Turn off camera' : 'Turn on camera'}
                    className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center border backdrop-blur-md transition-colors ${
                      camEnabled
                        ? 'bg-black/65 border-white/20 text-white hover:bg-black/85'
                        : 'bg-rose-600/90 border-rose-400/50 text-white'
                    }`}
                  >
                    {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSwitchCamera()}
                  className="min-h-[40px] px-3 rounded-xl bg-black/65 hover:bg-black/85 border border-white/20 text-xs font-medium text-white backdrop-blur-md inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Switch Camera
                </button>
              </div>
            )}
          </div>

          {previewError && (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-[var(--p-border)] p-3.5 text-xs text-[var(--p-danger)] space-y-1.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>{previewError}</p>
              </div>
              {previewHint && (
                <p className="text-[11px] opacity-90 leading-relaxed pl-6">
                  {previewHint}
                </p>
              )}
              {statuses.camera === 'denied' && (
                <p className="text-[11px] opacity-90 leading-relaxed pl-6">
                  {getBrowserSettingsInstructions('camera')}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="p-btn-secondary min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium"
            >
              Cancel
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {previewError && (
                <>
                  <button
                    type="button"
                    onClick={() => void startPreview()}
                    className="p-btn-secondary min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry Camera
                  </button>
                  <button
                    type="button"
                    onClick={handleFallbackVoiceCall}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--p-signal)] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call Voice-Only
                  </button>
                </>
              )}

              {!previewError && (
                <button
                  type="button"
                  disabled={loadingPreview}
                  onClick={handleStartVideoCall}
                  className="p-btn-primary min-h-[42px] px-5 py-2 rounded-xl disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Video className="w-4 h-4" />
                  Start Video Call
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
