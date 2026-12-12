import { BLUEPRINT_LIMITS, MessageAttachment } from '../types/pulse';
import {
  getVideoMetadata,
  isVideoFileName,
  isVideoMimeType,
  logVideoDiagnostic,
  normalizeVideoMimeType,
} from '../utils/videoUtils';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  maxDataUrlLength = 380_000
): Promise<{ dataUrl: string; size: number; mimeType: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);

  let quality = 0.82;
  let dataUrl = canvas.toDataURL('image/webp', quality);
  while (dataUrl.length > maxDataUrlLength && quality > 0.35) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/webp', quality);
  }
  if (dataUrl.length > maxDataUrlLength) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.5);
  }
  if (dataUrl.length > maxDataUrlLength) {
    throw new Error(
      'Compressed image still exceeds the 380 KB Spark-plan inline attachment limit. Please choose a smaller image.'
    );
  }

  return {
    dataUrl,
    size: Math.round((dataUrl.length * 3) / 4),
    mimeType: dataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg',
  };
}

export async function readBlobAsDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const mime = blob.type || 'application/octet-stream';
    return `data:${mime};base64,${btoa(binary)}`;
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read media file.'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareSparkAttachment(
  file: File,
  options?: { durationSec?: number }
): Promise<MessageAttachment> {
  if (file.size <= 0) {
    throw new Error('Captured media file is empty (0 bytes). Please try recording again.');
  }

  if (file.type.startsWith('image/')) {
    const compressed = await compressImageToDataUrl(file, 960, 420_000);
    return {
      name: file.name.slice(0, 120),
      mimeType: compressed.mimeType,
      size: compressed.size,
      dataUrl: compressed.dataUrl,
    };
  }

  const resolvedMime =
    isVideoMimeType(file.type) || isVideoFileName(file.name)
      ? normalizeVideoMimeType(file.type, file.name)
      : file.type || 'application/octet-stream';

  if (file.size > BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES) {
    throw new Error(
      `"${file.name}" is ${formatBytes(file.size)}. Free Spark-plan Firestore inline attachments are capped at ${formatBytes(
        BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES
      )} (since Firebase Cloud Storage requires billing). Record a shorter clip or choose a smaller file.`
    );
  }

  const dataUrl = await readBlobAsDataUrl(file);
  if (!dataUrl || dataUrl.length < 20) {
    throw new Error('Failed to encode media attachment into base64 data URL.');
  }
  if (dataUrl.length > 495_000) {
    throw new Error(
      `Encoded file (${formatBytes(dataUrl.length)}) exceeds the 495 KB Firestore free-tier inline attachment limit.`
    );
  }

  let resolvedDuration =
    typeof options?.durationSec === 'number' &&
    Number.isFinite(options.durationSec) &&
    options.durationSec > 0
      ? Math.max(1, Math.min(86400, Math.round(options.durationSec)))
      : 0;

  if (
    resolvedDuration === 0 &&
    resolvedMime.startsWith('video/') &&
    typeof document !== 'undefined'
  ) {
    try {
      const meta = await getVideoMetadata(dataUrl);
      if (Number.isFinite(meta.duration) && meta.duration > 0) {
        resolvedDuration = Math.max(1, Math.min(86400, Math.round(meta.duration)));
      }
    } catch {
      // Proceed without crashing if browser cannot decode duration during upload prep
    }
  }

  if (resolvedMime.startsWith('video/')) {
    logVideoDiagnostic('prepare_attachment', {
      name: file.name,
      mimeType: resolvedMime,
      bytes: file.size,
      dataUrlChars: dataUrl.length,
      durationSec: resolvedDuration,
    });
  }

  const attachment: MessageAttachment = {
    name: file.name.slice(0, 120),
    mimeType: resolvedMime.slice(0, 100),
    size: file.size,
    dataUrl,
  };

  if (resolvedDuration > 0) {
    attachment.durationSec = resolvedDuration;
  }

  return attachment;
}
