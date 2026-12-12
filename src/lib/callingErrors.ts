export type MediaErrorCode =
  | 'denied'
  | 'dismissed'
  | 'not-found'
  | 'in-use'
  | 'overconstrained'
  | 'security'
  | 'aborted'
  | 'unsupported'
  | 'insecure'
  | 'unknown';

export type CallDiagnosticStage =
  | 'media'
  | 'signaling'
  | 'webrtc'
  | 'playback'
  | 'cleanup';

export interface CallDiagnosticEntry {
  timestamp: string;
  stage: CallDiagnosticStage;
  code: string;
  errorName?: string;
  message: string;
  callType?: 'voice' | 'video';
  callState?: string;
  iceConnectionState?: string;
  connectionState?: string;
  signalingState?: string;
}

export interface MappedMediaError {
  status: 'denied' | 'not-granted' | 'unsupported';
  errorCode: MediaErrorCode;
  errorName: string;
  message: string;
  hint: string;
  recoverableWithAudioOnly: boolean;
  recoverableWithRelaxedConstraints: boolean;
}

const MAX_DIAGNOSTIC_ENTRIES = 40;
const diagnosticLog: CallDiagnosticEntry[] = [];

export function recordCallDiagnostic(
  entry: Omit<CallDiagnosticEntry, 'timestamp'>
): CallDiagnosticEntry {
  const fullEntry: CallDiagnosticEntry = {
    timestamp: new Date().toISOString(),
    ...entry,
  };
  diagnosticLog.push(fullEntry);
  if (diagnosticLog.length > MAX_DIAGNOSTIC_ENTRIES) {
    diagnosticLog.splice(0, diagnosticLog.length - MAX_DIAGNOSTIC_ENTRIES);
  }
  return fullEntry;
}

export function getCallDiagnostics(): CallDiagnosticEntry[] {
  return [...diagnosticLog];
}

export function clearCallDiagnostics(): void {
  diagnosticLog.length = 0;
}

export function extractErrorDetails(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name || 'Error', message: error.message || '' };
  }
  if (error && typeof error === 'object') {
    const name = 'name' in error ? String((error as { name?: unknown }).name ?? '') : '';
    const message = 'message' in error ? String((error as { message?: unknown }).message ?? '') : '';
    return { name, message };
  }
  return { name: '', message: typeof error === 'string' ? error : '' };
}

