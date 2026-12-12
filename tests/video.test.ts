import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareSparkAttachment } from '../src/lib/media.ts';
import { BLUEPRINT_LIMITS } from '../src/types/pulse.ts';
import {
  dataUrlToBlobUrl,
  extractVideoMetadata,
  formatVideoDuration,
  getVideoExtensionForMimeType,
  getVideoMetadata,
  isVideoAttachment,
  isVideoMimeType,
  normalizeVideoMimeType,
} from '../src/utils/videoUtils.ts';

test('formatVideoDuration formats seconds cleanly without showing false 0:00 for sub-second clips', () => {
  assert.equal(formatVideoDuration(0), '0:00');
  assert.equal(formatVideoDuration(-3), '0:00');
  assert.equal(formatVideoDuration(Number.NaN), '0:00');
  assert.equal(formatVideoDuration(0.4), '0:01');
  assert.equal(formatVideoDuration(5), '0:05');
  assert.equal(formatVideoDuration(65), '1:05');
  assert.equal(formatVideoDuration(3661), '1:01:01');
});

test('video MIME and attachment detection helpers handle codecs, extensions, and filenames', () => {
  assert.equal(isVideoMimeType('video/webm;codecs=vp8,opus'), true);
  assert.equal(isVideoMimeType('VIDEO/MP4'), true);
  assert.equal(isVideoMimeType('image/jpeg'), false);

  assert.equal(
    isVideoAttachment({ name: 'clip.webm', mimeType: 'application/octet-stream' }),
    true
  );
  assert.equal(
    isVideoAttachment({ name: 'clip.mp4', mimeType: 'video/mp4' }),
    true
  );
  assert.equal(
    isVideoAttachment({ name: 'notes.pdf', mimeType: 'application/pdf' }),
    false
  );

  assert.equal(normalizeVideoMimeType('', 'mobile_recording.mp4'), 'video/mp4');
  assert.equal(normalizeVideoMimeType('', 'camera.webm'), 'video/webm');
  assert.equal(getVideoExtensionForMimeType('video/mp4;codecs=h264,aac'), 'mp4');
  assert.equal(getVideoExtensionForMimeType('video/webm;codecs=vp8,opus'), 'webm');
});

test('dataUrlToBlobUrl converts base64 data URIs into revocable object URLs and passes http URLs through', () => {
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  let createdBlob: Blob | null = null;

  URL.createObjectURL = ((obj: Blob) => {
    createdBlob = obj;
    return 'blob:pulse-test/mock-video-1';
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;

  try {
    const dataUrl = `data:video/webm;base64,${Buffer.from('WEBM_HEADER_BYTES').toString('base64')}`;
    const res = dataUrlToBlobUrl(dataUrl);
    assert.equal(res.isObjectUrl, true);
    assert.equal(res.url, 'blob:pulse-test/mock-video-1');
    assert.equal(res.mimeType, 'video/webm');
    if (!createdBlob) {
      assert.fail('Expected createObjectURL to receive a Blob');
    }
    assert.equal((createdBlob as Blob).size, 'WEBM_HEADER_BYTES'.length);

    const external = dataUrlToBlobUrl('https://example.com/clip.mp4', 'video/mp4');
    assert.equal(external.isObjectUrl, false);
    assert.equal(external.url, 'https://example.com/clip.mp4');
  } finally {
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
  }
});

function withMockVideoDom(
  behavior: 'finite' | 'infinity_webm' | 'error',
  fn: () => Promise<void>
): Promise<void> {
  const prevDocument = globalThis.document;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  let revokedCount = 0;

  URL.createObjectURL = (() => 'blob:pulse-test/video-meta') as typeof URL.createObjectURL;
  URL.revokeObjectURL = (() => {
    revokedCount += 1;
  }) as typeof URL.revokeObjectURL;

  const fakeCanvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage: () => {},
    }),
    toDataURL: () => 'data:image/jpeg;base64,MOCKTHUMBNAIL',
  };

  const makeMockVideo = () => {
    let currentSrc = '';
    let currentDuration = behavior === 'finite' ? 6.2 : behavior === 'infinity_webm' ? Infinity : 0;
    let currentTimeVal = 0;
    let readyStateVal = 0;

    const el: Record<string, unknown> = {
      videoWidth: 640,
      videoHeight: 360,
      preload: '',
      muted: false,
      playsInline: false,
      crossOrigin: '',
      onloadedmetadata: null,
      ondurationchange: null,
      onloadeddata: null,
      onseeked: null,
      ontimeupdate: null,
      onerror: null,
      setAttribute: () => {},
      removeAttribute: () => {},
      pause: () => {},
      remove: () => {},
      load: () => {
        if (!currentSrc) return;
        queueMicrotask(() => {
          if (behavior === 'error') {
            el.error = { code: 4, message: 'MEDIA_ERR_SRC_NOT_SUPPORTED' };
            (el.onerror as (() => void) | null)?.();
            return;
          }
          readyStateVal = 2;
          (el.onloadedmetadata as (() => void) | null)?.();
        });
      },
      get duration() {
        return currentDuration;
      },
      get readyState() {
        return readyStateVal;
      },
      get src() {
        return currentSrc;
      },
      set src(val: string) {
        currentSrc = val;
      },
      get currentTime() {
        return currentTimeVal;
      },
      set currentTime(val: number) {
        currentTimeVal = val;
        queueMicrotask(() => {
          if (behavior === 'infinity_webm' && val >= 1e6) {
            currentDuration = 8.4;
            (el.ondurationchange as (() => void) | null)?.();
            return;
          }
          (el.onseeked as (() => void) | null)?.();
        });
      },
    };
    return el;
  };

  Object.defineProperty(globalThis, 'document', {
    value: {
      createElement: (tag: string) => {
        if (tag === 'video') return makeMockVideo();
        if (tag === 'canvas') return fakeCanvas;
        return {};
      },
    },
    configurable: true,
    writable: true,
  });

  return fn().finally(() => {
    Object.defineProperty(globalThis, 'document', {
      value: prevDocument,
      configurable: true,
      writable: true,
    });
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
    assert.ok(revokedCount >= 1, 'Expected temporary object URL to be revoked cleanly');
  });
}

