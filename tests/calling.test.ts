import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearCallDiagnostics,
  getCallDiagnostics,
  mapMediaError,
  recordCallDiagnostic,
} from '../src/lib/callingErrors.ts';
import {
  acquireCallMediaStream,
  detectBrowserCapabilities,
  requestCameraStream,
  requestMicrophoneStream,
  stopMediaStream,
} from '../src/lib/permissions.ts';
import {
  attachAndPlayMediaElement,
  attachRemoteTrackToStream,
  formatCallDuration,
  IceCandidateBuffer,
  isRingingCallFresh,
  mapRtcStateToUiCallState,
} from '../src/lib/webrtcCall.ts';

function withBrowserEnv(
  overrides: {
    isSecureContext?: boolean;
    hostname?: string;
    getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
    enumerateDevices?: () => Promise<Partial<MediaDeviceInfo>[]>;
  },
  fn: () => Promise<void>
): Promise<void> {
  const prevWindow = globalThis.window;
  const prevNavigator = globalThis.navigator;

  const mockWindow = {
    isSecureContext: overrides.isSecureContext ?? true,
    location: { hostname: overrides.hostname ?? 'pulse.app' },
  };

  const mockNavigator = {
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    mediaDevices:
      overrides.getUserMedia || overrides.enumerateDevices
        ? {
            getUserMedia: overrides.getUserMedia,
            enumerateDevices: overrides.enumerateDevices,
          }
        : undefined,
  };

  Object.defineProperty(globalThis, 'window', {
    value: mockWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: mockNavigator,
    configurable: true,
    writable: true,
  });

  return fn().finally(() => {
    Object.defineProperty(globalThis, 'window', {
      value: prevWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: prevNavigator,
      configurable: true,
      writable: true,
    });
  });
}

function makeFakeStream(kinds: Array<'audio' | 'video'>): {
  stream: MediaStream;
  stoppedCount: () => number;
} {
  let stopped = 0;
  const tracks = kinds.map((kind, idx) => ({
    id: `${kind}-${idx}`,
    kind,
    enabled: true,
    stop: () => {
      stopped += 1;
    },
  }));
  const stream = {
    getTracks: () => tracks,
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
  } as unknown as MediaStream;

  return { stream, stoppedCount: () => stopped };
}

test('mapMediaError distinguishes all 6 DOMException error types cleanly', () => {
  const notAllowed = mapMediaError(
    { name: 'NotAllowedError', message: 'Permission denied' },
    { requestedVideo: true, requestedAudio: true }
  );
  assert.equal(notAllowed.status, 'denied');
  assert.equal(notAllowed.errorCode, 'denied');
  assert.equal(notAllowed.recoverableWithAudioOnly, true);

  const dismissed = mapMediaError({ name: 'NotAllowedError', message: 'Permission dismissed' });
  assert.equal(dismissed.status, 'not-granted');
  assert.equal(dismissed.errorCode, 'dismissed');

  const notFound = mapMediaError(
    { name: 'NotFoundError', message: 'Requested device not found' },
    { requestedVideo: true }
  );
  assert.equal(notFound.status, 'unsupported');
  assert.equal(notFound.errorCode, 'not-found');
  assert.equal(notFound.recoverableWithAudioOnly, true);

  const notReadable = mapMediaError({
    name: 'NotReadableError',
    message: 'Could not start video source',
  });
  assert.equal(notReadable.status, 'not-granted');
  assert.equal(notReadable.errorCode, 'in-use');

  const overconstrained = mapMediaError({
    name: 'OverconstrainedError',
    message: 'Constraint deviceId not satisfied',
  });
  assert.equal(overconstrained.status, 'not-granted');
  assert.equal(overconstrained.errorCode, 'overconstrained');
  assert.equal(overconstrained.recoverableWithRelaxedConstraints, true);

  const security = mapMediaError({
    name: 'SecurityError',
    message: 'Permission denied by feature policy',
  });
  assert.equal(security.status, 'unsupported');
  assert.equal(security.errorCode, 'security');

  const aborted = mapMediaError({
    name: 'AbortError',
    message: 'Starting video failed',
  });
  assert.equal(aborted.status, 'not-granted');
  assert.equal(aborted.errorCode, 'aborted');
});

