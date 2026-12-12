import { CallSession } from '../types/pulse';
import { recordCallDiagnostic } from './callingErrors';

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 4,
};

export const STALE_RINGING_MAX_AGE_MS = 60_000;
export const RING_TIMEOUT_MS = 45_000;
export const RECONNECT_GRACE_MS = 12_000;

export type UiCallState =
  | 'idle'
  | 'ringing-out'
  | 'ringing-in'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'failed';

export function isRingingCallFresh(
  call: Pick<CallSession, 'status' | 'createdAt'>,
  nowMs = Date.now(),
  maxAgeMs = STALE_RINGING_MAX_AGE_MS
): boolean {
  if (call.status !== 'ringing') return false;
  const createdMs = call.createdAt?.toMillis?.();
  if (typeof createdMs !== 'number' || Number.isNaN(createdMs) || createdMs <= 0) {
    // Newly created serverTimestamp snapshots may briefly resolve client-side before server roundtrip.
    return true;
  }
  return nowMs - createdMs <= maxAgeMs;
}

export function mapRtcStateToUiCallState(params: {
  connectionState?: RTCPeerConnectionState;
  iceConnectionState?: RTCIceConnectionState;
  currentState: UiCallState;
}): UiCallState {
  const { connectionState, iceConnectionState, currentState } = params;

  if (connectionState === 'failed' || iceConnectionState === 'failed') {
    return 'failed';
  }

  if (connectionState === 'connected') {
    return 'connected';
  }

  if (
    iceConnectionState === 'connected' ||
    iceConnectionState === 'completed'
  ) {
    // Only mark connected when RTCPeerConnection isn't reporting failed/closed/disconnected
    if (!connectionState || connectionState === 'connecting' || connectionState === 'new') {
      return 'connected';
    }
  }

  if (connectionState === 'disconnected' || iceConnectionState === 'disconnected') {
    if (currentState === 'connected' || currentState === 'reconnecting') {
      return 'reconnecting';
    }
  }

  if (connectionState === 'closed' || iceConnectionState === 'closed') {
    return currentState === 'idle' ? 'idle' : 'failed';
  }

  return currentState;
}

export function attachRemoteTrackToStream(
  remoteStream: MediaStream,
  ev: Pick<RTCTrackEvent, 'streams' | 'track'>
): boolean {
  let added = false;
  const existingIds = new Set(remoteStream.getTracks().map((t) => t.id));

  const streamTracks = ev.streams?.[0]?.getTracks?.() ?? [];
  for (const track of streamTracks) {
    if (!existingIds.has(track.id)) {
      remoteStream.addTrack(track);
      existingIds.add(track.id);
      added = true;
    }
  }

  if (ev.track && !existingIds.has(ev.track.id)) {
    remoteStream.addTrack(ev.track);
    added = true;
  }

  return added;
}

export class IceCandidateBuffer {
  private remoteDescriptionReady = false;
  private pending: RTCIceCandidateInit[] = [];
  private processedIds = new Set<string>();

  isRemoteDescriptionReady(): boolean {
    return this.remoteDescriptionReady;
  }

  getPendingCount(): number {
    return this.pending.length;
  }

  markRemoteDescriptionReady(): void {
    this.remoteDescriptionReady = true;
  }

  reset(): void {
    this.remoteDescriptionReady = false;
    this.pending = [];
    this.processedIds.clear();
  }

  hasProcessed(docId: string): boolean {
    if (this.processedIds.has(docId)) return true;
    this.processedIds.add(docId);
    return false;
  }

  async addOrQueue(
    pc: Pick<RTCPeerConnection, 'addIceCandidate'> | null,
    candidateInit: RTCIceCandidateInit
  ): Promise<'added' | 'queued' | 'failed'> {
    if (!pc || !this.remoteDescriptionReady) {
      this.pending.push(candidateInit);
      return 'queued';
    }

    try {
      await pc.addIceCandidate(
        typeof RTCIceCandidate !== 'undefined'
          ? new RTCIceCandidate(candidateInit)
          : (candidateInit as unknown as RTCIceCandidate)
      );
      return 'added';
    } catch (err) {
      recordCallDiagnostic({
        stage: 'webrtc',
        code: 'ICE_ADD_FAILED',
        errorName: err instanceof Error ? err.name : undefined,
        message: 'Ignored incompatible or late remote ICE candidate.',
      });
      return 'failed';
    }
  }

  async flush(pc: Pick<RTCPeerConnection, 'addIceCandidate'>): Promise<number> {
    let applied = 0;
    while (this.pending.length > 0) {
      const next = this.pending.shift();
      if (!next) continue;
      try {
        await pc.addIceCandidate(
          typeof RTCIceCandidate !== 'undefined'
            ? new RTCIceCandidate(next)
            : (next as unknown as RTCIceCandidate)
        );
        applied += 1;
      } catch (err) {
        recordCallDiagnostic({
          stage: 'webrtc',
          code: 'ICE_FLUSH_FAILED',
          errorName: err instanceof Error ? err.name : undefined,
          message: 'Ignored incompatible buffered ICE candidate.',
        });
      }
    }
    return applied;
  }
}

export async function attachAndPlayMediaElement(
  el: HTMLMediaElement | null,
  stream: MediaStream | null,
  options: { muted?: boolean } = {}
): Promise<{ played: boolean; autoplayBlocked: boolean }> {
  if (!el) return { played: false, autoplayBlocked: false };

  if (el.srcObject !== stream) {
    el.srcObject = stream;
  }
  if (typeof options.muted === 'boolean') {
    el.muted = options.muted;
  }

  if (!stream) {
    return { played: false, autoplayBlocked: false };
  }

  try {
    const playResult = el.play();
    if (playResult && typeof playResult.then === 'function') {
      await playResult;
    }
    return { played: true, autoplayBlocked: false };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const autoplayBlocked = name === 'NotAllowedError';
    recordCallDiagnostic({
      stage: 'playback',
      code: autoplayBlocked ? 'AUTOPLAY_BLOCKED' : 'MEDIA_PLAY_ERROR',
      errorName: name || undefined,
      message: autoplayBlocked
        ? 'Browser blocked automatic remote media playback; user tap required.'
        : 'Media element playback failed.',
    });
    return { played: false, autoplayBlocked };
  }
}

export function formatCallDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
