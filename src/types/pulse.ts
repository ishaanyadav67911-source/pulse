import { Timestamp } from 'firebase/firestore';

export type AvatarPreset =
  | 'violet'
  | 'cyan'
  | 'obsidian'
  | 'emerald'
  | 'amber'
  | 'rose';

export type UserStatus = 'online' | 'away' | 'offline';
export type ConversationType = 'direct' | 'group';
export type MemberRole = 'admin' | 'member';
export type CommunityRole = 'admin' | 'moderator' | 'member';
export type ThemeMode = 'dark' | 'light';
export type LastSeenVisibility = 'everyone' | 'contacts' | 'nobody';
export type MessageKind = 'text' | 'voice' | 'file' | 'poll' | 'announcement' | 'encrypted';

export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  PULSE_ID_LENGTH: 13,
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 50,
  BIO_MAX: 160,
  EMAIL_MAX: 160,
  PHONE_MAX: 32,
  NICKNAME_MAX: 50,
  REQUEST_NOTE_MAX: 160,
  CONVERSATION_NAME_MAX: 60,
  CONVERSATION_DESC_MAX: 240,
  MESSAGE_TEXT_MAX: 4000,
  PREVIEW_TEXT_MAX: 240,
  REPLY_TEXT_MAX: 200,
  MAX_GROUP_MEMBERS: 50,
  MAX_REACTIONS: 30,
  MAX_REQUEST_ATTEMPTS: 3,
  MAX_SPARK_ATTACHMENT_BYTES: 360_000, // Safe under 1MB Firestore document limit after base64 overhead
  MAX_AVATAR_DATA_BYTES: 160_000,
} as const;

export const BLUEPRINT_PATTERNS = {
  ID: /^[a-zA-Z0-9_\-]+$/,
  USERNAME: /^[a-z0-9_]+$/,
  PULSE_ID: /^PLS-\d{4}-\d{4}$/,
} as const;

