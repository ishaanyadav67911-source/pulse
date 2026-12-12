import {
  extractErrorDetails,
  mapMediaError,
  MappedMediaError,
  MediaErrorCode,
  recordCallDiagnostic,
} from './callingErrors';

export type PermissionKind = 'microphone' | 'camera' | 'notifications';

export type PermissionStatus =
  | 'granted'
  | 'not-granted'
  | 'denied'
  | 'unsupported'
  | 'not-requested';

export const PERMISSION_STATUS_LABELS: Record<PermissionStatus, string> = {
  granted: 'Granted',
  'not-granted': 'Not granted',
  denied: 'Denied',
  unsupported: 'Unsupported',
  'not-requested': 'Not yet requested',
};

export interface MediaDeviceSummary {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'videoinput';
}

export interface BrowserCapabilities {
  isSecureContext: boolean;
  supportsMediaDevices: boolean;
  supportsGetUserMedia: boolean;
  supportsMediaRecorder: boolean;
  supportsNotifications: boolean;
  supportsPermissionsApi: boolean;
  hasMicHardware: boolean | null; // null = unknown / unenumerable until granted
  hasCameraHardware: boolean | null;
  audioInputs: MediaDeviceSummary[];
  videoInputs: MediaDeviceSummary[];
}

export interface PermissionStates {
  microphone: PermissionStatus;
  camera: PermissionStatus;
}

export interface PermissionRequestResult {
  status: PermissionStatus;
  stream?: MediaStream;
  error?: string;
  errorCode?: MediaErrorCode;
  errorName?: string;
  hint?: string;
  canFallbackToAudio?: boolean;
}

const ASKED_STORAGE_PREFIX = 'pulse_perm_asked_';

export function isContextSecure(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.isSecureContext ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
  );
}

export function markPermissionAsked(kind: PermissionKind): void {
  try {
    localStorage.setItem(`${ASKED_STORAGE_PREFIX}${kind}`, '1');
  } catch {
    // Ignore storage restriction
  }
}

export function wasPermissionAsked(kind: PermissionKind): boolean {
  try {
    return localStorage.getItem(`${ASKED_STORAGE_PREFIX}${kind}`) === '1';
  } catch {
    return false;
  }
}

export function derivePermissionStatus(params: {
  supported: boolean;
  browserState: 'granted' | 'denied' | 'prompt' | 'unknown';
  wasPreviouslyAsked: boolean;
  hardwarePresent?: boolean | null;
}): PermissionStatus {
  if (!params.supported) return 'unsupported';
  if (params.hardwarePresent === false) return 'unsupported';
  if (params.browserState === 'granted') return 'granted';
  if (params.browserState === 'denied') return 'denied';
  return params.wasPreviouslyAsked ? 'not-granted' : 'not-requested';
}

export { mapMediaError };
export type { MappedMediaError, MediaErrorCode };

export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore individual track stop error
      }
    });
  } catch {
    // Ignore stream cleanup error
  }
}

export function getBrowserSettingsInstructions(kind: PermissionKind): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const target =
    kind === 'microphone' ? 'Microphone' : kind === 'camera' ? 'Camera' : 'Notifications';

  if (ua.includes('android') && ua.includes('chrome')) {
    return `On Android Chrome: tap the tune/lock icon in the address bar → Permissions → turn on ${target}. Also verify Android Settings → Apps → Chrome → Permissions → ${target} is set to Allow.`;
  }
  if (ua.includes('iphone') || ua.includes('ipad')) {
    return `On iPhone/iPad Safari, open Settings → Safari (or tap AA in the address bar → Website Settings) and set ${target} to Allow.`;
  }
  if (ua.includes('firefox')) {
    return `In Firefox, click the lock or permissions icon in the address bar, clear the "Blocked" entry for ${target}, and retry.`;
  }
  if (ua.includes('safari') && !ua.includes('chrome')) {
    return `In Safari, choose Safari → Settings → Websites → ${target}, set this site to Allow, then refresh.`;
  }
  return `Click the tune/lock icon to the left of the address bar → Site settings → set ${target} to Allow, then click Retry.`;
}