test('requestMicrophoneStream handles granted, OverconstrainedError fallback, and NotAllowedError', async () => {
  clearCallDiagnostics();

  // 1. Overconstrained preferred deviceId automatically retries with { audio: true, video: false }
  const seenConstraints: MediaStreamConstraints[] = [];
  const fake = makeFakeStream(['audio']);

  await withBrowserEnv(
    {
      getUserMedia: async (constraints) => {
        seenConstraints.push(constraints);
        if (seenConstraints.length === 1) {
          throw Object.assign(new Error('Invalid deviceId'), { name: 'OverconstrainedError' });
        }
        return fake.stream;
      },
    },
    async () => {
      const res = await requestMicrophoneStream('stale-android-device-id');
      assert.equal(res.status, 'granted');
      assert.ok(res.stream);
      assert.equal(seenConstraints.length, 2);
      assert.deepEqual(seenConstraints[1], { audio: true, video: false });
      stopMediaStream(res.stream);
      assert.equal(fake.stoppedCount(), 1);
    }
  );

  // 2. Permission denied returns denied status and logs non-PII diagnostic
  await withBrowserEnv(
    {
      getUserMedia: async () => {
        throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
      },
    },
    async () => {
      const res = await requestMicrophoneStream();
      assert.equal(res.status, 'denied');
      assert.equal(res.errorCode, 'denied');
      assert.equal(res.stream, undefined);
      const diags = getCallDiagnostics();
      assert.ok(diags.some((d) => d.stage === 'media' && d.errorName === 'NotAllowedError'));
    }
  );
});

test('acquireCallMediaStream supports video calls, OverconstrainedError recovery, and audio fallback signaling', async () => {
  const seen: MediaStreamConstraints[] = [];
  const videoFake = makeFakeStream(['audio', 'video']);

  await withBrowserEnv(
    {
      getUserMedia: async (constraints) => {
        seen.push(constraints);
        if (seen.length === 1) {
          throw Object.assign(new Error('Exact device failed'), { name: 'OverconstrainedError' });
        }
        return videoFake.stream;
      },
    },
    async () => {
      const res = await acquireCallMediaStream({
        callType: 'video',
        preferredVideoId: 'expired-camera-id',
      });
      assert.equal(res.activeCallType, 'video');
      assert.ok(res.stream);
      assert.deepEqual(seen[1], { video: true, audio: true });
      stopMediaStream(res.stream);
    }
  );

  // Missing camera triggers canFallbackToAudio: true cleanly
  await withBrowserEnv(
    {
      getUserMedia: async () => {
        throw Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' });
      },
    },
    async () => {
      const res = await requestCameraStream({ includeAudio: true });
      assert.equal(res.status, 'unsupported');
      assert.equal(res.errorCode, 'not-found');
      assert.equal(res.canFallbackToAudio, true);
    }
  );
});

test('detectBrowserCapabilities does not falsely mark camera unsupported before permission on Android Chrome', async () => {
  await withBrowserEnv(
    {
      getUserMedia: async () => makeFakeStream(['audio', 'video']).stream,
      enumerateDevices: async () => [
        // Android Chrome before permission often returns a placeholder audioinput with empty deviceId/label
        { kind: 'audioinput', deviceId: '', label: '' },
      ],
    },
    async () => {
      const caps = await detectBrowserCapabilities();
      assert.equal(caps.supportsGetUserMedia, true);
      assert.equal(caps.hasMicHardware, null);
      assert.equal(caps.hasCameraHardware, null);
    }
  );
});

test('mapRtcStateToUiCallState never fakes connected before WebRTC connects and handles reconnect/failure', () => {
  assert.equal(
    mapRtcStateToUiCallState({
      connectionState: 'connecting',
      iceConnectionState: 'checking',
      currentState: 'connecting',
    }),
    'connecting'
  );
  assert.equal(
    mapRtcStateToUiCallState({
      connectionState: 'connected',
      iceConnectionState: 'connected',
      currentState: 'connecting',
    }),
    'connected'
  );
  assert.equal(
    mapRtcStateToUiCallState({
      connectionState: 'disconnected',
      iceConnectionState: 'disconnected',
      currentState: 'connected',
    }),
    'reconnecting'
  );
  assert.equal(
    mapRtcStateToUiCallState({
      connectionState: 'failed',
      iceConnectionState: 'failed',
      currentState: 'connecting',
    }),
    'failed'
  );
});

