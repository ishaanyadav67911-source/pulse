import type { MessageAttachment } from '../types/pulse';

export interface ResolvedVideoMetadata {
  duration: number; // Finite duration in seconds (0 only if unavailable)
  thumbnail: string | null; // Base64 JPEG poster frame or null
}

export interface VideoMetadata {
  duration: number;
  thumbnailUrl?: string;
}

const IS_DEV =
  typeof import.meta !== 'undefined' && Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);

export function logVideoDiagnostic(stage: string, details: Record<string, unknown>): void {
  if (!IS_DEV) return;
  console.debug(`[PULSE Video:${stage}]`, details);
}

export function isVideoMimeType(mimeType?: string | null): boolean {
  if (!mimeType) return false;
  return mimeType.trim().toLowerCase().startsWith('video/');
}

export function isVideoFileName(name?: string | null): boolean {
  if (!name) return false;
  return /\.(webm|mp4|m4v|mov|ogv|ogg|3gp|mkv)$/i.test(name.trim());
}

export function isVideoAttachment(attachment?: Pick<MessageAttachment, 'mimeType' | 'name'> | null): boolean {
  if (!attachment) return false;
  return isVideoMimeType(attachment.mimeType) || isVideoFileName(attachment.name);
}

export function normalizeVideoMimeType(mimeType?: string | null, fileName?: string | null): string {
  const clean = (mimeType || '').trim();
  if (clean.toLowerCase().startsWith('video/')) {
    return clean;
  }
  const lowerName = (fileName || '').toLowerCase();
  if (lowerName.endsWith('.mp4') || lowerName.endsWith('.m4v')) return 'video/mp4';
  if (lowerName.endsWith('.mov')) return 'video/quicktime';
  if (lowerName.endsWith('.ogv') || lowerName.endsWith('.ogg')) return 'video/ogg';
  return 'video/webm';
}

export function getVideoExtensionForMimeType(mimeType?: string | null): 'mp4' | 'webm' {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mp4') || lower.includes('quicktime')) {
    return 'mp4';
  }
  return 'webm';
}

export function selectSupportedVideoMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }

  const candidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=h264,aac',
    'video/mp4',
  ];

  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore unsupported probe error
    }
  }
  return '';
}

/**
 * Converts a base64 `data:` URI into an object URL (`blob:...`) so large video
 * payloads stream reliably inside <video> elements across Chrome, Android Chrome,
 * Firefox, Edge, and Safari without exceeding data-URI buffer limits.
 */
export function dataUrlToBlobUrl(
  src: string,
  fallbackMime = 'video/webm'
): { url: string; mimeType: string; isObjectUrl: boolean } {
  if (!src) {
    return { url: '', mimeType: fallbackMime, isObjectUrl: false };
  }
  if (!src.startsWith('data:')) {
    return { url: src, mimeType: fallbackMime, isObjectUrl: false };
  }

  try {
    const commaIdx = src.indexOf(',');
    if (commaIdx === -1) {
      return { url: src, mimeType: fallbackMime, isObjectUrl: false };
    }
    const header = src.slice(5, commaIdx);
    const payload = src.slice(commaIdx + 1);
    const isBase64 = header.includes(';base64');
    const rawMime = header.split(';')[0] || fallbackMime;
    const mimeType = rawMime.trim() || fallbackMime;

    if (!isBase64) {
      const decoded = decodeURIComponent(payload);
      const blob = new Blob([decoded], { type: mimeType });
      return { url: URL.createObjectURL(blob), mimeType, isObjectUrl: true };
    }

    const bstr = atob(payload);
    const len = bstr.length;
    const u8arr = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      u8arr[i] = bstr.charCodeAt(i);
    }
    const blob = new Blob([u8arr], { type: mimeType });
    return { url: URL.createObjectURL(blob), mimeType, isObjectUrl: true };
  } catch (err) {
    logVideoDiagnostic('blob_convert_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return { url: src, mimeType: fallbackMime, isObjectUrl: false };
  }
}