export interface UserProfile {
  uid: string;
  pulseId?: string;
  username: string;
  normalizedUsername?: string;
  displayName: string;
  bio: string;
  avatarPreset: AvatarPreset;
  photoDataUrl?: string;
  photoURL?: string;
  discoverableById?: boolean;
  discoverableByUsername?: boolean;
  status: UserStatus;
  lastSeen: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PublicUserProfile {
  uid: string;
  pulseId: string;
  username: string;
  normalizedUsername: string;
  displayName: string;
  bio: string;
  avatarPreset: AvatarPreset;
  photoDataUrl?: string;
  photoURL?: string;
  discoverableById: boolean;
  discoverableByUsername: boolean;
  status: UserStatus;
  lastSeen: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PulseIdClaim {
  uid: string;
  createdAt: Timestamp;
}

export interface UserKey {
  uid: string;
  publicKeyJwk: string;
  algorithm: 'ECDH-P256';
  updatedAt: Timestamp;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phoneNumber?: string;
  keepEmailPrivate?: boolean;
  keepPhonePrivate?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserSettings {
  uid: string;
  readReceipts: boolean;
  typingIndicators: boolean;
  showOnlineStatus: boolean;
  enterToSend: boolean;
  compactMode: boolean;
  theme?: ThemeMode;
  lastSeenVisibility?: LastSeenVisibility;
  soundEnabled?: boolean;
  browserNotifications?: boolean;
  e2eeEnabled?: boolean;
  discoverableById?: boolean;
  discoverableByUsername?: boolean;
  keepEmailPrivate?: boolean;
  keepPhonePrivate?: boolean;
  updatedAt: Timestamp;
}

export type MessageRequestStatus = 'pending' | 'accepted' | 'declined';

export interface MessageRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  fromUsername: string;
  fromPulseId: string;
  fromAvatar: AvatarPreset;
  toName: string;
  toUsername: string;
  toPulseId: string;
  toAvatar: AvatarPreset;
  status: MessageRequestStatus;
  note: string;
  attemptCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  respondedAt?: Timestamp | null;
}

export interface Contact {
  ownerUid: string;
  uid: string;
  username: string;
  displayName: string;
  nickname: string;
  avatarPreset: AvatarPreset;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface BlockedUser {
  ownerUid: string;
  blockedUid: string;
  username: string;
  displayName: string;
  reason: string;
  createdAt: Timestamp;
}

export interface AbuseReport {
  id: string;
  reporterId: string;
  targetUid: string;
  conversationId: string;
  reason: string;
  details: string;
  createdAt: Timestamp;
}

export interface UserConversation {
  conversationId: string;
  userId: string;
  type: ConversationType;
  title: string;
  subtitle: string;
  peerUid: string;
  avatarPreset: AvatarPreset;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageSenderName: string;
  lastMessageAt: Timestamp;
  unreadCount: number;
  pinned: boolean;
  muted: boolean;
  archived?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  name: string;
  description: string;
  avatarPreset: AvatarPreset;
  createdBy: string;
  directKey: string;
  participantUids?: string[];
  memberCount: number;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageSenderName: string;
  lastMessageAt: Timestamp;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  pinnedMessageSender?: string;
  communityId?: string;
  inviteCode?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ConversationMember {
  uid: string;
  conversationId: string;
  role: MemberRole;
  displayName: string;
  username: string;
  avatarPreset: AvatarPreset;
  isTyping: boolean;
  typingAt: Timestamp;
  lastReadAt: Timestamp;
  joinedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MessageAttachment {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  durationSec?: number;
}

export interface MessagePoll {
  question: string;
  options: string[];
  votes: Record<string, number>;
  closed: boolean;
}

export interface EncryptedPayload {
  iv: string;
  ciphertext: string;
  alg: 'AES-GCM-256';
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  text: string;
  kind?: MessageKind;
  isEdited?: boolean;
  forwardedFrom?: string;
  replyToId: string;
  replyToSenderName: string;
  replyToText: string;
  isDeleted: boolean;
  reactions: Record<string, string>;
  attachment?: MessageAttachment;
  poll?: MessagePoll;
  encryption?: EncryptedPayload;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CallSession {
  id: string;
  conversationId: string;
  callerId: string;
  callerName: string;
  callerUsername: string;
  callerAvatar: AvatarPreset;
  calleeId: string;
  calleeName: string;
  calleeUsername: string;
  calleeAvatar: AvatarPreset;
  participants: string[];
  callType: 'voice' | 'video';
  status: 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed';
  offerSdp: string;
  answerSdp: string;
  durationSec: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CallCandidate {
  uid: string;
  candidateJson: string;
  createdAt: Timestamp;
}

export interface Community {
  id: string;
  name: string;
  description: string;
  avatarPreset: AvatarPreset;
  createdBy: string;
  memberCount: number;
  announcement: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CommunityMember {
  uid: string;
  communityId: string;
  role: CommunityRole;
  displayName: string;
  username: string;
  avatarPreset: AvatarPreset;
  joinedAt: Timestamp;
}

export interface CommunityChannel {
  id: string;
  communityId: string;
  conversationId: string;
  name: string;
  topic: string;
  isAnnouncement: boolean;
  createdBy: string;
  createdAt: Timestamp;
}

export interface StatusPost {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: AvatarPreset;
  kind: 'text' | 'image' | 'video';
  text: string;
  bgPreset: AvatarPreset;
  mediaDataUrl: string;
  visibility: 'contacts' | 'public';
  reactions: Record<string, string>;
  expiresAt: Timestamp;
  createdAt: Timestamp;
}

export interface NotificationItem {
  id: string;
  userId: string;
  senderId: string;
  type: 'message' | 'call_missed' | 'group_invite' | 'community' | 'status_reply' | 'reminder';
  title: string;
  body: string;
  targetId: string;
  read: boolean;
  createdAt: Timestamp;
}

export interface PersonalTask {
  id: string;
  userId: string;
  title: string;
  dueLabel: string;
  completed: boolean;
  sourceConversationId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type AppNavTab =
  | 'chats'
  | 'find'
  | 'calls'
  | 'status'
  | 'communities'
  | 'assistant'
  | 'contacts'
  | 'groups'
  | 'profile'
  | 'settings';