export function mapMediaError(
  error: unknown,
  context: { requestedVideo?: boolean; requestedAudio?: boolean } = {}
): MappedMediaError {
  const { name, message: msg } = extractErrorDetails(error);
  const lower = msg.toLowerCase();
  const requestedVideo = Boolean(context.requestedVideo);

  // 1. SecurityError (HTTPS / iframe permissions policy / insecure origin)
  if (name === 'SecurityError') {
    return {
      status: 'unsupported',
      errorCode: 'security',
      errorName: name,
      message:
        'Browser security policy blocked media access. Ensure PULSE is open over HTTPS (or localhost) with camera/microphone permissions policy allowed.',
      hint: 'Check that the page URL uses HTTPS and is not restricted by embedded frame or browser security policies.',
      recoverableWithAudioOnly: false,
      recoverableWithRelaxedConstraints: false,
    };
  }

  // 2. NotAllowedError / PermissionDeniedError (blocked or dismissed)
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    if (lower.includes('dismiss')) {
      return {
        status: 'not-granted',
        errorCode: 'dismissed',
        errorName: name,
        message: 'Permission prompt was dismissed before a choice was made. Tap retry to allow access.',
        hint: 'When Chrome asks for microphone or camera access, tap "Allow" or "While using the app".',
        recoverableWithAudioOnly: requestedVideo,
        recoverableWithRelaxedConstraints: false,
      };
    }

    if (lower.includes('system') || lower.includes('os') || lower.includes('hardware switch')) {
      return {
        status: 'denied',
        errorCode: 'denied',
        errorName: name,
        message:
          'Device-level camera or microphone access is disabled in system privacy settings.',
        hint: 'Enable Camera/Microphone permission for Chrome in your phone or OS Settings app, then retry.',
        recoverableWithAudioOnly: requestedVideo,
        recoverableWithRelaxedConstraints: false,
      };
    }

    return {
      status: 'denied',
      errorCode: 'denied',
      errorName: name,
      message: requestedVideo
        ? 'Camera or microphone permission was denied. Allow access in Chrome Site settings, or try a voice-only call.'
        : 'Microphone permission was denied. Allow Microphone access in your browser site settings and retry.',
      hint: 'Tap the tune/lock icon beside the address bar → Permissions → set Camera & Microphone to Allow.',
      recoverableWithAudioOnly: requestedVideo,
      recoverableWithRelaxedConstraints: false,
    };
  }

  // 3. NotFoundError / DevicesNotFoundError (missing hardware)
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      status: 'unsupported',
      errorCode: 'not-found',
      errorName: name,
      message: requestedVideo
        ? 'No compatible camera or microphone was detected on this device.'
        : 'No compatible microphone was detected on this device.',
      hint: requestedVideo
        ? 'If your device has no camera or it is disconnected, you can switch to a voice-only call.'
        : 'Connect a microphone or headset and refresh device status.',
      recoverableWithAudioOnly: requestedVideo,
      recoverableWithRelaxedConstraints: false,
    };
  }

  // 4. OverconstrainedError / ConstraintNotSatisfiedError
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      status: 'not-granted',
      errorCode: 'overconstrained',
      errorName: name || 'OverconstrainedError',
      message:
        'The selected camera or microphone settings are not supported by this device. Retrying with default device settings usually resolves this.',
      hint: 'Switch back to default camera/microphone constraints and retry.',
      recoverableWithAudioOnly: requestedVideo,
      recoverableWithRelaxedConstraints: true,
    };
  }

  // 5. NotReadableError / TrackStartError (device busy / hardware error)
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      status: 'not-granted',
      errorCode: 'in-use',
      errorName: name,
      message:
        'Your camera or microphone is already in use by another app or failed to start in hardware.',
      hint: 'Close other apps or browser tabs using the camera/mic (or wait a moment on Android) and retry.',
      recoverableWithAudioOnly: requestedVideo,
      recoverableWithRelaxedConstraints: false,
    };
  }

  // 6. AbortError (media request interrupted)
  if (name === 'AbortError') {
    return {
      status: 'not-granted',
      errorCode: 'aborted',
      errorName: name,
      message:
        'Media capture was interrupted before the camera or microphone finished starting.',
      hint: 'Keep PULSE in the foreground while starting the call and tap Retry.',
      recoverableWithAudioOnly: requestedVideo,
      recoverableWithRelaxedConstraints: false,
    };
  }

  return {
    status: 'not-granted',
    errorCode: 'unknown',
    errorName: name || 'UnknownMediaError',
    message: msg || 'Unable to access camera or microphone. Check browser and OS privacy settings.',
    hint: 'Verify permissions in your browser site settings and retry.',
    recoverableWithAudioOnly: requestedVideo,
    recoverableWithRelaxedConstraints: false,
  };
}

export function formatCallingError(error: unknown, fallbackMessage: string): string {
  if (error && typeof error === 'object' && 'name' in error) {
    const name = String((error as { name?: unknown }).name ?? '');
    if (
      name === 'NotAllowedError' ||
      name === 'PermissionDeniedError' ||
      name === 'NotFoundError' ||
      name === 'DevicesNotFoundError' ||
      name === 'NotReadableError' ||
      name === 'TrackStartError' ||
      name === 'OverconstrainedError' ||
      name === 'ConstraintNotSatisfiedError' ||
      name === 'SecurityError' ||
      name === 'AbortError'
    ) {
      return mapMediaError(error).message;
    }
  }

  if (error instanceof Error) {
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        if (parsed.error.includes('Missing or insufficient permissions')) {
          return 'Permission denied by Firestore security rules. Please verify your account or group membership.';
        }
        if (parsed.error.includes('Quota exceeded')) {
          return 'Free tier Firestore daily quota exceeded. Quota resets tomorrow.';
        }
        return parsed.error;
      }
    } catch {
      if (error.message) return error.message;
    }
  }

  const { message } = extractErrorDetails(error);
  return message || fallbackMessage;
}