test('IceCandidateBuffer queues remote candidates until remote description is set, deduplicates, and flushes cleanly', async () => {
  const buffer = new IceCandidateBuffer();
  const applied: RTCIceCandidateInit[] = [];

  const mockPc = {
    addIceCandidate: async (cand: RTCIceCandidateInit) => {
      if (cand.candidate === 'bad-candidate') {
        throw new Error('Malformed ICE candidate');
      }
      applied.push(cand);
    },
  };

  assert.equal(buffer.hasProcessed('cand-1'), false);
  assert.equal(buffer.hasProcessed('cand-1'), true);

  const q1 = await buffer.addOrQueue(mockPc, { candidate: 'candidate:1', sdpMid: '0' });
  const q2 = await buffer.addOrQueue(mockPc, { candidate: 'bad-candidate', sdpMid: '0' });
  assert.equal(q1, 'queued');
  assert.equal(q2, 'queued');
  assert.equal(buffer.getPendingCount(), 2);
  assert.equal(applied.length, 0);

  buffer.markRemoteDescriptionReady();
  const flushedCount = await buffer.flush(mockPc);
  assert.equal(flushedCount, 1);
  assert.equal(applied.length, 1);
  assert.equal(buffer.getPendingCount(), 0);

  const direct = await buffer.addOrQueue(mockPc, { candidate: 'candidate:2', sdpMid: '0' });
  assert.equal(direct, 'added');
  assert.equal(applied.length, 2);

  buffer.reset();
  assert.equal(buffer.isRemoteDescriptionReady(), false);
  assert.equal(buffer.hasProcessed('cand-1'), false);
});

test('attachRemoteTrackToStream handles both stream-bundled and track-only events without duplicates', () => {
  const tracks: MediaStreamTrack[] = [];
  const fakeRemoteStream = {
    getTracks: () => tracks,
    addTrack: (t: MediaStreamTrack) => {
      tracks.push(t);
    },
  } as unknown as MediaStream;

  const audioTrack = { id: 'a1', kind: 'audio' } as MediaStreamTrack;
  const videoTrack = { id: 'v1', kind: 'video' } as MediaStreamTrack;

  const bundledStream = {
    getTracks: () => [audioTrack],
  } as unknown as MediaStream;

  assert.equal(
    attachRemoteTrackToStream(fakeRemoteStream, { streams: [bundledStream], track: audioTrack }),
    true
  );
  assert.equal(tracks.length, 1);

  // Track-only event (empty streams array, common on some Android WebRTC paths)
  assert.equal(
    attachRemoteTrackToStream(fakeRemoteStream, { streams: [], track: videoTrack }),
    true
  );
  assert.equal(tracks.length, 2);

  // Duplicate track ignored
  assert.equal(
    attachRemoteTrackToStream(fakeRemoteStream, { streams: [], track: videoTrack }),
    false
  );
  assert.equal(tracks.length, 2);
});

test('isRingingCallFresh rejects stale ringing calls older than 60s and non-ringing states', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    isRingingCallFresh(
      { status: 'ringing', createdAt: { toMillis: () => now - 15_000 } as never },
      now
    ),
    true
  );
  assert.equal(
    isRingingCallFresh(
      { status: 'ringing', createdAt: { toMillis: () => now - 90_000 } as never },
      now
    ),
    false
  );
  assert.equal(
    isRingingCallFresh(
      { status: 'ended', createdAt: { toMillis: () => now - 1_000 } as never },
      now
    ),
    false
  );
});

test('attachAndPlayMediaElement detects autoplay NotAllowedError and formatCallDuration formats cleanly', async () => {
  const fakeEl = {
    srcObject: null as unknown,
    muted: false,
    play: async () => {
      throw Object.assign(new Error('play() failed because the user did not interact'), {
        name: 'NotAllowedError',
      });
    },
  } as unknown as HTMLMediaElement;

  const fakeStream = makeFakeStream(['audio']).stream;
  const result = await attachAndPlayMediaElement(fakeEl, fakeStream, { muted: false });
  assert.equal(result.played, false);
  assert.equal(result.autoplayBlocked, true);
  assert.equal(formatCallDuration(125), '2:05');

  const diag = recordCallDiagnostic({ stage: 'cleanup', code: 'TEST_DONE', message: 'Cleanup ok' });
  assert.equal(diag.stage, 'cleanup');
});
