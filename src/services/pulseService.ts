import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { recordCallDiagnostic } from '../lib/callingErrors';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildDirectConversationId,
  buildMessageRequestId,
  sanitizePublicUserProfile,
} from '../lib/pulseIdentity';
import {
  clampMessageText,
  clampString,
  generateRandomPulseId,
  normalizePulseId,
  normalizeUsername,
  validatePulseId,
} from '../lib/validation';
import {
  AvatarPreset,
  BLUEPRINT_LIMITS,
  BLUEPRINT_PATTERNS,
  CommunityRole,
  ConversationMember,
  MemberRole,
  Message,
  MessageAttachment,
  MessageKind,
  MessageRequest,
  PublicUserProfile,
  UserConversation,
  UserProfile,
  UserSettings,
  UserStatus,
} from '../types/pulse';

export { buildDirectConversationId, buildMessageRequestId, sanitizePublicUserProfile };

const PULSE_ID_COLLISION_ERROR = 'PULSE_ID_COLLISION';
const MAX_PULSE_ID_ATTEMPTS = 12;
const REQUEST_COOLDOWN_MS = 5 * 60 * 1000;

export async function isUsernameAvailable(rawUsername: string): Promise<boolean> {
  const username = normalizeUsername(rawUsername);
  const path = `usernames/${username}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', username));
    return !snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function findUserByUsername(
  rawUsername: string,
  currentUid?: string
): Promise<PublicUserProfile | null> {
  const username = normalizeUsername(rawUsername);
  if (!username) return null;
  const claimPath = `usernames/${username}`;
  try {
    const claimSnap = await getDoc(doc(db, 'usernames', username));
    if (!claimSnap.exists()) return null;
    const { uid } = claimSnap.data() as { uid: string };
    const userPath = `users/${uid}`;
    try {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (!userSnap.exists()) return null;
      const userData = userSnap.data() as UserProfile;
      if (uid !== currentUid && userData.discoverableByUsername === false) {
        return null;
      }
      if (currentUid && uid !== currentUid) {
        const blockedSnap = await getDoc(doc(db, 'users', currentUid, 'blocked', uid));
        if (blockedSnap.exists()) return null;
      }
      return sanitizePublicUserProfile(userData);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') return null;
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied') return null;
    handleFirestoreError(error, OperationType.GET, claimPath);
  }
}

export async function findUserByPulseId(
  rawPulseId: string,
  currentUid?: string
): Promise<PublicUserProfile | null> {
  const cleanId = normalizePulseId(rawPulseId);
  const validationErr = validatePulseId(cleanId);
  if (validationErr) {
    throw new Error(validationErr);
  }

  const claimPath = `pulseIds/${cleanId}`;
  try {
    const claimSnap = await getDoc(doc(db, 'pulseIds', cleanId));
    if (!claimSnap.exists()) return null;
    const { uid } = claimSnap.data() as { uid: string };
    const userPath = `users/${uid}`;
    try {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (!userSnap.exists()) return null;
      const userData = userSnap.data() as UserProfile;
      if (uid !== currentUid && userData.discoverableById === false) {
        return null;
      }
      if (currentUid && uid !== currentUid) {
        const blockedSnap = await getDoc(doc(db, 'users', currentUid, 'blocked', uid));
        if (blockedSnap.exists()) return null;
      }
      return sanitizePublicUserProfile(userData);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') return null;
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'permission-denied') return null;
    handleFirestoreError(error, OperationType.GET, claimPath);
  }
}

export async function createInitialUserProfile(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  bio: string;
  avatarPreset: AvatarPreset;
  photoURL?: string;
}): Promise<string> {
  const username = normalizeUsername(params.username);
  const displayName = clampString(params.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
  const bio = clampString(params.bio, BLUEPRINT_LIMITS.BIO_MAX);
  const email = clampString(params.email, BLUEPRINT_LIMITS.EMAIL_MAX);
  const safePhotoUrl = params.photoURL ? clampString(params.photoURL, 512) : undefined;

  for (let attempt = 0; attempt < MAX_PULSE_ID_ATTEMPTS; attempt += 1) {
    const candidatePulseId = generateRandomPulseId();
    try {
      await runTransaction(db, async (tx) => {
        const usernameRef = doc(db, 'usernames', username);
        const pulseIdRef = doc(db, 'pulseIds', candidatePulseId);
        const userRef = doc(db, 'users', params.uid);

        const [usernameSnap, pulseIdSnap, userSnap] = await Promise.all([
          tx.get(usernameRef),
          tx.get(pulseIdRef),
          tx.get(userRef),
        ]);

        if (userSnap.exists()) {
          return;
        }
        if (usernameSnap.exists()) {
          throw new Error('That @username is already claimed. Choose another.');
        }
        if (pulseIdSnap.exists()) {
          throw new Error(PULSE_ID_COLLISION_ERROR);
        }

        tx.set(pulseIdRef, {
          uid: params.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(usernameRef, {
          uid: params.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(userRef, {
          uid: params.uid,
          pulseId: candidatePulseId,
          username,
          normalizedUsername: username,
          displayName,
          bio,
          avatarPreset: params.avatarPreset,
          ...(safePhotoUrl ? { photoURL: safePhotoUrl } : {}),
          discoverableById: true,
          discoverableByUsername: true,
          status: 'online' satisfies UserStatus,
          lastSeen: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'users', params.uid, 'private', 'info'), {
          uid: params.uid,
          email,
          phoneNumber: '',
          keepEmailPrivate: true,
          keepPhonePrivate: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'users', params.uid, 'private', 'settings'), {
          uid: params.uid,
          readReceipts: true,
          typingIndicators: true,
          showOnlineStatus: true,
          enterToSend: true,
          compactMode: false,
          theme: 'dark',
          lastSeenVisibility: 'everyone',
          soundEnabled: true,
          browserNotifications: false,
          e2eeEnabled: true,
          discoverableById: true,
          discoverableByUsername: true,
          keepEmailPrivate: true,
          keepPhonePrivate: true,
          updatedAt: serverTimestamp(),
        });
      });
      return candidatePulseId;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const code = (error as { code?: string })?.code;
      if (msg === PULSE_ID_COLLISION_ERROR || code === 'permission-denied') {
        if (msg === PULSE_ID_COLLISION_ERROR && attempt < MAX_PULSE_ID_ATTEMPTS - 1) {
          continue;
        }
      }
      if (msg.includes('already claimed')) {
        throw error;
      }
      if (attempt === MAX_PULSE_ID_ATTEMPTS - 1 || msg !== PULSE_ID_COLLISION_ERROR) {
        handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
      }
    }
  }
  throw new Error('Unable to allocate a unique PULSE ID after multiple attempts.');
}

export async function ensureUserPulseId(uid: string): Promise<string | null> {
  for (let attempt = 0; attempt < MAX_PULSE_ID_ATTEMPTS; attempt += 1) {
    const candidatePulseId = generateRandomPulseId();
    try {
      const assigned = await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', uid);
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) return null;

        const existing = userSnap.data() as UserProfile;
        if (existing.pulseId && BLUEPRINT_PATTERNS.PULSE_ID.test(existing.pulseId)) {
          return existing.pulseId;
        }

        const pulseIdRef = doc(db, 'pulseIds', candidatePulseId);
        const pulseIdSnap = await tx.get(pulseIdRef);
        if (pulseIdSnap.exists()) {
          throw new Error(PULSE_ID_COLLISION_ERROR);
        }

        tx.set(pulseIdRef, {
          uid,
          createdAt: serverTimestamp(),
        });
        tx.update(userRef, {
          pulseId: candidatePulseId,
          normalizedUsername: normalizeUsername(existing.username),
          discoverableById: existing.discoverableById ?? true,
          discoverableByUsername: existing.discoverableByUsername ?? true,
          updatedAt: serverTimestamp(),
        });
        return candidatePulseId;
      });
      return assigned;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg === PULSE_ID_COLLISION_ERROR && attempt < MAX_PULSE_ID_ATTEMPTS - 1) {
        continue;
      }
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }
  return null;
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    bio: string;
    avatarPreset: AvatarPreset;
    status: UserStatus;
    photoDataUrl?: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    displayName: clampString(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    bio: clampString(updates.bio, BLUEPRINT_LIMITS.BIO_MAX),
    avatarPreset: updates.avatarPreset,
    status: updates.status,
    lastSeen: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.photoDataUrl === 'string') {
    payload.photoDataUrl = updates.photoDataUrl;
  }
  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function publishIdentityPublicKey(uid: string, publicKeyJwk: string): Promise<void> {
  const path = `users/${uid}/keys/identity`;
  try {
    await setDoc(doc(db, 'users', uid, 'keys', 'identity'), {
      uid,
      publicKeyJwk,
      algorithm: 'ECDH-P256',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPeerPublicKey(peerUid: string): Promise<string | null> {
  const path = `users/${peerUid}/keys/identity`;
  try {
    const snap = await getDoc(doc(db, 'users', peerUid, 'keys', 'identity'));
    if (!snap.exists()) return null;
    return (snap.data() as { publicKeyJwk?: string }).publicKeyJwk || null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function changeUsername(
  uid: string,
  oldUsername: string,
  rawNewUsername: string
): Promise<void> {
  const newUsername = normalizeUsername(rawNewUsername);
  const cleanOld = normalizeUsername(oldUsername);
  if (newUsername === cleanOld) return;

  const available = await isUsernameAvailable(newUsername);
  if (!available) {
    throw new Error('That username is already taken.');
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'usernames', newUsername), {
    uid,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid), {
    username: newUsername,
    normalizedUsername: newUsername,
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'usernames', cleanOld));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `usernames/${newUsername}`);
  }
}

export async function updatePresenceStatus(uid: string, status: UserStatus): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      status,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserSettings(
  uid: string,
  settings: Omit<UserSettings, 'uid' | 'updatedAt'>
): Promise<void> {
  const path = `users/${uid}/private/settings`;
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid, 'private', 'settings'), {
    ...settings,
    updatedAt: serverTimestamp(),
  });

  if (
    typeof settings.discoverableById === 'boolean' ||
    typeof settings.discoverableByUsername === 'boolean'
  ) {
    const publicPatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof settings.discoverableById === 'boolean') {
      publicPatch.discoverableById = settings.discoverableById;
    }
    if (typeof settings.discoverableByUsername === 'boolean') {
      publicPatch.discoverableByUsername = settings.discoverableByUsername;
    }
    batch.update(doc(db, 'users', uid), publicPatch);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePrivateContactInfo(
  uid: string,
  updates: {
    phoneNumber?: string;
    keepEmailPrivate?: boolean;
    keepPhonePrivate?: boolean;
  }
): Promise<void> {
  const path = `users/${uid}/private/info`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.phoneNumber === 'string') {
    payload.phoneNumber = clampString(updates.phoneNumber, BLUEPRINT_LIMITS.PHONE_MAX);
  }
  if (typeof updates.keepEmailPrivate === 'boolean') {
    payload.keepEmailPrivate = updates.keepEmailPrivate;
  }
  if (typeof updates.keepPhonePrivate === 'boolean') {
    payload.keepPhonePrivate = updates.keepPhonePrivate;
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addContact(
  ownerUid: string,
  peer: UserProfile,
  nickname = ''
): Promise<void> {
  const path = `users/${ownerUid}/contacts/${peer.uid}`;
  try {
    await setDoc(doc(db, 'users', ownerUid, 'contacts', peer.uid), {
      ownerUid,
      uid: peer.uid,
      username: peer.username,
      displayName: clampString(peer.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      nickname: clampString(nickname, BLUEPRINT_LIMITS.NICKNAME_MAX),
      avatarPreset: peer.avatarPreset,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateContactNickname(
  ownerUid: string,
  contactUid: string,
  nickname: string
): Promise<void> {
  const path = `users/${ownerUid}/contacts/${contactUid}`;
  try {
    await updateDoc(doc(db, 'users', ownerUid, 'contacts', contactUid), {
      nickname: clampString(nickname, BLUEPRINT_LIMITS.NICKNAME_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeContact(ownerUid: string, contactUid: string): Promise<void> {
  const path = `users/${ownerUid}/contacts/${contactUid}`;
  try {
    await deleteDoc(doc(db, 'users', ownerUid, 'contacts', contactUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function blockUser(params: {
  ownerUid: string;
  peerUid: string;
  username: string;
  displayName: string;
  reason?: string;
}): Promise<void> {
  const path = `users/${params.ownerUid}/blocked/${params.peerUid}`;
  try {
    await setDoc(doc(db, 'users', params.ownerUid, 'blocked', params.peerUid), {
      ownerUid: params.ownerUid,
      blockedUid: params.peerUid,
      username: normalizeUsername(params.username),
      displayName: clampString(params.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      reason: clampString(params.reason || 'Blocked by user', 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unblockUser(ownerUid: string, blockedUid: string): Promise<void> {
  const path = `users/${ownerUid}/blocked/${blockedUid}`;
  try {
    await deleteDoc(doc(db, 'users', ownerUid, 'blocked', blockedUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function submitAbuseReport(params: {
  reporterId: string;
  targetUid: string;
  conversationId: string;
  reason: string;
  details: string;
}): Promise<void> {
  const ref = doc(collection(db, 'reports'));
  try {
    await setDoc(ref, {
      id: ref.id,
      reporterId: params.reporterId,
      targetUid: params.targetUid,
      conversationId: params.conversationId,
      reason: clampString(params.reason, 80),
      details: clampString(params.details, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${ref.id}`);
  }
}

