import assert from 'node:assert/strict';
import test from 'node:test';
import {
  derivePermissionStatus,
  mapMediaError,
  PERMISSION_STATUS_LABELS,
  stopMediaStream,
} from '../src/lib/permissions.ts';

test('derivePermissionStatus resolves all 5 UI permission states accurately', () => {
  assert.equal(
    derivePermissionStatus({
      supported: false,
      browserState: 'prompt',
      wasPreviouslyAsked: false,
    }),
    'unsupported'
  );
  assert.equal(
    derivePermissionStatus({
      supported: true,
      browserState: 'prompt',
      wasPreviouslyAsked: false,
      hardwarePresent: false,
    }),
    'unsupported'
  );
  assert.equal(
    derivePermissionStatus({
      supported: true,
      browserState: 'granted',
      wasPreviouslyAsked: false,
    }),
    'granted'
  );
  assert.equal(
    derivePermissionStatus({
      supported: true,
      browserState: 'denied',
      wasPreviouslyAsked: true,
    }),
    'denied'
  );
  assert.equal(
    derivePermissionStatus({
      supported: true,
      browserState: 'prompt',
      wasPreviouslyAsked: false,
    }),
    'not-requested'
  );
  assert.equal(
    derivePermissionStatus({
      supported: true,
      browserState: 'prompt',
      wasPreviouslyAsked: true,
    }),
    'not-granted'
  );
  assert.equal(PERMISSION_STATUS_LABELS['not-requested'], 'Not yet requested');
  assert.equal(PERMISSION_STATUS_LABELS['not-granted'], 'Not granted');
});

test('mapMediaError distinguishes blocked, dismissed, missing hardware, and busy hardware errors', () => {
  const blocked = mapMediaError({ name: 'NotAllowedError', message: 'Permission denied' });
  assert.equal(blocked.status, 'denied');
  assert.equal(blocked.errorCode, 'denied');

  const dismissed = mapMediaError({ name: 'NotAllowedError', message: 'Permission dismissed' });
  assert.equal(dismissed.status, 'not-granted');
  assert.equal(dismissed.errorCode, 'dismissed');

  const notFound = mapMediaError({ name: 'NotFoundError', message: 'Requested device not found' });
  assert.equal(notFound.status, 'unsupported');
  assert.equal(notFound.errorCode, 'not-found');

  const busy = mapMediaError({ name: 'NotReadableError', message: 'Could not start video source' });
  assert.equal(busy.status, 'not-granted');
  assert.equal(busy.errorCode, 'in-use');
});

test('stopMediaStream stops every track cleanly without throwing on null/partial tracks', () => {
  let stopped = 0;
  const mockStream = {
    getTracks: () => [
      { stop: () => { stopped += 1; } },
      { stop: () => { throw new Error('already stopped'); } },
      { stop: () => { stopped += 1; } },
    ],
  } as unknown as MediaStream;

  stopMediaStream(null);
  stopMediaStream(undefined);
  stopMediaStream(mockStream);
  assert.equal(stopped, 2);
});
