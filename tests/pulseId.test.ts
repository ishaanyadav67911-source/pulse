import assert from 'node:assert/strict';
import test from 'node:test';
import { Timestamp } from 'firebase/firestore';
import {
  buildDirectConversationId,
  buildMessageRequestId,
  sanitizePublicUserProfile,
} from '../src/lib/pulseIdentity';
import {
  generateRandomPulseId,
  normalizePulseId,
  normalizeUsername,
  validatePulseId,
  validateUsername,
} from '../src/lib/validation';
import { BLUEPRINT_PATTERNS, UserProfile } from '../src/types/pulse';

test('generateRandomPulseId produces valid PLS-XXXX-XXXX format and high uniqueness', () => {
  const seen = new Set<string>();
  const sampleSize = 5000;

  for (let i = 0; i < sampleSize; i += 1) {
    const id = generateRandomPulseId();
    assert.match(id, BLUEPRINT_PATTERNS.PULSE_ID, `Invalid PULSE ID format: ${id}`);
    assert.equal(id.length, 13);
    assert.equal(validatePulseId(id), null);
    seen.add(id);
  }

  // With 10^8 keyspace and 5000 samples, birthday-paradox expectation is ~0.125 collisions.
  assert.ok(
    seen.size >= sampleSize - 3,
    `Expected near-unique random IDs, got ${seen.size} unique out of ${sampleSize}`
  );
});

test('normalizePulseId and validatePulseId enforce strict PLS-XXXX-XXXX format', () => {
  assert.equal(normalizePulseId('  pls-8472-1936 '), 'PLS-8472-1936');
  assert.equal(validatePulseId('pls-8472-1936'), null);
  assert.equal(validatePulseId('PLS-0000-9999'), null);

  assert.notEqual(validatePulseId(''), null);
  assert.notEqual(validatePulseId('PLS-847-1936'), null);
  assert.notEqual(validatePulseId('PLS-8472-193A'), null);
  assert.notEqual(validatePulseId('USR-8472-1936'), null);
  assert.notEqual(validatePulseId('8472-1936'), null);
});

test('normalizeUsername and validateUsername enforce case-insensitive canonical handles', () => {
  assert.equal(normalizeUsername(' @Alex_99 '), 'alex_99');
  assert.equal(validateUsername('@Alex_99'), null);
  assert.notEqual(validateUsername('ab'), null);
  assert.notEqual(validateUsername('bad-handle!'), null);
});

test('sanitizePublicUserProfile strips private contact fields and defaults discovery flags safely', () => {
  const now = Timestamp.fromMillis(1_700_000_000_000);
  const unsafeInput = {
    uid: 'user_123',
    pulseId: 'PLS-4821-9034',
    username: 'Nova_Dev',
    displayName: 'Nova',
    bio: 'Building secure messaging',
    avatarPreset: 'violet' as const,
    status: 'online' as const,
    lastSeen: now,
    createdAt: now,
    updatedAt: now,
    // Simulated leaked PII properties that must never pass into public profile output
    email: 'secret@example.com',
    phoneNumber: '+15551234567',
    keepEmailPrivate: true,
    keepPhonePrivate: true,
  } as UserProfile & Record<string, unknown>;

  const sanitized = sanitizePublicUserProfile(unsafeInput);
  const record = sanitized as unknown as Record<string, unknown>;

  assert.equal(sanitized.uid, 'user_123');
  assert.equal(sanitized.pulseId, 'PLS-4821-9034');
  assert.equal(sanitized.normalizedUsername, 'nova_dev');
  assert.equal(sanitized.discoverableById, true);
  assert.equal(sanitized.discoverableByUsername, true);
  assert.equal('email' in record, false);
  assert.equal('phoneNumber' in record, false);
  assert.equal('keepEmailPrivate' in record, false);
  assert.equal('keepPhonePrivate' in record, false);
});

test('buildDirectConversationId and buildMessageRequestId are deterministic', () => {
  assert.equal(
    buildDirectConversationId('uid_b', 'uid_a'),
    buildDirectConversationId('uid_a', 'uid_b')
  );
  assert.equal(buildDirectConversationId('uid_b', 'uid_a'), 'dm_uid_a_uid_b');
  assert.equal(buildMessageRequestId('sender_1', 'recipient_2'), 'sender_1_recipient_2');
  assert.notEqual(
    buildMessageRequestId('sender_1', 'recipient_2'),
    buildMessageRequestId('recipient_2', 'sender_1')
  );
});
