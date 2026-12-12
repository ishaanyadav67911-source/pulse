import { BLUEPRINT_LIMITS, BLUEPRINT_PATTERNS } from '../types/pulse';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function normalizePulseId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function validatePulseId(raw: string): string | null {
  const clean = normalizePulseId(raw);
  if (!clean) {
    return 'Enter a PULSE ID (example: PLS-8472-1936).';
  }
  if (!BLUEPRINT_PATTERNS.PULSE_ID.test(clean)) {
    return 'PULSE ID must follow the format PLS-XXXX-XXXX using 8 digits.';
  }
  return null;
}

function randomFourDigits(): string {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Web Crypto secure random generator is unavailable.');
  }
  const buf = new Uint32Array(1);
  // Rejection sampling at 4_294_960_000 (largest multiple of 10_000 under 2^32) for zero modulo bias.
  const limit = 4_294_960_000;
  let value = limit;
  while (value >= limit) {
    cryptoObj.getRandomValues(buf);
    value = buf[0];
  }
  return String(value % 10000).padStart(4, '0');
}

export function generateRandomPulseId(): string {
  return `PLS-${randomFourDigits()}-${randomFourDigits()}`;
}

export function validateUsername(raw: string): string | null {
  const clean = normalizeUsername(raw);
  if (clean.length < BLUEPRINT_LIMITS.USERNAME_MIN) {
    return `Username must be at least ${BLUEPRINT_LIMITS.USERNAME_MIN} characters.`;
  }
  if (clean.length > BLUEPRINT_LIMITS.USERNAME_MAX) {
    return `Username must be at most ${BLUEPRINT_LIMITS.USERNAME_MAX} characters.`;
  }
  if (!BLUEPRINT_PATTERNS.USERNAME.test(clean)) {
    return 'Username may only contain lowercase letters, numbers, and underscores.';
  }
  return null;
}

export function validateDisplayName(raw: string): string | null {
  const clean = raw.trim();
  if (clean.length < BLUEPRINT_LIMITS.DISPLAY_NAME_MIN) {
    return 'Display name is required.';
  }
  if (clean.length > BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) {
    return `Display name must be at most ${BLUEPRINT_LIMITS.DISPLAY_NAME_MAX} characters.`;
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return 'Email address is required.';
  if (clean.length > BLUEPRINT_LIMITS.EMAIL_MAX) {
    return `Email must be at most ${BLUEPRINT_LIMITS.EMAIL_MAX} characters.`;
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(clean)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validatePassword(raw: string): string | null {
  if (!raw || raw.length < 6) {
    return 'Password must be at least 6 characters.';
  }
  if (raw.length > 128) {
    return 'Password is too long.';
  }
  return null;
}

export function validateGroupName(raw: string): string | null {
  const clean = raw.trim();
  if (clean.length < 1) return 'Group name is required.';
  if (clean.length > BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX) {
    return `Group name must be at most ${BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX} characters.`;
  }
  return null;
}

export function clampString(raw: string, maxLength: number): string {
  const trimmed = raw.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

export function clampMessageText(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.length > BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX
    ? trimmed.slice(0, BLUEPRINT_LIMITS.MESSAGE_TEXT_MAX)
    : trimmed;
}

export function formatAuthError(error: unknown): { message: string; isProviderDisabled?: boolean } {
  if (!error || typeof error !== 'object') {
    return { message: 'Authentication failed. Please try again.' };
  }
  const code = (error as { code?: string }).code || '';
  const msg = (error as { message?: string }).message || '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'Email/Password sign-in is not yet enabled in your Firebase project. Enable it in Firebase Console -> Authentication -> Sign-in method -> Email/Password.',
        isProviderDisabled: true,
      };
    case 'auth/email-already-in-use':
      return { message: 'An account with this email already exists. Try signing in instead.' };
    case 'auth/invalid-email':
      return { message: 'Please enter a valid email address.' };
    case 'auth/weak-password':
      return { message: 'Password must be at least 6 characters.' };
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return { message: 'Incorrect email or password.' };
    case 'auth/too-many-requests':
      return { message: 'Too many attempts. Please wait a moment and try again.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Sign-in popup was closed before completing.' };
    case 'auth/network-request-failed':
      return { message: 'Network error. Check your connection and try again.' };
    default:
      return { message: msg || 'Authentication error. Please try again.' };
  }
}