export async function deleteAccountData(uid: string, username: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'usernames', normalizeUsername(username)));
  batch.delete(doc(db, 'users', uid, 'private', 'info'));
  batch.delete(doc(db, 'users', uid, 'private', 'settings'));
  batch.delete(doc(db, 'users', uid, 'keys', 'identity'));
  batch.delete(doc(db, 'users', uid));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}

export async function startOrOpenDirectChat(
  currentUser: UserProfile,
  peer: UserProfile
): Promise<string> {
  const conversationId = buildDirectConversationId(currentUser.uid, peer.uid);
  const myInboxPath = `users/${currentUser.uid}/conversations/${conversationId}`;

  try {
    const existingInbox = await getDoc(doc(db, 'users', currentUser.uid, 'conversations', conversationId));
    if (existingInbox.exists()) {
      return conversationId;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, myInboxPath);
  }

  const directKey = [currentUser.uid, peer.uid].sort().join('_');
  const participantUids = [currentUser.uid, peer.uid].sort();
  const batch = writeBatch(db);

  batch.set(doc(db, 'conversations', conversationId), {
    id: conversationId,
    type: 'direct',
    name: '',
    description: '',
    avatarPreset: peer.avatarPreset,
    createdBy: currentUser.uid,
    directKey,
    participantUids,
    memberCount: 2,
    lastMessageText: '',
    lastMessageSenderId: '',
    lastMessageSenderName: '',
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', conversationId, 'members', currentUser.uid), {
    uid: currentUser.uid,
    conversationId,
    role: 'admin' satisfies MemberRole,
    displayName: currentUser.displayName,
    username: currentUser.username,
    avatarPreset: currentUser.avatarPreset,
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', conversationId, 'members', peer.uid), {
    uid: peer.uid,
    conversationId,
    role: 'member' satisfies MemberRole,
    displayName: peer.displayName,
    username: peer.username,
    avatarPreset: peer.avatarPreset,
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', currentUser.uid, 'conversations', conversationId), {
    conversationId,
    userId: currentUser.uid,
    type: 'direct',
    title: clampString(peer.displayName, BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX),
    subtitle: `@${peer.username}`,
    peerUid: peer.uid,
    avatarPreset: peer.avatarPreset,
    lastMessageText: '',
    lastMessageSenderId: '',
    lastMessageSenderName: '',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    pinned: false,
    muted: false,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', peer.uid, 'conversations', conversationId), {
    conversationId,
    userId: peer.uid,
    type: 'direct',
    title: clampString(currentUser.displayName, BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX),
    subtitle: `@${currentUser.username}`,
    peerUid: currentUser.uid,
    avatarPreset: currentUser.avatarPreset,
    lastMessageText: '',
    lastMessageSenderId: '',
    lastMessageSenderName: '',
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    pinned: false,
    muted: false,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${conversationId}`);
  }
}

export async function sendMessageRequest(params: {
  fromUser: UserProfile;
  toUser: PublicUserProfile;
  note?: string;
}): Promise<void> {
  const { fromUser, toUser } = params;
  if (fromUser.uid === toUser.uid) {
    throw new Error('You cannot send a message request to yourself.');
  }

  const blockedSnap = await getDoc(doc(db, 'users', fromUser.uid, 'blocked', toUser.uid));
  if (blockedSnap.exists()) {
    throw new Error('Unblock this user in Settings before sending a message request.');
  }

  const requestId = buildMessageRequestId(fromUser.uid, toUser.uid);
  const reverseId = buildMessageRequestId(toUser.uid, fromUser.uid);
  const reqRef = doc(db, 'messageRequests', requestId);
  const reverseRef = doc(db, 'messageRequests', reverseId);

  const [existingSnap, reverseSnap] = await Promise.all([getDoc(reqRef), getDoc(reverseRef)]);

  if (reverseSnap.exists()) {
    const rev = reverseSnap.data() as MessageRequest;
    if (rev.status === 'pending') {
      throw new Error(
        `${toUser.displayName} already sent you a pending message request. Open Incoming Requests to accept it.`
      );
    }
    if (rev.status === 'accepted') {
      throw new Error('You are already connected with this user.');
    }
  }

  const cleanNote = clampString(params.note || '', BLUEPRINT_LIMITS.REQUEST_NOTE_MAX);

  if (existingSnap.exists()) {
    const existing = existingSnap.data() as MessageRequest;
    if (existing.status === 'pending') {
      throw new Error('A message request to this user is already pending.');
    }
    if (existing.status === 'accepted') {
      throw new Error('Your message request was already accepted.');
    }
    if (existing.status === 'declined') {
      if ((existing.attemptCount || 1) >= BLUEPRINT_LIMITS.MAX_REQUEST_ATTEMPTS) {
        throw new Error('Maximum message request attempts reached for this user.');
      }
      const lastUpdatedMs = existing.updatedAt?.toMillis?.() ?? 0;
      const elapsedMs = Date.now() - lastUpdatedMs;
      if (lastUpdatedMs > 0 && elapsedMs < REQUEST_COOLDOWN_MS) {
        const waitMin = Math.ceil((REQUEST_COOLDOWN_MS - elapsedMs) / 60000);
        throw new Error(
          `Please wait about ${waitMin} minute${waitMin === 1 ? '' : 's'} before re-sending a declined request.`
        );
      }

      try {
        await updateDoc(reqRef, {
          status: 'pending',
          note: cleanNote,
          attemptCount: (existing.attemptCount || 1) + 1,
          respondedAt: null,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `messageRequests/${requestId}`);
      }
    }
  }

  try {
    await setDoc(reqRef, {
      id: requestId,
      fromUid: fromUser.uid,
      toUid: toUser.uid,
      fromName: clampString(fromUser.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      fromUsername: fromUser.username,
      fromPulseId: fromUser.pulseId || '',
      fromAvatar: fromUser.avatarPreset,
      toName: clampString(toUser.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      toUsername: toUser.username,
      toPulseId: toUser.pulseId || '',
      toAvatar: toUser.avatarPreset,
      status: 'pending',
      note: cleanNote,
      attemptCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      respondedAt: null,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `messageRequests/${requestId}`);
  }
}

export async function acceptMessageRequest(params: {
  request: MessageRequest;
  currentUser: UserProfile;
}): Promise<string> {
  const { request, currentUser } = params;
  if (request.toUid !== currentUser.uid) {
    throw new Error('Only the recipient can accept this message request.');
  }

  const conversationId = buildDirectConversationId(request.fromUid, request.toUid);
  const myInboxSnap = await getDoc(
    doc(db, 'users', currentUser.uid, 'conversations', conversationId)
  );

  const batch = writeBatch(db);
  batch.update(doc(db, 'messageRequests', request.id), {
    status: 'accepted',
    respondedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (!myInboxSnap.exists()) {
    const directKey = [request.fromUid, request.toUid].sort().join('_');
    const participantUids = [request.fromUid, request.toUid].sort();
    const preview = request.note
      ? clampString(`Request accepted: "${request.note}"`, BLUEPRINT_LIMITS.PREVIEW_TEXT_MAX)
      : 'Message request accepted';

    batch.set(doc(db, 'conversations', conversationId), {
      id: conversationId,
      type: 'direct',
      name: '',
      description: '',
      avatarPreset: request.fromAvatar,
      createdBy: currentUser.uid,
      directKey,
      participantUids,
      memberCount: 2,
      lastMessageText: preview,
      lastMessageSenderId: currentUser.uid,
      lastMessageSenderName: currentUser.displayName,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'conversations', conversationId, 'members', currentUser.uid), {
      uid: currentUser.uid,
      conversationId,
      role: 'admin' satisfies MemberRole,
      displayName: currentUser.displayName,
      username: currentUser.username,
      avatarPreset: currentUser.avatarPreset,
      isTyping: false,
      typingAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'conversations', conversationId, 'members', request.fromUid), {
      uid: request.fromUid,
      conversationId,
      role: 'member' satisfies MemberRole,
      displayName: request.fromName,
      username: request.fromUsername,
      avatarPreset: request.fromAvatar,
      isTyping: false,
      typingAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', currentUser.uid, 'conversations', conversationId), {
      conversationId,
      userId: currentUser.uid,
      type: 'direct',
      title: clampString(request.fromName, BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX),
      subtitle: `@${request.fromUsername}`,
      peerUid: request.fromUid,
      avatarPreset: request.fromAvatar,
      lastMessageText: preview,
      lastMessageSenderId: currentUser.uid,
      lastMessageSenderName: currentUser.displayName,
      lastMessageAt: serverTimestamp(),
      unreadCount: 0,
      pinned: false,
      muted: false,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', request.fromUid, 'conversations', conversationId), {
      conversationId,
      userId: request.fromUid,
      type: 'direct',
      title: clampString(currentUser.displayName, BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX),
      subtitle: `@${currentUser.username}`,
      peerUid: currentUser.uid,
      avatarPreset: currentUser.avatarPreset,
      lastMessageText: preview,
      lastMessageSenderId: currentUser.uid,
      lastMessageSenderName: currentUser.displayName,
      lastMessageAt: serverTimestamp(),
      unreadCount: 1,
      pinned: false,
      muted: false,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `messageRequests/${request.id}`);
  }
}

export async function declineMessageRequest(requestId: string): Promise<void> {
  const path = `messageRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'messageRequests', requestId), {
      status: 'declined',
      respondedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelMessageRequest(requestId: string): Promise<void> {
  const path = `messageRequests/${requestId}`;
  try {
    await deleteDoc(doc(db, 'messageRequests', requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createGroupChat(params: {
  creator: UserProfile;
  name: string;
  description: string;
  avatarPreset: AvatarPreset;
  members: Array<{ uid: string; displayName: string; username: string; avatarPreset: AvatarPreset }>;
  communityId?: string;
}): Promise<string> {
  const convRef = doc(collection(db, 'conversations'));
  const conversationId = convRef.id;
  const cleanName = clampString(params.name, BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX);
  const cleanDesc = clampString(params.description, BLUEPRINT_LIMITS.CONVERSATION_DESC_MAX);

  const uniquePeers = params.members
    .filter((m) => m.uid !== params.creator.uid)
    .slice(0, BLUEPRINT_LIMITS.MAX_GROUP_MEMBERS - 1);

  const memberCount = 1 + uniquePeers.length;
  const batch = writeBatch(db);

  batch.set(convRef, {
    id: conversationId,
    type: 'group',
    name: cleanName,
    description: cleanDesc,
    avatarPreset: params.avatarPreset,
    createdBy: params.creator.uid,
    directKey: '',
    memberCount,
    lastMessageText: `${params.creator.displayName} created "${cleanName}"`,
    lastMessageSenderId: params.creator.uid,
    lastMessageSenderName: params.creator.displayName,
    lastMessageAt: serverTimestamp(),
    communityId: params.communityId || '',
    inviteCode: Math.random().toString(36).slice(2, 10).toUpperCase(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', conversationId, 'members', params.creator.uid), {
    uid: params.creator.uid,
    conversationId,
    role: 'admin' satisfies MemberRole,
    displayName: params.creator.displayName,
    username: params.creator.username,
    avatarPreset: params.creator.avatarPreset,
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', params.creator.uid, 'conversations', conversationId), {
    conversationId,
    userId: params.creator.uid,
    type: 'group',
    title: cleanName,
    subtitle: cleanDesc || `${memberCount} members`,
    peerUid: '',
    avatarPreset: params.avatarPreset,
    lastMessageText: `${params.creator.displayName} created "${cleanName}"`,
    lastMessageSenderId: params.creator.uid,
    lastMessageSenderName: params.creator.displayName,
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    pinned: false,
    muted: false,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const peer of uniquePeers) {
    batch.set(doc(db, 'conversations', conversationId, 'members', peer.uid), {
      uid: peer.uid,
      conversationId,
      role: 'member' satisfies MemberRole,
      displayName: clampString(peer.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      username: normalizeUsername(peer.username),
      avatarPreset: peer.avatarPreset,
      isTyping: false,
      typingAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', peer.uid, 'conversations', conversationId), {
      conversationId,
      userId: peer.uid,
      type: 'group',
      title: cleanName,
      subtitle: cleanDesc || `${memberCount} members`,
      peerUid: '',
      avatarPreset: params.avatarPreset,
      lastMessageText: `${params.creator.displayName} created "${cleanName}"`,
      lastMessageSenderId: params.creator.uid,
      lastMessageSenderName: params.creator.displayName,
      lastMessageAt: serverTimestamp(),
      unreadCount: 1,
      pinned: false,
      muted: false,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${conversationId}`);
  }
}

export async function sendMessage(params: {
  conversationId: string;
  sender: UserProfile;
  text: string;
  members: ConversationMember[];
  replyTo?: Message | null;
  kind?: MessageKind;
  forwardedFrom?: string;
  attachment?: MessageAttachment;
  poll?: { question: string; options: string[] };
  encryption?: { iv: string; ciphertext: string; alg: 'AES-GCM-256' };
}): Promise<void> {
  const cleanText = clampMessageText(params.text);
  if (!cleanText && !params.attachment && !params.poll && !params.encryption) return;

  const msgRef = doc(collection(db, 'conversations', params.conversationId, 'messages'));
  const previewRaw = params.encryption
    ? 'Encrypted message'
    : params.poll
    ? `Poll: ${params.poll.question}`
    : params.kind === 'voice'
    ? 'Voice message'
    : params.attachment
    ? `Attachment: ${params.attachment.name}`
    : cleanText;
  const preview = clampString(previewRaw, BLUEPRINT_LIMITS.PREVIEW_TEXT_MAX);

  const msgPayload: Record<string, unknown> = {
    id: msgRef.id,
    conversationId: params.conversationId,
    senderId: params.sender.uid,
    senderName: params.sender.displayName,
    senderUsername: params.sender.username,
    text: params.encryption ? 'Encrypted message' : cleanText,
    kind: params.kind || (params.encryption ? 'encrypted' : 'text'),
    isEdited: false,
    replyToId: params.replyTo?.id || '',
    replyToSenderName: params.replyTo
      ? clampString(params.replyTo.senderName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX)
      : '',
    replyToText: params.replyTo
      ? clampString(
          params.replyTo.isDeleted ? 'This message was deleted' : params.replyTo.text,
          BLUEPRINT_LIMITS.REPLY_TEXT_MAX
        )
      : '',
    isDeleted: false,
    reactions: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.forwardedFrom) {
    msgPayload.forwardedFrom = clampString(params.forwardedFrom, 60);
  }
  if (params.attachment) {
    msgPayload.attachment = params.attachment;
  }
  if (params.poll) {
    msgPayload.poll = {
      question: clampString(params.poll.question, 140),
      options: params.poll.options.slice(0, 6).map((o) => clampString(o, 60)),
      votes: {},
      closed: false,
    };
  }
  if (params.encryption) {
    msgPayload.encryption = params.encryption;
  }

  const batch = writeBatch(db);
  batch.set(msgRef, msgPayload);

  batch.update(doc(db, 'conversations', params.conversationId), {
    lastMessageText: preview,
    lastMessageSenderId: params.sender.uid,
    lastMessageSenderName: params.sender.displayName,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'conversations', params.conversationId, 'members', params.sender.uid), {
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', params.sender.uid, 'conversations', params.conversationId), {
    lastMessageText: preview,
    lastMessageSenderId: params.sender.uid,
    lastMessageSenderName: params.sender.displayName,
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `conversations/${params.conversationId}/messages/${msgRef.id}`
    );
  }

  const otherMembers = params.members.filter((m) => m.uid !== params.sender.uid);
  await Promise.allSettled(
    otherMembers.map((member) =>
      updateDoc(doc(db, 'users', member.uid, 'conversations', params.conversationId), {
        lastMessageText: preview,
        lastMessageSenderId: params.sender.uid,
        lastMessageSenderName: params.sender.displayName,
        lastMessageAt: serverTimestamp(),
        unreadCount: increment(1),
        updatedAt: serverTimestamp(),
      })
    )
  );
}

export async function editMessageText(params: {
  conversationId: string;
  messageId: string;
  newText: string;
}): Promise<void> {
  const clean = clampMessageText(params.newText);
  if (!clean) return;
  const path = `conversations/${params.conversationId}/messages/${params.messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', params.conversationId, 'messages', params.messageId), {
      text: clean,
      isEdited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function pinMessageInConversation(params: {
  conversationId: string;
  messageId: string;
  text: string;
  senderName: string;
}): Promise<void> {
  const path = `conversations/${params.conversationId}`;
  try {
    await updateDoc(doc(db, 'conversations', params.conversationId), {
      pinnedMessageId: params.messageId,
      pinnedMessageText: clampString(params.text || 'Attachment', 200),
      pinnedMessageSender: clampString(params.senderName, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function unpinMessageInConversation(conversationId: string): Promise<void> {
  const path = `conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      pinnedMessageId: '',
      pinnedMessageText: '',
      pinnedMessageSender: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function voteInPoll(params: {
  conversationId: string;
  messageId: string;
  uid: string;
  optionIndex: number;
}): Promise<void> {
  const path = `conversations/${params.conversationId}/messages/${params.messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', params.conversationId, 'messages', params.messageId), {
      [`poll.votes.${params.uid}`]: params.optionIndex,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function softDeleteMessage(params: {
  conversationId: string;
  messageId: string;
  isLatestMessage: boolean;
  members: ConversationMember[];
}): Promise<void> {
  const path = `conversations/${params.conversationId}/messages/${params.messageId}`;
  const batch = writeBatch(db);

  batch.update(doc(db, 'conversations', params.conversationId, 'messages', params.messageId), {
    isDeleted: true,
    text: '',
    updatedAt: serverTimestamp(),
  });

  if (params.isLatestMessage) {
    batch.update(doc(db, 'conversations', params.conversationId), {
      lastMessageText: 'Message deleted',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (params.isLatestMessage) {
    await Promise.allSettled(
      params.members.map((member) =>
        updateDoc(doc(db, 'users', member.uid, 'conversations', params.conversationId), {
          lastMessageText: 'Message deleted',
          updatedAt: serverTimestamp(),
        })
      )
    );
  }
}

export async function toggleMessageReaction(params: {
  conversationId: string;
  messageId: string;
  uid: string;
  emoji: string;
  currentEmoji?: string;
}): Promise<void> {
  const path = `conversations/${params.conversationId}/messages/${params.messageId}`;
  try {
    if (params.currentEmoji === params.emoji) {
      await updateDoc(doc(db, 'conversations', params.conversationId, 'messages', params.messageId), {
        [`reactions.${params.uid}`]: deleteField(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'conversations', params.conversationId, 'messages', params.messageId), {
        [`reactions.${params.uid}`]: params.emoji,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setTypingStatus(
  conversationId: string,
  uid: string,
  isTyping: boolean
): Promise<void> {
  const path = `conversations/${conversationId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'members', uid), {
      isTyping,
      typingAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markConversationRead(
  conversationId: string,
  uid: string,
  updateWatermark = true
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid, 'conversations', conversationId), {
    unreadCount: 0,
    updatedAt: serverTimestamp(),
  });
  if (updateWatermark) {
    batch.update(doc(db, 'conversations', conversationId, 'members', uid), {
      lastReadAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/conversations/${conversationId}`);
  }
}

export async function togglePinConversation(
  uid: string,
  conv: UserConversation
): Promise<void> {
  const path = `users/${uid}/conversations/${conv.conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conv.conversationId), {
      pinned: !conv.pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMuteConversation(
  uid: string,
  conv: UserConversation
): Promise<void> {
  const path = `users/${uid}/conversations/${conv.conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conv.conversationId), {
      muted: !conv.muted,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleArchiveConversation(
  uid: string,
  conv: UserConversation
): Promise<void> {
  const path = `users/${uid}/conversations/${conv.conversationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', conv.conversationId), {
      archived: !conv.archived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateGroupDetails(params: {
  conversationId: string;
  name: string;
  description: string;
  avatarPreset: AvatarPreset;
  members: ConversationMember[];
}): Promise<void> {
  const cleanName = clampString(params.name, BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX);
  const cleanDesc = clampString(params.description, BLUEPRINT_LIMITS.CONVERSATION_DESC_MAX);
  const path = `conversations/${params.conversationId}`;

  try {
    await updateDoc(doc(db, 'conversations', params.conversationId), {
      name: cleanName,
      description: cleanDesc,
      avatarPreset: params.avatarPreset,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await Promise.allSettled(
    params.members.map((member) =>
      updateDoc(doc(db, 'users', member.uid, 'conversations', params.conversationId), {
        title: cleanName,
        subtitle: cleanDesc || `${params.members.length} members`,
        avatarPreset: params.avatarPreset,
        updatedAt: serverTimestamp(),
      })
    )
  );
}

export async function addGroupMember(params: {
  conversationId: string;
  groupName: string;
  groupDescription: string;
  groupAvatar: AvatarPreset;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageSenderName: string;
  newMember: UserProfile;
  currentMemberCount: number;
}): Promise<void> {
  const batch = writeBatch(db);

  batch.set(doc(db, 'conversations', params.conversationId, 'members', params.newMember.uid), {
    uid: params.newMember.uid,
    conversationId: params.conversationId,
    role: 'member' satisfies MemberRole,
    displayName: params.newMember.displayName,
    username: params.newMember.username,
    avatarPreset: params.newMember.avatarPreset,
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'conversations', params.conversationId), {
    memberCount: params.currentMemberCount + 1,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', params.newMember.uid, 'conversations', params.conversationId), {
    conversationId: params.conversationId,
    userId: params.newMember.uid,
    type: 'group',
    title: clampString(params.groupName, BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX),
    subtitle:
      clampString(params.groupDescription, 80) || `${params.currentMemberCount + 1} members`,
    peerUid: '',
    avatarPreset: params.groupAvatar,
    lastMessageText: clampString(params.lastMessageText, BLUEPRINT_LIMITS.PREVIEW_TEXT_MAX),
    lastMessageSenderId: params.lastMessageSenderId,
    lastMessageSenderName: params.lastMessageSenderName,
    lastMessageAt: serverTimestamp(),
    unreadCount: 1,
    pinned: false,
    muted: false,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `conversations/${params.conversationId}/members/${params.newMember.uid}`
    );
  }
}

export async function updateGroupMemberRole(
  conversationId: string,
  memberUid: string,
  role: MemberRole
): Promise<void> {
  const path = `conversations/${conversationId}/members/${memberUid}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'members', memberUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeGroupMember(params: {
  conversationId: string;
  memberUid: string;
  currentMemberCount: number;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'conversations', params.conversationId, 'members', params.memberUid));
  batch.delete(doc(db, 'users', params.memberUid, 'conversations', params.conversationId));
  batch.update(doc(db, 'conversations', params.conversationId), {
    memberCount: Math.max(1, params.currentMemberCount - 1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `conversations/${params.conversationId}/members/${params.memberUid}`
    );
  }
}

export async function leaveGroup(params: {
  conversationId: string;
  uid: string;
  currentMemberCount: number;
}): Promise<void> {
  const batch = writeBatch(db);
  if (params.currentMemberCount > 1) {
    batch.update(doc(db, 'conversations', params.conversationId), {
      memberCount: params.currentMemberCount - 1,
      updatedAt: serverTimestamp(),
    });
  }
  batch.delete(doc(db, 'conversations', params.conversationId, 'members', params.uid));
  batch.delete(doc(db, 'users', params.uid, 'conversations', params.conversationId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `conversations/${params.conversationId}/members/${params.uid}`
    );
  }
}

// ---------------------------------------------------------------------------
// WebRTC Signaling Calls
// ---------------------------------------------------------------------------
export async function createCallSession(params: {
  conversationId: string;
  caller: UserProfile;
  callee: { uid: string; displayName: string; username: string; avatarPreset: AvatarPreset };
  callType: 'voice' | 'video';
  offerSdp: string;
}): Promise<string> {
  const callRef = doc(collection(db, 'calls'));
  try {
    await setDoc(callRef, {
      id: callRef.id,
      conversationId: params.conversationId,
      callerId: params.caller.uid,
      callerName: clampString(params.caller.displayName, 50),
      callerUsername: normalizeUsername(params.caller.username),
      callerAvatar: params.caller.avatarPreset,
      calleeId: params.callee.uid,
      calleeName: clampString(params.callee.displayName, 50),
      calleeUsername: normalizeUsername(params.callee.username),
      calleeAvatar: params.callee.avatarPreset,
      participants: [params.caller.uid, params.callee.uid],
      callType: params.callType,
      status: 'ringing',
      offerSdp: params.offerSdp.slice(0, 20000),
      answerSdp: '',
      durationSec: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return callRef.id;
  } catch (error) {
    recordCallDiagnostic({
      stage: 'signaling',
      code: 'CALL_CREATE_FAILED',
      errorName: error instanceof Error ? error.name : undefined,
      message: error instanceof Error ? error.message : String(error),
      callType: params.callType,
    });
    handleFirestoreError(error, OperationType.CREATE, `calls/${callRef.id}`);
  }
}

export async function acceptCallSession(callId: string, answerSdp: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: 'accepted',
      answerSdp: answerSdp.slice(0, 20000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    recordCallDiagnostic({
      stage: 'signaling',
      code: 'CALL_ACCEPT_FAILED',
      errorName: error instanceof Error ? error.name : undefined,
      message: error instanceof Error ? error.message : String(error),
    });
    handleFirestoreError(error, OperationType.UPDATE, `calls/${callId}`);
  }
}

export async function updateCallStatus(
  callId: string,
  status: 'rejected' | 'ended' | 'missed',
  durationSec = 0
): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status,
      durationSec: Math.max(0, Math.min(86400, Math.round(durationSec))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    recordCallDiagnostic({
      stage: 'signaling',
      code: 'CALL_STATUS_UPDATE_FAILED',
      errorName: error instanceof Error ? error.name : undefined,
      message: error instanceof Error ? error.message : String(error),
      callState: status,
    });
    handleFirestoreError(error, OperationType.UPDATE, `calls/${callId}`);
  }
}

export async function addIceCandidateDoc(
  callId: string,
  uid: string,
  candidateJson: string
): Promise<void> {
  const ref = doc(collection(db, 'calls', callId, 'candidates'));
  try {
    await setDoc(ref, {
      uid,
      candidateJson: candidateJson.slice(0, 4000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    recordCallDiagnostic({
      stage: 'signaling',
      code: 'ICE_WRITE_FAILED',
      errorName: error instanceof Error ? error.name : undefined,
      message: error instanceof Error ? error.message : String(error),
    });
    handleFirestoreError(error, OperationType.CREATE, `calls/${callId}/candidates/${ref.id}`);
  }
}

export async function cleanupCallCandidates(callId: string): Promise<number> {
  try {
    const snap = await getDocs(query(collection(db, 'calls', callId, 'candidates'), limit(250)));
    if (snap.empty) return 0;
    const batch = writeBatch(db);
    snap.docs.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
    return snap.size;
  } catch (error) {
    recordCallDiagnostic({
      stage: 'cleanup',
      code: 'ICE_CLEANUP_SKIPPED',
      errorName: error instanceof Error ? error.name : undefined,
      message: 'Obsolete ICE candidate cleanup did not complete.',
    });
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Communities & Channels
// ---------------------------------------------------------------------------
export async function createCommunity(params: {
  creator: UserProfile;
  name: string;
  description: string;
  avatarPreset: AvatarPreset;
}): Promise<string> {
  const commRef = doc(collection(db, 'communities'));
  const generalConvRef = doc(collection(db, 'conversations'));
  const chanRef = doc(collection(db, 'communities', commRef.id, 'channels'));
  const cleanName = clampString(params.name, 60);
  const cleanDesc = clampString(params.description, 240);

  const batch = writeBatch(db);
  batch.set(commRef, {
    id: commRef.id,
    name: cleanName,
    description: cleanDesc,
    avatarPreset: params.avatarPreset,
    createdBy: params.creator.uid,
    memberCount: 1,
    announcement: `Welcome to ${cleanName}!`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'communities', commRef.id, 'members', params.creator.uid), {
    uid: params.creator.uid,
    communityId: commRef.id,
    role: 'admin' satisfies CommunityRole,
    displayName: params.creator.displayName,
    username: params.creator.username,
    avatarPreset: params.creator.avatarPreset,
    joinedAt: serverTimestamp(),
  });

  batch.set(generalConvRef, {
    id: generalConvRef.id,
    type: 'group',
    name: `${cleanName} · #general`,
    description: cleanDesc || 'Community general channel',
    avatarPreset: params.avatarPreset,
    createdBy: params.creator.uid,
    directKey: '',
    memberCount: 1,
    lastMessageText: `Channel #general initialized in ${cleanName}`,
    lastMessageSenderId: params.creator.uid,
    lastMessageSenderName: params.creator.displayName,
    lastMessageAt: serverTimestamp(),
    communityId: commRef.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', generalConvRef.id, 'members', params.creator.uid), {
    uid: params.creator.uid,
    conversationId: generalConvRef.id,
    role: 'admin' satisfies MemberRole,
    displayName: params.creator.displayName,
    username: params.creator.username,
    avatarPreset: params.creator.avatarPreset,
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', params.creator.uid, 'conversations', generalConvRef.id), {
    conversationId: generalConvRef.id,
    userId: params.creator.uid,
    type: 'group',
    title: `${cleanName} · #general`,
    subtitle: 'Community channel',
    peerUid: '',
    avatarPreset: params.avatarPreset,
    lastMessageText: `Channel #general initialized in ${cleanName}`,
    lastMessageSenderId: params.creator.uid,
    lastMessageSenderName: params.creator.displayName,
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    pinned: false,
    muted: false,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(chanRef, {
    id: chanRef.id,
    communityId: commRef.id,
    conversationId: generalConvRef.id,
    name: 'general',
    topic: cleanDesc || 'General discussions',
    isAnnouncement: false,
    createdBy: params.creator.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return commRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `communities/${commRef.id}`);
  }
}

export async function createCommunityChannel(params: {
  communityId: string;
  communityName: string;
  avatarPreset: AvatarPreset;
  creator: UserProfile;
  name: string;
  topic: string;
  isAnnouncement: boolean;
}): Promise<string> {
  const convRef = doc(collection(db, 'conversations'));
  const chanRef = doc(collection(db, 'communities', params.communityId, 'channels'));
  const cleanChan = clampString(params.name.toLowerCase().replace(/\s+/g, '-'), 40);
  const fullTitle = clampString(`${params.communityName} · #${cleanChan}`, 60);

  const batch = writeBatch(db);
  batch.set(convRef, {
    id: convRef.id,
    type: 'group',
    name: fullTitle,
    description: clampString(params.topic, 240),
    avatarPreset: params.avatarPreset,
    createdBy: params.creator.uid,
    directKey: '',
    memberCount: 1,
    lastMessageText: `Channel #${cleanChan} created`,
    lastMessageSenderId: params.creator.uid,
    lastMessageSenderName: params.creator.displayName,
    lastMessageAt: serverTimestamp(),
    communityId: params.communityId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', convRef.id, 'members', params.creator.uid), {
    uid: params.creator.uid,
    conversationId: convRef.id,
    role: 'admin' satisfies MemberRole,
    displayName: params.creator.displayName,
    username: params.creator.username,
    avatarPreset: params.creator.avatarPreset,
    isTyping: false,
    typingAt: serverTimestamp(),
    lastReadAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', params.creator.uid, 'conversations', convRef.id), {
    conversationId: convRef.id,
    userId: params.creator.uid,
    type: 'group',
    title: fullTitle,
    subtitle: clampString(params.topic || 'Community channel', 80),
    peerUid: '',
    avatarPreset: params.avatarPreset,
    lastMessageText: `Channel #${cleanChan} created`,
    lastMessageSenderId: params.creator.uid,
    lastMessageSenderName: params.creator.displayName,
    lastMessageAt: serverTimestamp(),
    unreadCount: 0,
    pinned: false,
    muted: false,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(chanRef, {
    id: chanRef.id,
    communityId: params.communityId,
    conversationId: convRef.id,
    name: cleanChan,
    topic: clampString(params.topic, 140),
    isAnnouncement: params.isAnnouncement,
    createdBy: params.creator.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return convRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `communities/${params.communityId}/channels/${chanRef.id}`);
  }
}

export async function joinCommunity(params: {
  communityId: string;
  user: UserProfile;
}): Promise<void> {
  const memberPath = `communities/${params.communityId}/members/${params.user.uid}`;
  try {
    await setDoc(doc(db, 'communities', params.communityId, 'members', params.user.uid), {
      uid: params.user.uid,
      communityId: params.communityId,
      role: 'member' satisfies CommunityRole,
      displayName: params.user.displayName,
      username: params.user.username,
      avatarPreset: params.user.avatarPreset,
      joinedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'communities', params.communityId), {
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, memberPath);
  }
}

export async function updateCommunityAnnouncement(
  communityId: string,
  announcement: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'communities', communityId), {
      announcement: clampString(announcement, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `communities/${communityId}`);
  }
}

export async function updateCommunityMemberRole(
  communityId: string,
  memberUid: string,
  role: CommunityRole
): Promise<void> {
  try {
    await updateDoc(doc(db, 'communities', communityId, 'members', memberUid), {
      role,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `communities/${communityId}/members/${memberUid}`);
  }
}

// ---------------------------------------------------------------------------
// 24h Status Updates
// ---------------------------------------------------------------------------
export async function createStatusPost(params: {
  author: UserProfile;
  kind: 'text' | 'image' | 'video';
  text: string;
  bgPreset: AvatarPreset;
  mediaDataUrl?: string;
  visibility: 'contacts' | 'public';
}): Promise<void> {
  const ref = doc(collection(db, 'statuses'));
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
  try {
    await setDoc(ref, {
      id: ref.id,
      authorId: params.author.uid,
      authorName: params.author.displayName,
      authorUsername: params.author.username,
      authorAvatar: params.author.avatarPreset,
      kind: params.kind,
      text: clampString(params.text, 500),
      bgPreset: params.bgPreset,
      mediaDataUrl: params.mediaDataUrl || '',
      visibility: params.visibility,
      reactions: {},
      expiresAt,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `statuses/${ref.id}`);
  }
}

export async function toggleStatusReaction(params: {
  statusId: string;
  uid: string;
  emoji: string;
  currentEmoji?: string;
}): Promise<void> {
  try {
    if (params.currentEmoji === params.emoji) {
      await updateDoc(doc(db, 'statuses', params.statusId), {
        [`reactions.${params.uid}`]: deleteField(),
      });
    } else {
      await updateDoc(doc(db, 'statuses', params.statusId), {
        [`reactions.${params.uid}`]: params.emoji,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `statuses/${params.statusId}`);
  }
}

export async function deleteStatusPost(statusId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'statuses', statusId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `statuses/${statusId}`);
  }
}

// ---------------------------------------------------------------------------
// Notifications & Personal Assistant Tasks
// ---------------------------------------------------------------------------
export async function createNotification(params: {
  targetUserId: string;
  senderId: string;
  type: 'message' | 'call_missed' | 'group_invite' | 'community' | 'status_reply' | 'reminder';
  title: string;
  body: string;
  targetId?: string;
}): Promise<void> {
  const ref = doc(collection(db, 'users', params.targetUserId, 'notifications'));
  try {
    await setDoc(ref, {
      id: ref.id,
      userId: params.targetUserId,
      senderId: params.senderId,
      type: params.type,
      title: clampString(params.title, 80),
      body: clampString(params.body, 200),
      targetId: params.targetId || '',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${params.targetUserId}/notifications/${ref.id}`);
  }
}

export async function markNotificationRead(uid: string, notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/notifications/${notificationId}`);
  }
}

export async function createPersonalTask(params: {
  userId: string;
  title: string;
  dueLabel?: string;
  sourceConversationId?: string;
}): Promise<void> {
  const ref = doc(collection(db, 'users', params.userId, 'tasks'));
  try {
    await setDoc(ref, {
      id: ref.id,
      userId: params.userId,
      title: clampString(params.title, 120),
      dueLabel: clampString(params.dueLabel || '', 60),
      completed: false,
      sourceConversationId: params.sourceConversationId || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${params.userId}/tasks/${ref.id}`);
  }
}

export async function togglePersonalTask(
  userId: string,
  taskId: string,
  completed: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', taskId), {
      completed: !completed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/tasks/${taskId}`);
  }
}

export async function deletePersonalTask(userId: string, taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', userId, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}/tasks/${taskId}`);
  }
}