export async function detectBrowserCapabilities(): Promise<BrowserCapabilities> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isSecureContext: false,
      supportsMediaDevices: false,
      supportsGetUserMedia: false,
      supportsMediaRecorder: false,
      supportsNotifications: false,
      supportsPermissionsApi: false,
      hasMicHardware: null,
      hasCameraHardware: null,
      audioInputs: [],
      videoInputs: [],
    };
  }

  const secure = isContextSecure();
  const supportsMediaDevices = Boolean(navigator.mediaDevices);
  const supportsGetUserMedia = Boolean(
    secure && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
  );
  const supportsMediaRecorder = typeof MediaRecorder !== 'undefined';
  const supportsNotifications = secure && 'Notification' in window;
  const supportsPermissionsApi = Boolean(navigator.permissions?.query);

  let audioInputs: MediaDeviceSummary[] = [];
  let videoInputs: MediaDeviceSummary[] = [];
  let hasMicHardware: boolean | null = supportsGetUserMedia ? null : false;
  let hasCameraHardware: boolean | null = supportsGetUserMedia ? null : false;

  if (supportsMediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      audioInputs = devices
        .filter((d) => d.kind === 'audioinput' && Boolean(d.deviceId))
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
          kind: 'audioinput' as const,
        }));
      videoInputs = devices
        .filter((d) => d.kind === 'videoinput' && Boolean(d.deviceId))
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
          kind: 'videoinput' as const,
        }));

      // Prior to granting permission, mobile browsers (especially Android Chrome)
      // often omit deviceIds/labels or hide devices. Only infer absent hardware when
      // real enumerated device IDs/labels are exposed.
      const hasExposedIds = devices.some((d) => Boolean(d.deviceId || d.label));
      if (hasExposedIds) {
        hasMicHardware = devices.some((d) => d.kind === 'audioinput');
        hasCameraHardware = devices.some((d) => d.kind === 'videoinput');
      }
    } catch {
      // Leave null when enumeration is restricted
    }
  }

  return {
    isSecureContext: secure,
    supportsMediaDevices,
    supportsGetUserMedia,
    supportsMediaRecorder,
    supportsNotifications,
    supportsPermissionsApi,
    hasMicHardware,
    hasCameraHardware,
    audioInputs,
    videoInputs,
  };
}

export async function queryBrowserPermissionState(
  kind: PermissionKind
): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'unknown';

  if (kind === 'notifications') {
    if (!('Notification' in window)) return 'unknown';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return 'prompt';
  }

  if (!navigator.permissions?.query) return 'unknown';
  try {
    const res = await navigator.permissions.query({
      name: kind as PermissionName,
    });
    if (res.state === 'granted' || res.state === 'denied' || res.state === 'prompt') {
      return res.state;
    }
    return 'unknown';
  } catch {
    // Safari / some Firefox builds do not support querying 'camera' / 'microphone'
    return 'unknown';
  }
}

export async function requestMicrophoneStream(
  deviceId?: string
): Promise<PermissionRequestResult> {
  if (typeof window === 'undefined' || !isContextSecure()) {
    recordCallDiagnostic({
      stage: 'media',
      code: 'INSECURE_CONTEXT',
      message: 'Microphone blocked because context is not HTTPS/localhost.',
      callType: 'voice',
    });
    return {
      status: 'unsupported',
      errorCode: 'insecure',
      error: 'Microphone access requires HTTPS or localhost.',
    };
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    recordCallDiagnostic({
      stage: 'media',
      code: 'MEDIA_UNSUPPORTED',
      message: 'navigator.mediaDevices.getUserMedia is unavailable in this browser.',
      callType: 'voice',
    });
    return {
      status: 'unsupported',
      errorCode: 'unsupported',
      error: 'Your browser does not support microphone capture.',
    };
  }

  markPermissionAsked('microphone');

  const attempts: MediaStreamConstraints[] =
    deviceId && deviceId.trim()
      ? [
          { audio: { deviceId: { exact: deviceId.trim() } }, video: false },
          { audio: true, video: false },
        ]
      : [{ audio: true, video: false }];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(attempts[i]);
      return { status: 'granted', stream };
    } catch (err) {
      lastErr = err;
      const { name } = extractErrorDetails(err);
      const isConstraintError =
        name === 'OverconstrainedError' ||
        name === 'ConstraintNotSatisfiedError' ||
        (name === 'NotFoundError' && i < attempts.length - 1);
      if (isConstraintError && i < attempts.length - 1) {
        recordCallDiagnostic({
          stage: 'media',
          code: 'AUDIO_CONSTRAINT_FALLBACK',
          errorName: name,
          message: 'Retrying microphone with default { audio: true, video: false } constraint.',
          callType: 'voice',
        });
        continue;
      }
      break;
    }
  }

  const mapped = mapMediaError(lastErr, { requestedAudio: true, requestedVideo: false });
  recordCallDiagnostic({
    stage: 'media',
    code: mapped.errorCode.toUpperCase(),
    errorName: mapped.errorName,
    message: mapped.message,
    callType: 'voice',
  });
  return {
    status: mapped.status,
    errorCode: mapped.errorCode,
    errorName: mapped.errorName,
    error: mapped.message,
    hint: mapped.hint,
    canFallbackToAudio: false,
  };
}

