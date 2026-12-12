import { PublicUserProfile, UserProfile } from '../types/pulse';
import { normalizeUsername } from './validation';

export function buildDirectConversationId(uidA: string, uidB: string): string {
  const [first, second] = [uidA, uidB].sort();
  return `dm_${first}_${second}`;
}

export function buildMessageRequestId(fromUid: string, toUid: string): string {
  return `${fromUid}_${toUid}`;
}

export function sanitizePublicUserProfile(data: UserProfile): PublicUserProfile {
  return {
    uid: data.uid,
    pulseId: data.pulseId || '',
    username: data.username,
    normalizedUsername: data.normalizedUsername || normalizeUsername(data.username),
    displayName: data.displayName,
    bio: data.bio || '',
    avatarPreset: data.avatarPreset,
    ...(data.photoDataUrl ? { photoDataUrl: data.photoDataUrl } : {}),
    ...(data.photoURL ? { photoURL: data.photoURL } : {}),
    discoverableById: data.discoverableById !== false,
    discoverableByUsername: data.discoverableByUsername !== false,
    status: data.status,
    lastSeen: data.lastSeen,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}