export function captureVideoFrameThumbnail(video: HTMLVideoElement): string | null {
  try {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    const maxDim = 480;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const width = Math.max(1, Math.round(vw * scale));
    const height = Math.max(1, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    return dataUrl && dataUrl.startsWith('data:image/') ? dataUrl : null;
  } catch (err) {
    logVideoDiagnostic('thumbnail_capture_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Loads video metadata using a temporary HTMLVideoElement, works around
 * MediaRecorder WebM `duration === Infinity` by seeking past EOF to compute
 * true finite duration, seeks to a safe frame to capture a JPEG thumbnail,
 * and returns `{ duration, thumbnail }`.
 */
export async function getVideoMetadata(url: string): Promise<ResolvedVideoMetadata> {
  if (!url || typeof document === 'undefined') {
    return { duration: 0, thumbnail: null };
  }

  return new Promise((resolve) => {
    const converted = dataUrlToBlobUrl(url);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    if (!converted.url.startsWith('blob:') && !converted.url.startsWith('data:')) {
      video.crossOrigin = 'anonymous';
    }

    let finished = false;
    let resolvedDuration = 0;
    let phase: 'initial' | 'resolving_infinity' | 'seeking_thumbnail' = 'initial';
    let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
    let infinityTimeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;

    const cleanup = () => {
      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (infinityTimeoutId !== null) {
        globalThis.clearTimeout(infinityTimeoutId);
        infinityTimeoutId = null;
      }
      video.onloadedmetadata = null;
      video.ondurationchange = null;
      video.onloadeddata = null;
      video.onseeked = null;
      video.ontimeupdate = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore teardown issues
      }
      video.remove();
      if (converted.isObjectUrl && converted.url) {
        URL.revokeObjectURL(converted.url);
      }
    };

    const finish = (durationSec: number, thumbnail: string | null) => {
      if (finished) return;
      finished = true;
      const cleanDuration =
        Number.isFinite(durationSec) && durationSec > 0
          ? Math.max(1, Math.round(durationSec))
          : 0;
      logVideoDiagnostic('metadata_resolved', {
        durationSec: cleanDuration,
        rawDuration: durationSec,
        hasThumbnail: Boolean(thumbnail),
        mimeType: converted.mimeType,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
      });
      cleanup();
      resolve({ duration: cleanDuration, thumbnail });
    };

    const seekForThumbnail = (durationSec: number) => {
      if (finished) return;
      phase = 'seeking_thumbnail';
      if (infinityTimeoutId !== null) {
        globalThis.clearTimeout(infinityTimeoutId);
        infinityTimeoutId = null;
      }

      const targetTime =
        Number.isFinite(durationSec) && durationSec > 0
          ? Math.min(0.4, Math.max(0.02, durationSec * 0.25))
          : 0.05;

      try {
        // If currentTime is already near targetTime and frame data is ready, capture immediately
        if (video.readyState >= 2 && Math.abs(video.currentTime - targetTime) < 0.02) {
          const thumb = captureVideoFrameThumbnail(video);
          finish(durationSec, thumb);
          return;
        }
        video.currentTime = targetTime;
      } catch {
        const thumb = video.readyState >= 2 ? captureVideoFrameThumbnail(video) : null;
        finish(durationSec, thumb);
      }
    };

    video.onloadedmetadata = () => {
      if (finished) return;
      const d = video.duration;
      if (Number.isFinite(d) && d > 0) {
        resolvedDuration = d;
        seekForThumbnail(d);
      } else {
        // Chromium MediaRecorder WebM streams lack EBML duration headers -> duration === Infinity.
        // Seeking past EOF forces the demuxer to scan clusters and populate finite duration.
        phase = 'resolving_infinity';
        logVideoDiagnostic('infinity_duration_detected', {
          rawDuration: d,
          mimeType: converted.mimeType,
        });
        try {
          video.currentTime = 1e7;
        } catch {
          seekForThumbnail(0);
          return;
        }
        infinityTimeoutId = globalThis.setTimeout(() => {
          if (!finished && phase === 'resolving_infinity') {
            seekForThumbnail(resolvedDuration);
          }
        }, 1200);
      }
    };

    video.ondurationchange = () => {
      if (finished) return;
      const d = video.duration;
      if (Number.isFinite(d) && d > 0) {
        resolvedDuration = d;
        if (phase === 'resolving_infinity') {
          seekForThumbnail(d);
        }
      }
    };

    video.onseeked = () => {
      if (finished) return;
      if (phase === 'resolving_infinity') {
        const d = video.duration;
        if (Number.isFinite(d) && d > 0) {
          resolvedDuration = d;
        }
        seekForThumbnail(resolvedDuration);
        return;
      }
      if (phase === 'seeking_thumbnail') {
        const thumb = captureVideoFrameThumbnail(video);
        finish(resolvedDuration, thumb);
      }
    };

    video.onloadeddata = () => {
      if (finished) return;
      if (phase === 'seeking_thumbnail' && video.readyState >= 2) {
        const thumb = captureVideoFrameThumbnail(video);
        if (thumb) {
          finish(resolvedDuration, thumb);
        }
      }
    };

    video.onerror = () => {
      logVideoDiagnostic('metadata_error', {
        code: video.error?.code,
        message: video.error?.message,
        mimeType: converted.mimeType,
      });
      finish(resolvedDuration, null);
    };

    timeoutId = globalThis.setTimeout(() => {
      if (finished) return;
      const fallbackThumb = video.readyState >= 2 ? captureVideoFrameThumbnail(video) : null;
      const finalDuration =
        resolvedDuration > 0
          ? resolvedDuration
          : Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : 0;
      finish(finalDuration, fallbackThumb);
    }, 4000);

    video.src = converted.url;
    try {
      video.load();
    } catch {
      // Some browsers auto-load on src assignment
    }
  });
}

export async function extractVideoMetadata(videoSrc: string): Promise<VideoMetadata> {
  const { duration, thumbnail } = await getVideoMetadata(videoSrc);
  return {
    duration,
    thumbnailUrl: thumbnail ?? undefined,
  };
}

export function formatVideoDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || isNaN(seconds) || seconds <= 0) {
    return '0:00';
  }
  const rounded = seconds > 0 && seconds < 1 ? 1 : Math.round(seconds);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}
