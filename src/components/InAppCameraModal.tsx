import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Circle,
  Loader2,
  RotateCcw,
  RotateCw,
  Send,
  Square,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { stopMediaStream } from '../context/PermissionContext';
import { formatBytes } from '../lib/media';
import { BLUEPRINT_LIMITS } from '../types/pulse';
import {
  formatVideoDuration,
  getVideoExtensionForMimeType,
  getVideoMetadata,
  logVideoDiagnostic,
  normalizeVideoMimeType,
  selectSupportedVideoMimeType,
} from '../utils/videoUtils';

export interface CameraSendPayload {
  blob: Blob;
  type: 'image' | 'video';
  name: string;
  mimeType: string;
  durationSec?: number;
  caption: string;
}

interface InAppCameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendMedia: (file: CameraSendPayload) => Promise<void> | void;
}

interface CapturedMediaState {
  blob: Blob;
  type: 'image' | 'video';
  url: string;
  mimeType: string;
  durationSec?: number;
  thumbnailUrl?: string | null;
}

const SPARK_AUTO_STOP_BYTES = 325_000; // Auto-stop safely under 360 KB Spark inline limit
const MAX_VIDEO_SECONDS = 15;

export const InAppCameraModal: React.FC<InAppCameraModalProps> = ({
  isOpen,
  onClose,
  onSendMedia,
}) => {
  const [mode, setMode] = useState<'photo' | 'video'>('photo');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [flash, setFlash] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingTime, setRecordingTime] = useState<number>(0);
  const [recordedBytes, setRecordedBytes] = useState<number>(0);
  const [capturedMedia, setCapturedMedia] = useState<CapturedMediaState | null>(null);
  const [caption, setCaption] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState<boolean>(false);
  const [initializingCamera, setInitializingCamera] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recordingStartMsRef = useRef<number>(0);
  const liveBytesRef = useRef<number>(0);
  const requestSeqRef = useRef<number>(0);
  const capturedUrlRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const revokeCapturedUrl = useCallback(() => {
    if (capturedUrlRef.current) {
      URL.revokeObjectURL(capturedUrlRef.current);
      capturedUrlRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    clearTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore recorder teardown error
      }
      mediaRecorderRef.current = null;
    }
    stopMediaStream(mediaStreamRef.current);
    mediaStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [clearTimers]);

  const startCamera = useCallback(
    async (targetFacing: 'user' | 'environment', targetMode: 'photo' | 'video') => {
      const seq = ++requestSeqRef.current;
      stopCamera();
      if (!isMountedRef.current) return;

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setError('Camera is not supported in this browser or requires HTTPS.');
        return;
      }

      setInitializingCamera(true);
      setError(null);
      setNotice(null);

      const attemptPlans: Array<{ constraints: MediaStreamConstraints; label: string }> =
        targetMode === 'video'
          ? [
              {
                label: 'video+audio_ideal',
                constraints: {
                  video: {
                    facingMode: targetFacing,
                    width: { ideal: 640 },
                    height: { ideal: 360 },
                    frameRate: { ideal: 24 },
                  },
                  audio: true,
                },
              },
              {
                label: 'video+audio_relaxed',
                constraints: {
                  video: { facingMode: targetFacing },
                  audio: true,
                },
              },
              {
                label: 'video_only_facing',
                constraints: {
                  video: { facingMode: targetFacing },
                  audio: false,
                },
              },
              {
                label: 'video_only_any',
                constraints: {
                  video: true,
                  audio: false,
                },
              },
            ]
          : [
              {
                label: 'photo_ideal',
                constraints: {
                  video: {
                    facingMode: targetFacing,
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                  },
                  audio: false,
                },
              },
              {
                label: 'photo_relaxed',
                constraints: {
                  video: { facingMode: targetFacing },
                  audio: false,
                },
              },
              {
                label: 'photo_any',
                constraints: {
                  video: true,
                  audio: false,
                },
              },
            ];

      let acquired: MediaStream | null = null;
      let acquiredLabel = '';
      let lastErr: unknown = null;

      for (const plan of attemptPlans) {
        try {
          acquired = await navigator.mediaDevices.getUserMedia(plan.constraints);
          acquiredLabel = plan.label;
          break;
        } catch (err) {
          lastErr = err;
          const errName = (err as { name?: string })?.name || '';
          if (errName === 'NotAllowedError' || errName === 'SecurityError') {
            // Permission explicitly blocked; don't spam prompts with retries unless video+audio rejected due to mic
            if (plan.constraints.audio) {
              continue;
            }
            break;
          }
        }
      }

      if (seq !== requestSeqRef.current || !isMountedRef.current) {
        stopMediaStream(acquired);
        return;
      }

      setInitializingCamera(false);

      if (!acquired) {
        const errName = (lastErr as { name?: string })?.name || '';
        if (errName === 'NotAllowedError') {
          setError(
            'Camera permission was denied. Please allow camera access in your browser settings and tap Retry.'
          );
        } else if (errName === 'NotFoundError') {
          setError('No camera hardware was detected on this device.');
        } else if (errName === 'NotReadableError') {
          setError('Camera is currently in use by another app or tab. Close the other app and retry.');
        } else {
          setError('Could not start camera preview. Please check device permissions and retry.');
        }
        return;
      }

      mediaStreamRef.current = acquired;
      if (targetMode === 'video' && acquired.getAudioTracks().length === 0) {
        setNotice('Microphone unavailable — video will record without sound.');
      }

      if (videoRef.current) {
        videoRef.current.srcObject = acquired;
        await videoRef.current.play().catch(() => {});
      }

      const track = acquired.getVideoTracks()[0];
      if (track && 'applyConstraints' in track && flash) {
        try {
          await track.applyConstraints({
            advanced: [{ torch: true } as MediaTrackConstraintSet],
          });
        } catch {
          // Torch not supported on this device/camera
        }
      }

      logVideoDiagnostic('camera_started', {
        mode: targetMode,
        facingMode: targetFacing,
        plan: acquiredLabel,
        videoTracks: acquired.getVideoTracks().length,
        audioTracks: acquired.getAudioTracks().length,
      });
    },
    [flash, stopCamera]
  );

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      revokeCapturedUrl();
      setCapturedMedia(null);
      setCaption('');
      setError(null);
      setNotice(null);
      setIsRecording(false);
      setRecordingTime(0);
      setRecordedBytes(0);
      setSending(false);
      return;
    }

    if (!capturedMedia) {
      void startCamera(facingMode, mode);
    }

    return () => {
      if (!isOpen) {
        stopCamera();
      }
    };
  }, [isOpen, facingMode, mode, capturedMedia, startCamera, stopCamera, revokeCapturedUrl]);

  // Ensure tracks and URLs always clean up if component unmounts unexpectedly
  useEffect(() => {
    return () => {
      stopCamera();
      revokeCapturedUrl();
    };
  }, [stopCamera, revokeCapturedUrl]);

  const toggleFacingMode = () => {
    if (isRecording || capturedMedia) return;
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
  };

  const toggleFlash = async () => {
    const newFlash = !flash;
    setFlash(newFlash);
    if (mediaStreamRef.current) {
      const track = mediaStreamRef.current.getVideoTracks()[0];
      if (track && 'applyConstraints' in track) {
        try {
          await track.applyConstraints({
            advanced: [{ torch: newFlash } as MediaTrackConstraintSet],
          });
        } catch {
          // Ignore unsupported torch
        }
      }
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = vw;
    canvas.height = vh;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Could not initialize canvas to capture photo.');
      return;
    }

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.size === 0) {
          setError('Captured photo was empty. Please try again.');
          return;
        }
        revokeCapturedUrl();
        const url = URL.createObjectURL(blob);
        capturedUrlRef.current = url;
        stopCamera();
        setCapturedMedia({
          blob,
          type: 'image',
          url,
          mimeType: blob.type || 'image/jpeg',
        });
      },
      'image/jpeg',
      0.85
    );
  };

  const stopVideoRecording = useCallback(() => {
    clearTimers();
    setIsRecording(false);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        if (typeof recorder.requestData === 'function') {
          recorder.requestData();
        }
        recorder.stop();
      } catch (err) {
        logVideoDiagnostic('recorder_stop_error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }, [clearTimers]);

  const startVideoRecording = async () => {
    if (!mediaStreamRef.current) {
      setError('Camera stream is not active yet. Please wait or tap Retry.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Video recording is not supported in this browser.');
      return;
    }

    setError(null);
    recordedChunksRef.current = [];
    liveBytesRef.current = 0;
    setRecordedBytes(0);
    setRecordingTime(0);

    try {
      const selectedMime = selectSupportedVideoMimeType();
      let recorder: MediaRecorder;
      if (selectedMime) {
        try {
          recorder = new MediaRecorder(mediaStreamRef.current, {
            mimeType: selectedMime,
            videoBitsPerSecond: 190_000,
            audioBitsPerSecond: 32_000,
          });
        } catch {
          try {
            recorder = new MediaRecorder(mediaStreamRef.current, { mimeType: selectedMime });
          } catch {
            recorder = new MediaRecorder(mediaStreamRef.current);
          }
        }
      } else {
        recorder = new MediaRecorder(mediaStreamRef.current);
      }

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
          liveBytesRef.current += e.data.size;
          setRecordedBytes(liveBytesRef.current);

          // Prevent recorded clip from exceeding Firebase Spark free-tier 360 KB inline limit
          if (liveBytesRef.current >= SPARK_AUTO_STOP_BYTES && recorder.state === 'recording') {
            setNotice('Reached free Spark inline clip size limit — finalized recording.');
            stopVideoRecording();
          }
        }
      };

      recorder.onerror = () => {
        clearTimers();
        setIsRecording(false);
        setError('Recording encountered a browser media error. Please try again.');
      };

      recorder.onstop = async () => {
        clearTimers();
        setIsRecording(false);
        mediaRecorderRef.current = null;

        const chunks = recordedChunksRef.current;
        const resolvedMime = normalizeVideoMimeType(recorder.mimeType || selectedMime, 'video.webm');
        const blob = new Blob(chunks, { type: resolvedMime });

        logVideoDiagnostic('recording_stopped', {
          chunks: chunks.length,
          blobSize: blob.size,
          recorderMimeType: recorder.mimeType || '',
          selectedMime,
          resolvedMime,
        });

        if (chunks.length === 0 || blob.size === 0) {
          setError('Recorded video contains no data (0 bytes). Please hold/record for at least 1 second.');
          return;
        }

        const wallDurationSec = Math.max(
          1,
          Math.round((Date.now() - recordingStartMsRef.current) / 1000)
        );

        revokeCapturedUrl();
        const url = URL.createObjectURL(blob);
        capturedUrlRef.current = url;
        stopCamera();

        const meta = await getVideoMetadata(url);
        const finalDurationSec =
          Number.isFinite(meta.duration) && meta.duration > 0 ? meta.duration : wallDurationSec;

        if (!isMountedRef.current) {
          URL.revokeObjectURL(url);
          return;
        }

        if (blob.size > BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES) {
          setNotice(
            `Clip is ${formatBytes(blob.size)}, above the ${formatBytes(
              BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES
            )} Spark inline limit. Tap Retake for a shorter clip.`
          );
        }

        setCapturedMedia({
          blob,
          type: 'video',
          url,
          mimeType: resolvedMime,
          durationSec: finalDurationSec,
          thumbnailUrl: meta.thumbnail,
        });
      };

      mediaRecorderRef.current = recorder;
      recordingStartMsRef.current = Date.now();
      recorder.start(250);
      setIsRecording(true);

      timerIntervalRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartMsRef.current) / 1000);
        setRecordingTime(elapsed);
        if (elapsed >= MAX_VIDEO_SECONDS) {
          stopVideoRecording();
        }
      }, 250);
    } catch (err) {
      clearTimers();
      setIsRecording(false);
      logVideoDiagnostic('recording_start_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      setError('Could not start video recording on this browser.');
    }
  };

  const handleShootAction = () => {
    if (initializingCamera) return;
    if (mode === 'photo') {
      capturePhoto();
    } else if (isRecording) {
      stopVideoRecording();
    } else {
      void startVideoRecording();
    }
  };

  const handleRetake = () => {
    if (sending) return;
    revokeCapturedUrl();
    setCapturedMedia(null);
    setCaption('');
    setError(null);
    setNotice(null);
    setRecordedBytes(0);
    setRecordingTime(0);
  };

  const handleSend = async () => {
    if (!capturedMedia || sending) return;
    if (capturedMedia.blob.size > BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES) {
      setError(
        `Clip is ${formatBytes(capturedMedia.blob.size)} (Spark inline limit is ${formatBytes(
          BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES
        )}). Tap Retake to record a shorter clip.`
      );
      return;
    }

    const ext =
      capturedMedia.type === 'image'
        ? 'jpg'
        : getVideoExtensionForMimeType(capturedMedia.mimeType);
    const name = `pulse_${capturedMedia.type}_${Date.now()}.${ext}`;

    setSending(true);
    setError(null);
    try {
      await onSendMedia({
        blob: capturedMedia.blob,
        type: capturedMedia.type,
        name,
        mimeType: capturedMedia.mimeType,
        durationSec: capturedMedia.durationSec,
        caption,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send camera media.');
    } finally {
      if (isMountedRef.current) {
        setSending(false);
      }
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  if (!isOpen) return null;

  const sizeLimitPct = Math.min(
    100,
    Math.round((recordedBytes / BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES) * 100)
  );
  const exceedsSparkLimit =
    Boolean(capturedMedia?.type === 'video') &&
    (capturedMedia?.blob.size || 0) > BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES;

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-between text-white select-none">
      {/* Top Bar */}
      <div className="w-full flex items-center justify-between p-4 bg-gradient-to-b from-black/80 to-transparent z-10">
        <button
          type="button"
          onClick={onClose}
          disabled={sending}
          aria-label="Close camera"
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition text-white disabled:opacity-40"
        >
          <X className="w-6 h-6" />
        </button>

        {capturedMedia ? (
          <div className="flex items-center gap-2 text-xs font-mono-tabular bg-black/60 border border-white/10 px-3 py-1.5 rounded-full">
            {capturedMedia.type === 'video' && (
              <>
                <span className="text-cyan-300 font-semibold">
                  {formatVideoDuration(capturedMedia.durationSec || 1)}
                </span>
                <span className="text-zinc-500">•</span>
              </>
            )}
            <span className={exceedsSparkLimit ? 'text-rose-300' : 'text-zinc-200'}>
              {formatBytes(capturedMedia.blob.size)}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleFlash}
              disabled={isRecording}
              className={`p-2 rounded-full transition disabled:opacity-40 ${
                flash
                  ? 'bg-amber-500 text-black'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title="Toggle Flash/Torch"
            >
              {flash ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={toggleFacingMode}
              disabled={isRecording}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition text-white disabled:opacity-40"
              title="Switch Camera"
            >
              <RotateCw className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      {/* Notice / Error Banner inside modal */}
      {(error || notice) && (
        <div className="px-4 w-full max-w-lg z-20">
          <div
            className={`rounded-xl px-3.5 py-2 text-xs border text-center ${
              error
                ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                : 'bg-cyan-500/15 border-cyan-400/30 text-cyan-100'
            }`}
          >
            {error || notice}
          </div>
        </div>
      )}

      {/* Center Viewport / Preview */}
      <div className="relative flex-1 w-full flex items-center justify-center overflow-hidden">
        {error && !capturedMedia && !mediaStreamRef.current ? (
          <div className="text-center p-6 max-w-md">
            <Camera className="w-16 h-16 mx-auto mb-4 text-rose-400 opacity-80" />
            <p className="text-rose-300 font-medium mb-2">{error}</p>
            <p className="text-sm text-zinc-400 mb-6">
              Allow camera access in browser settings and retry.
            </p>
            <button
              type="button"
              onClick={() => void startCamera(facingMode, mode)}
              className="px-6 py-2.5 bg-violet-600 hover:bg-violet-500 text-white rounded-xl font-medium transition"
            >
              Retry Camera
            </button>
          </div>
        ) : capturedMedia ? (
          <div className="relative w-full h-full flex items-center justify-center bg-black p-2">
            {capturedMedia.type === 'image' ? (
              <img
                src={capturedMedia.url}
                alt="Captured"
                className="max-h-full max-w-full object-contain rounded-xl"
              />
            ) : (
              <video
                src={capturedMedia.url}
                poster={capturedMedia.thumbnailUrl || undefined}
                controls
                playsInline
                autoPlay
                loop
                className="max-h-full max-w-full object-contain rounded-xl"
              />
            )}
          </div>
        ) : (
          <div className="relative w-full h-full flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`absolute inset-0 w-full h-full object-cover ${
                facingMode === 'user' ? '-scale-x-100' : ''
              }`}
            />
            {initializingCamera && (
              <div className="relative z-10 flex items-center gap-2 px-4 py-2 rounded-full bg-black/70 text-xs text-zinc-200">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                Starting camera...
              </div>
            )}
            {isRecording && (
              <div className="absolute top-6 flex flex-col items-center gap-2 z-10">
                <div className="px-4 py-1.5 bg-red-600/90 text-white rounded-full flex items-center gap-2 font-mono text-sm shadow-lg">
                  <div className="w-2.5 h-2.5 bg-white rounded-full animate-pulse" />
                  <span>{formatTime(recordingTime)}</span>
                  <span className="text-white/70 text-xs">•</span>
                  <span className="text-xs">{formatBytes(recordedBytes)}</span>
                </div>
                <div className="w-40 h-1.5 rounded-full bg-black/60 overflow-hidden border border-white/15">
                  <div
                    className={`h-full transition-all duration-200 ${
                      sizeLimitPct > 80 ? 'bg-amber-400' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${sizeLimitPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls / Caption Input */}
      <div className="w-full bg-gradient-to-t from-black/90 via-black/75 to-transparent p-5 sm:p-6 flex flex-col items-center gap-4 z-10">
        {capturedMedia ? (
          <div className="w-full max-w-lg flex items-center gap-2.5 bg-zinc-900/95 border border-zinc-800 rounded-2xl p-2 shadow-2xl">
            <button
              type="button"
              onClick={handleRetake}
              disabled={sending}
              className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-40"
              title="Retake"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="hidden sm:inline">Retake</span>
            </button>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption..."
              disabled={sending}
              className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-white placeholder-zinc-500 focus:outline-none text-sm"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !exceedsSparkLimit) {
                  void handleSend();
                }
              }}
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending || exceedsSparkLimit}
              className="p-3 bg-gradient-to-r from-violet-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 disabled:opacity-40 text-white rounded-xl font-medium flex items-center justify-center transition shadow-lg shadow-violet-600/30 shrink-0"
              title="Send Media"
            >
              {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </button>
          </div>
        ) : (
          <>
            {/* Mode Selector */}
            <div className="flex items-center gap-6 bg-zinc-900/80 backdrop-blur-md px-6 py-2 rounded-full border border-zinc-800">
              <button
                type="button"
                disabled={isRecording}
                onClick={() => setMode('photo')}
                className={`text-sm font-medium transition py-1 disabled:opacity-50 ${
                  mode === 'photo' ? 'text-cyan-400 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                PHOTO
              </button>
              <button
                type="button"
                disabled={isRecording}
                onClick={() => setMode('video')}
                className={`text-sm font-medium transition py-1 disabled:opacity-50 ${
                  mode === 'video' ? 'text-cyan-400 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                VIDEO
              </button>
            </div>

            {/* Shutter Button */}
            <div className="flex items-center justify-center w-full relative py-1">
              <button
                type="button"
                onClick={handleShootAction}
                disabled={initializingCamera}
                className={`w-20 h-20 rounded-full border-4 flex items-center justify-center transition transform active:scale-95 disabled:opacity-50 ${
                  mode === 'video' && isRecording
                    ? 'border-red-500 bg-red-500/20'
                    : 'border-white bg-white/20 hover:bg-white/30'
                }`}
                title={
                  mode === 'photo'
                    ? 'Take Photo'
                    : isRecording
                    ? 'Stop Recording'
                    : 'Start Recording'
                }
              >
                {mode === 'photo' ? (
                  <div className="w-16 h-16 bg-white rounded-full shadow-inner" />
                ) : isRecording ? (
                  <Square className="w-8 h-8 text-red-500 fill-current" />
                ) : (
                  <Circle className="w-16 h-16 text-red-500 fill-current" />
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