export async function requestCameraStream(options?: {
  deviceId?: string;
  facingMode?: 'user' | 'environment';
  includeAudio?: boolean;
}): Promise<PermissionRequestResult> {
  const includeAudio = Boolean(options?.includeAudio);
  if (typeof window === 'undefined' || !isContextSecure()) {
    recordCallDiagnostic({
      stage: 'media',
      code: 'INSECURE_CONTEXT',
      message: 'Camera blocked because context is not HTTPS/localhost.',
      callType: includeAudio ? 'video' : undefined,
    });
    return {
      status: 'unsupported',
      errorCode: 'insecure',
      error: 'Camera access requires HTTPS or localhost.',
    };
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    recordCallDiagnostic({
      stage: 'media',
      code: 'MEDIA_UNSUPPORTED',
      message: 'navigator.mediaDevices.getUserMedia is unavailable in this browser.',
      callType: includeAudio ? 'video' : undefined,
    });
    return {
      status: 'unsupported',
      errorCode: 'unsupported',
      error: 'Your browser does not support camera capture.',
    };
  }

  markPermissionAsked('camera');
  if (includeAudio) {
    markPermissionAsked('microphone');
  }

  const attempts: MediaStreamConstraints[] = [];
  if (options?.deviceId && options.deviceId.trim()) {
    attempts.push({
      video: { deviceId: { exact: options.deviceId.trim() } },
      audio: includeAudio,
    });
  }
  if (options?.facingMode) {
    attempts.push({
      video: { facingMode: { ideal: options.facingMode } },
      audio: includeAudio,
    });
  }
  attempts.push({
    video: true,
    audio: includeAudio,
  });

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(attempts[i]);
      return { status: 'granted', stream };
    } catch (err) {
      lastErr = err;
      const { name } = extractErrorDetails(err);
      const canRetryRelaxed =
        i < attempts.length - 1 &&
        (name === 'OverconstrainedError' ||
          name === 'ConstraintNotSatisfiedError' ||
          (name === 'NotFoundError' && Boolean(options?.deviceId || options?.facingMode)));
      if (canRetryRelaxed) {
        recordCallDiagnostic({
          stage: 'media',
          code: 'VIDEO_CONSTRAINT_FALLBACK',
          errorName: name,
          message: 'Retrying camera acquisition with relaxed { video: true } constraints.',
          callType: 'video',
        });
        continue;
      }
      break;
    }
  }

  const mapped = mapMediaError(lastErr, {
    requestedVideo: true,
    requestedAudio: includeAudio,
  });
  recordCallDiagnostic({
    stage: 'media',
    code: mapped.errorCode.toUpperCase(),
    errorName: mapped.errorName,
    message: mapped.message,
    callType: 'video',
  });
  return {
    status: mapped.status,
    errorCode: mapped.errorCode,
    errorName: mapped.errorName,
    error: mapped.message,
    hint: mapped.hint,
    canFallbackToAudio: mapped.recoverableWithAudioOnly,
  };
}

export async function acquireCallMediaStream(options: {
  callType: 'voice' | 'video';
  preferredAudioId?: string;
  preferredVideoId?: string;
  facingMode?: 'user' | 'environment';
}): Promise<{
  stream?: MediaStream;
  activeCallType: 'voice' | 'video';
  error?: string;
  errorCode?: MediaErrorCode;
  errorName?: string;
  hint?: string;
  canFallbackToAudio?: boolean;
}> {
  if (options.callType === 'voice') {
    const micRes = await requestMicrophoneStream(options.preferredAudioId);
    return {
      stream: micRes.stream,
      activeCallType: 'voice',
      error: micRes.error,
      errorCode: micRes.errorCode,
      errorName: micRes.errorName,
      hint: micRes.hint,
      canFallbackToAudio: false,
    };
  }

  const camRes = await requestCameraStream({
    deviceId: options.preferredVideoId || undefined,
    facingMode: options.preferredVideoId ? undefined : options.facingMode || 'user',
    includeAudio: true,
  });

  return {
    stream: camRes.stream,
    activeCallType: 'video',
    error: camRes.error,
    errorCode: camRes.errorCode,
    errorName: camRes.errorName,
    hint: camRes.hint,
    canFallbackToAudio: camRes.canFallbackToAudio,
  };
}

export async function requestNotificationsStatus(): Promise<PermissionStatus> {
  if (typeof window === 'undefined' || !isContextSecure() || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';

  markPermissionAsked('notifications');
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') return 'granted';
    if (result === 'denied') return 'denied';
    return 'not-granted';
  } catch {
    return 'not-granted';
  }
}