test('getVideoMetadata resolves finite duration and thumbnail cleanly', async () => {
  const sampleDataUrl = `data:video/webm;base64,${Buffer.from('TEST_VIDEO').toString('base64')}`;
  await withMockVideoDom('finite', async () => {
    const meta = await getVideoMetadata(sampleDataUrl);
    assert.equal(meta.duration, 6);
    assert.equal(meta.thumbnail, 'data:image/jpeg;base64,MOCKTHUMBNAIL');

    const wrapped = await extractVideoMetadata(sampleDataUrl);
    assert.equal(wrapped.duration, 6);
    assert.equal(wrapped.thumbnailUrl, 'data:image/jpeg;base64,MOCKTHUMBNAIL');
  });
});

test('getVideoMetadata recovers true finite duration when MediaRecorder WebM reports Infinity', async () => {
  const sampleDataUrl = `data:video/webm;base64,${Buffer.from('WEBM_INF').toString('base64')}`;
  await withMockVideoDom('infinity_webm', async () => {
    const meta = await getVideoMetadata(sampleDataUrl);
    assert.equal(meta.duration, 8);
    assert.equal(meta.thumbnail, 'data:image/jpeg;base64,MOCKTHUMBNAIL');
  });
});

test('getVideoMetadata handles media decode errors gracefully without hanging or throwing', async () => {
  const sampleDataUrl = `data:video/webm;base64,${Buffer.from('BAD_DATA').toString('base64')}`;
  await withMockVideoDom('error', async () => {
    const meta = await getVideoMetadata(sampleDataUrl);
    assert.equal(meta.duration, 0);
    assert.equal(meta.thumbnail, null);
  });
});

test('prepareSparkAttachment validates empty/oversized videos and preserves finite durationSec', async () => {
  const emptyFile = new File([], 'empty.webm', { type: 'video/webm' });
  await assert.rejects(() => prepareSparkAttachment(emptyFile), /empty/i);

  const oversizedBytes = new Uint8Array(BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES + 1024);
  const bigFile = new File([oversizedBytes], 'too-big.webm', { type: 'video/webm' });
  await assert.rejects(() => prepareSparkAttachment(bigFile), /Spark-plan/);

  const validBytes = new Uint8Array(2048).fill(65);
  const validFile = new File([validBytes], 'clip.webm', { type: 'video/webm' });
  const preparedWithDuration = await prepareSparkAttachment(validFile, { durationSec: 4.6 });
  assert.equal(preparedWithDuration.durationSec, 5);
  assert.equal(preparedWithDuration.mimeType, 'video/webm');
  assert.ok(preparedWithDuration.dataUrl.startsWith('data:video/webm;base64,'));

  const preparedNoDuration = await prepareSparkAttachment(validFile);
  assert.equal('durationSec' in preparedNoDuration, false);
});
