import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { ensureIdentityKeyPair } from '../lib/crypto';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { playNotificationChime, showBrowserNotification } from '../lib/notifications';
import {
  ensureUserPulseId,
  publishIdentityPublicKey,
  updatePresenceStatus,
} from '../services/pulseService';
import {
  BlockedUser,
  BLUEPRINT_PATTERNS,
  CallSession,
  Contact,
  MessageRequest,
  NotificationItem,
  PersonalTask,
  UserConversation,
  UserPrivateInfo,
  UserProfile,
  UserSettings,
} from '../types/pulse';

interface AuthContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  profileLoaded: boolean;
  privateInfo: UserPrivateInfo | null;
  settings: UserSettings | null;
  contacts: Contact[];
  blockedUsers: BlockedUser[];
  conversations: UserConversation[];
  calls: CallSession[];
  notifications: NotificationItem[];
  tasks: PersonalTask[];
  incomingRequests: MessageRequest[];
  outgoingRequests: MessageRequest[];
  myPrivateKey: CryptoKey | null;
  myPublicKeyJwk: string | null;
  isOnline: boolean;
  dataError: string | null;
  clearDataError: () => void;
  refreshUserToken: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [verificationTick, setVerificationTick] = useState(0);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [conversations, setConversations] = useState<UserConversation[]>([]);
  const [calls, setCalls] = useState<CallSession[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tasks, setTasks] = useState<PersonalTask[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<MessageRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<MessageRequest[]>([]);
  const [myPrivateKey, setMyPrivateKey] = useState<CryptoKey | null>(null);
  const [myPublicKeyJwk, setMyPublicKeyJwk] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [dataError, setDataError] = useState<string | null>(null);

  const prevUnreadRef = useRef<number>(0);
  const backfilledPulseUidRef = useRef<string | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProfileLoaded(false);
        setPrivateInfo(null);
        setSettings(null);
        setContacts([]);
        setBlockedUsers([]);
        setConversations([]);
        setCalls([]);
        setNotifications([]);
        setTasks([]);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setMyPrivateKey(null);
        setMyPublicKeyJwk(null);
        setDataError(null);
        backfilledPulseUidRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  const refreshUserToken = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    setFirebaseUser(auth.currentUser);
    setVerificationTick((n) => n + 1);
    return Boolean(auth.currentUser?.emailVerified);
  }, []);

  const logout = useCallback(async () => {
    if (auth.currentUser && profile) {
      try {
        await updatePresenceStatus(auth.currentUser.uid, 'offline');
      } catch {
        // Ignore presence write failure during sign-out
      }
    }
    await signOut(auth);
  }, [profile]);

  const clearDataError = useCallback(() => setDataError(null), []);

  // Attach real-time Firestore listeners only when authenticated & email verified
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) {
      return;
    }

    const uid = firebaseUser.uid;
    setProfileLoaded(false);

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        setProfile(snap.exists() ? (snap.data() as UserProfile) : null);
        setProfileLoaded(true);
      },
      (err) => {
        setProfileLoaded(true);
        try {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubPrivate = onSnapshot(
      doc(db, 'users', uid, 'private', 'info'),
      (snap) => {
        setPrivateInfo(snap.exists() ? (snap.data() as UserPrivateInfo) : null);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'private', 'settings'),
      (snap) => {
        setSettings(snap.exists() ? (snap.data() as UserSettings) : null);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${uid}/private/settings`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubContacts = onSnapshot(
      query(collection(db, 'users', uid, 'contacts'), orderBy('displayName', 'asc')),
      (snap) => {
        setContacts(snap.docs.map((d) => d.data() as Contact));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/contacts`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubBlocked = onSnapshot(
      collection(db, 'users', uid, 'blocked'),
      (snap) => {
        setBlockedUsers(snap.docs.map((d) => d.data() as BlockedUser));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/blocked`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubConversations = onSnapshot(
      query(collection(db, 'users', uid, 'conversations'), orderBy('lastMessageAt', 'desc')),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserConversation);
        setConversations(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/conversations`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'calls'),
        where('participants', 'array-contains', uid),
        limit(30)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CallSession);
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setCalls(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'calls');
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubNotifications = onSnapshot(
      query(collection(db, 'users', uid, 'notifications'), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as NotificationItem));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/notifications`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'users', uid, 'tasks'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setTasks(snap.docs.map((d) => d.data() as PersonalTask));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/tasks`);
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubIncomingReq = onSnapshot(
      query(collection(db, 'messageRequests'), where('toUid', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MessageRequest);
        list.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setIncomingRequests(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'messageRequests/incoming');
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    const unsubOutgoingReq = onSnapshot(
      query(collection(db, 'messageRequests'), where('fromUid', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MessageRequest);
        list.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setOutgoingRequests(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'messageRequests/outgoing');
        } catch (wrapped) {
          setDataError(wrapped instanceof Error ? wrapped.message : String(wrapped));
        }
      }
    );

    return () => {
      unsubProfile();
      unsubPrivate();
      unsubSettings();
      unsubContacts();
      unsubBlocked();
      unsubConversations();
      unsubCalls();
      unsubNotifications();
      unsubTasks();
      unsubIncomingReq();
      unsubOutgoingReq();
    };
  }, [authReady, firebaseUser, verificationTick]);

  // Safe idempotent backfill of permanent PULSE ID for existing accounts without one
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile) return;
    if (profile.pulseId && BLUEPRINT_PATTERNS.PULSE_ID.test(profile.pulseId)) return;
    if (backfilledPulseUidRef.current === profile.uid) return;
    backfilledPulseUidRef.current = profile.uid;
    void ensureUserPulseId(profile.uid).catch((err) => {
      backfilledPulseUidRef.current = null;
      setDataError(err instanceof Error ? err.message : String(err));
    });
  }, [firebaseUser?.emailVerified, profile]);

  // Publish Web Crypto ECDH P-256 identity key when user profile exists
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile) return;
    let active = true;
    void ensureIdentityKeyPair(firebaseUser.uid)
      .then(({ publicKeyJwk, privateKey }) => {
        if (!active) return;
        setMyPrivateKey(privateKey);
        setMyPublicKeyJwk(publicKeyJwk);
        return publishIdentityPublicKey(firebaseUser.uid, publicKeyJwk);
      })
      .catch(() => {
        // IndexedDB or subtle crypto unavailable in restricted context
      });
    return () => {
      active = false;
    };
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, profile?.uid]);

  // Keep online presence synchronized
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !profile) return;
    const allowOnline = settings ? settings.showOnlineStatus : true;
    const targetStatus = allowOnline ? 'online' : 'offline';
    if (profile.status !== targetStatus && profile.status !== 'away') {
      void updatePresenceStatus(firebaseUser.uid, targetStatus).catch(() => {});
    }
  }, [firebaseUser, profile?.uid, settings?.showOnlineStatus]);

  // Play chime & browser notification on incoming unread increment
  useEffect(() => {
    const total = conversations.reduce(
      (sum, c) => sum + (c.muted ? 0 : c.unreadCount || 0),
      0
    );
    if (total > prevUnreadRef.current && prevUnreadRef.current >= 0) {
      if (settings?.soundEnabled !== false) {
        playNotificationChime();
      }
      if (settings?.browserNotifications) {
        const latest = conversations[0];
        if (latest) {
          showBrowserNotification(latest.title, latest.lastMessageText || 'New message');
        }
      }
    }
    prevUnreadRef.current = total;
  }, [conversations, settings?.browserNotifications, settings?.soundEnabled]);

  // Sync light/dark theme class on <html>
  useEffect(() => {
    const theme = settings?.theme || 'dark';
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings?.theme]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        authReady,
        profile,
        profileLoaded,
        privateInfo,
        settings,
        contacts,
        blockedUsers,
        conversations,
        calls,
        notifications,
        tasks,
        incomingRequests,
        outgoingRequests,
        myPrivateKey,
        myPublicKeyJwk,
        isOnline,
        dataError,
        clearDataError,
        refreshUserToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
