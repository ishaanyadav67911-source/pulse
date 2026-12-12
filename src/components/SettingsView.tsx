import React, { useEffect, useState } from 'react';
import { deleteUser } from 'firebase/auth';
import {
  Ban,
  Bell,
  BookOpen,
  Check,
  Database,
  Fingerprint,
  Headphones,
  Info,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Palette,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePermissions } from '../context/PermissionContext';
import { auth, parseFirestoreErrorMessage } from '../lib/firebase';
import { getBrowserSettingsInstructions, PERMISSION_STATUS_LABELS } from '../lib/permissions';
import {
  deleteAccountData,
  unblockUser,
  updatePrivateContactInfo,
  updateUserSettings,
} from '../services/pulseService';
import { BLUEPRINT_LIMITS, LastSeenVisibility, ThemeMode, UserSettings } from '../types/pulse';
import { PermissionsPanel } from './PermissionsPanel';
import { SetupGuideModal } from './SetupGuideModal';

export type SettingsCategory =
  | 'account'
  | 'privacy'
  | 'notifications'
  | 'appearance'
  | 'audio_video'
  | 'permissions'
  | 'storage_data'
  | 'about';

interface SettingsViewProps {
  initialCategory?: SettingsCategory;
  onOpenPermissionSetup?: () => void;
}

type ToggleKey =
  | 'discoverableById'
  | 'discoverableByUsername'
  | 'keepEmailPrivate'
  | 'keepPhonePrivate'
  | 'readReceipts'
  | 'typingIndicators'
  | 'showOnlineStatus'
  | 'enterToSend'
  | 'compactMode'
  | 'soundEnabled'
  | 'browserNotifications'
  | 'e2eeEnabled';

const CATEGORIES: Array<{
  id: SettingsCategory;
  label: string;
  description: string;
  icon: typeof User;
}> = [
  { id: 'account', label: 'Account', description: 'Identity, phone & lifecycle', icon: User },
  { id: 'privacy', label: 'Privacy', description: 'Discovery, E2EE & blocks', icon: Shield },
  { id: 'notifications', label: 'Notifications', description: 'Sounds & desktop alerts', icon: Bell },
  { id: 'appearance', label: 'Appearance', description: 'Theme & chat density', icon: Palette },
  { id: 'audio_video', label: 'Audio and video', description: 'Default mic & camera', icon: Headphones },
  { id: 'permissions', label: 'Permissions', description: 'Hardware & browser tests', icon: Sliders },
  { id: 'storage_data', label: 'Storage and data', description: 'Spark limits & stats', icon: Database },
  { id: 'about', label: 'About PULSE', description: 'Architecture & setup guide', icon: Info },
];

export function SettingsView({
  initialCategory = 'account',
  onOpenPermissionSetup,
}: SettingsViewProps) {
  const {
    profile,
    privateInfo,
    settings,
    blockedUsers,
    conversations,
    contacts,
    myPublicKeyJwk,
    logout,
  } = useAuth();
  const {
    capabilities,
    statuses,
    preferredAudioId,
    preferredVideoId,
    setPreferredAudioId,
    setPreferredVideoId,
    requestNotifications,
    refreshPermissions,
  } = usePermissions();

  const [activeCategory, setActiveCategory] = useState<SettingsCategory>(initialCategory);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState(privateInfo?.phoneNumber || '');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneSaved, setPhoneSaved] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    setActiveCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    setPhoneInput(privateInfo?.phoneNumber || '');
  }, [privateInfo?.phoneNumber]);

  if (!profile) return null;

  const current: Omit<UserSettings, 'uid' | 'updatedAt'> = {
    readReceipts: settings?.readReceipts ?? true,
    typingIndicators: settings?.typingIndicators ?? true,
    showOnlineStatus: settings?.showOnlineStatus ?? true,
    enterToSend: settings?.enterToSend ?? true,
    compactMode: settings?.compactMode ?? false,
    theme: settings?.theme ?? 'dark',
    lastSeenVisibility: settings?.lastSeenVisibility ?? 'everyone',
    soundEnabled: settings?.soundEnabled ?? true,
    browserNotifications: settings?.browserNotifications ?? false,
    e2eeEnabled: settings?.e2eeEnabled ?? true,
    discoverableById: settings?.discoverableById ?? profile.discoverableById ?? true,
    discoverableByUsername:
      settings?.discoverableByUsername ?? profile.discoverableByUsername ?? true,
    keepEmailPrivate: settings?.keepEmailPrivate ?? privateInfo?.keepEmailPrivate ?? true,
    keepPhonePrivate: settings?.keepPhonePrivate ?? privateInfo?.keepPhonePrivate ?? true,
  };

  const handleToggle = async (key: ToggleKey) => {
    setError(null);
    setSavingKey(key);
    try {
      const nextValue = !current[key];
      if (key === 'browserNotifications' && nextValue) {
        if (statuses.notifications === 'denied') {
          setError(getBrowserSettingsInstructions('notifications'));
          setSavingKey(null);
          return;
        }
        const perm = await requestNotifications();
        if (perm !== 'granted') {
          setError(
            perm === 'denied'
              ? getBrowserSettingsInstructions('notifications')
              : 'Browser notification permission was not granted.'
          );
          setSavingKey(null);
          return;
        }
      }
      await updateUserSettings(profile.uid, {
        ...current,
        [key]: nextValue,
      });
      if (key === 'keepEmailPrivate' || key === 'keepPhonePrivate') {
        await updatePrivateContactInfo(profile.uid, {
          [key]: nextValue,
        });
      }
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  };

  const handleSavePrivatePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPhoneSaved(false);
    setSavingPhone(true);
    try {
      await updatePrivateContactInfo(profile.uid, {
        phoneNumber: phoneInput,
        keepPhonePrivate: current.keepPhonePrivate,
      });
      setPhoneSaved(true);
      window.setTimeout(() => setPhoneSaved(false), 2000);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSavingPhone(false);
    }
  };

  const handleThemeChange = async (theme: ThemeMode) => {
    setError(null);
    setSavingKey('theme');
    try {
      await updateUserSettings(profile.uid, { ...current, theme });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  };

  const handleLastSeenChange = async (lastSeenVisibility: LastSeenVisibility) => {
    setError(null);
    setSavingKey('lastSeen');
    try {
      await updateUserSettings(profile.uid, { ...current, lastSeenVisibility });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  };

  const handleUnblock = async (blockedUid: string) => {
    setError(null);
    try {
      await unblockUser(profile.uid, blockedUid);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    }
  };

  const handleCopyId = async () => {
    if (!profile.pulseId) return;
    try {
      await navigator.clipboard.writeText(profile.pulseId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      setError('Clipboard access unavailable.');
    }
  };

  const handleDeleteAccount = async () => {
    if (!auth.currentUser) return;
    setError(null);
    setDeletingAccount(true);
    try {
      await deleteAccountData(profile.uid, profile.username);
      await deleteUser(auth.currentUser);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/requires-recent-login') {
        setError(
          'Security check: please sign out and sign back in right before deleting your Firebase Auth account.'
        );
      } else {
        setError(parseFirestoreErrorMessage(err));
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const renderToggleRow = (key: ToggleKey, title: string, description: string) => {
    const enabled = Boolean(current[key]);
    const busy = savingKey === key;
    return (
      <div key={key} className="px-6 py-4 flex items-center justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <p className="text-sm font-medium text-[var(--p-text)]">{title}</p>
          <p className="text-xs text-[var(--p-muted)] leading-relaxed">{description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={title}
          disabled={busy}
          onClick={() => void handleToggle(key)}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
            enabled
              ? 'bg-[var(--p-accent)] border-[var(--p-accent)]'
              : 'bg-[var(--p-surface-hover)] border-[var(--p-border-strong)]'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
              enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
          {busy && <Loader2 className="w-3 h-3 animate-spin text-[var(--p-accent-text)] absolute -left-5" />}
        </button>
      </div>
    );
  };

  const activeMeta = CATEGORIES.find((c) => c.id === activeCategory)!;

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)]">
      <div className="max-w-6xl mx-auto p-5 sm:p-8 flex flex-col lg:flex-row gap-6 lg:gap-8">
        {/* Category Navigation */}
        <aside className="lg:w-64 shrink-0 space-y-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[var(--p-text)]">Settings</h1>
            <p className="text-xs text-[var(--p-muted)] mt-1">
              Manage your account, privacy, hardware permissions, and preferences.
            </p>
          </div>

          <nav
            aria-label="Settings categories"
            className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0 no-scrollbar"
          >
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat.id);
                    setError(null);
                  }}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                    active
                      ? 'bg-[var(--p-accent-soft)] border-[var(--p-accent-border)] text-[var(--p-text)] shadow-sm'
                      : 'bg-transparent border-transparent text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[var(--p-accent-text)]' : 'text-[var(--p-muted)]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold whitespace-nowrap">{cat.label}</p>
                    <p className="hidden lg:block text-[11px] text-[var(--p-muted)] truncate">
                      {cat.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Category Content */}
        <div className="flex-1 min-w-0 space-y-5">
          <div className="border-b border-[var(--p-border)] pb-4">
            <h2 className="font-display text-xl font-semibold text-[var(--p-text)]">{activeMeta.label}</h2>
            <p className="text-xs text-[var(--p-muted)] mt-1">{activeMeta.description}</p>
          </div>

          {error && (
            <div className="rounded-xl bg-[var(--p-danger-soft)] border border-[var(--p-border)] p-3.5 text-xs text-[var(--p-danger)] leading-relaxed">
              {error}
            </div>
          )}

          {/* 1. ACCOUNT */}
          {activeCategory === 'account' && (
            <div className="space-y-5">
              <section className="p-card rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-base font-semibold text-[var(--p-text)]">Identity Overview</h3>
                <div className="grid sm:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-3.5 space-y-1">
                    <p className="text-[var(--p-muted)]">Username &amp; Display Name</p>
                    <p className="text-sm font-semibold text-[var(--p-text)]">{profile.displayName}</p>
                    <p className="text-[var(--p-signal)] font-medium">@{profile.username}</p>
                  </div>
                  <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-3.5 flex items-center justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <p className="text-[var(--p-muted)] inline-flex items-center gap-1">
                        <Fingerprint className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                        Permanent PULSE ID
                      </p>
                      <p className="text-sm font-mono-tabular font-semibold text-[var(--p-signal)] truncate">
                        {profile.pulseId || 'Pending'}
                      </p>
                    </div>
                    {profile.pulseId && (
                      <button
                        type="button"
                        onClick={() => void handleCopyId()}
                        className="p-btn-secondary min-h-[36px] px-3 rounded-lg text-xs font-medium shrink-0"
                      >
                        {copiedId ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] px-4 py-3 text-xs text-[var(--p-muted)] flex flex-wrap items-center justify-between gap-2">
                  <span>Private Verified Email (Owner-only)</span>
                  <span className="text-[var(--p-text)] font-medium">
                    {privateInfo?.email || auth.currentUser?.email || 'Hidden'}
                  </span>
                </div>
              </section>

              <form
                onSubmit={handleSavePrivatePhone}
                className="p-card rounded-2xl p-6 space-y-3"
              >
                <p className="text-sm font-medium text-[var(--p-text)] inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                  Private Phone Number (Optional)
                </p>
                <p className="text-xs text-[var(--p-muted)]">
                  Saved strictly in your owner-only private record — never published to public
                  profiles or Find People.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
                    placeholder="+1 555 019 2834 (private)"
                    className="p-input flex-1 min-h-[42px] px-3.5 py-2 rounded-xl text-sm"
                  />
                  <button
                    type="submit"
                    disabled={savingPhone}
                    className="p-btn-secondary min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {savingPhone ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : phoneSaved ? (
                      <Check className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                    ) : null}
                    {phoneSaved ? 'Saved Privately' : 'Save Private Phone'}
                  </button>
                </div>
              </form>

              <section className="p-card rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-base font-semibold text-[var(--p-text)]">Session &amp; Danger Zone</h3>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={logout}
                    className="p-btn-secondary min-h-[42px] px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>

                  {!confirmDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="min-h-[42px] px-4 py-2.5 rounded-xl border border-[var(--p-border)] bg-[var(--p-danger-soft)] hover:opacity-90 text-xs font-semibold text-[var(--p-danger)] inline-flex items-center gap-2 transition-opacity"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete Account
                    </button>
                  )}
                </div>

                {confirmDelete && (
                  <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-danger-soft)] p-4 space-y-3">
                    <p className="text-xs text-[var(--p-danger)] leading-relaxed">
                      Permanently release @{profile.username} and delete your profile, settings, and
                      Firebase Auth account? Your permanent PULSE ID remains retired and cannot be
                      reassigned.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="p-btn-secondary min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingAccount}
                        onClick={() => void handleDeleteAccount()}
                        className="min-h-[38px] px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                      >
                        {deletingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Confirm Permanent Delete
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 2. PRIVACY */}
          {activeCategory === 'privacy' && (
            <div className="space-y-5">
              <section className="p-card rounded-2xl divide-y divide-[var(--p-border)]">
                <div className="px-6 py-4">
                  <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                    Discovery &amp; PII Isolation
                  </h3>
                </div>
                {renderToggleRow(
                  'discoverableById',
                  'Discoverable by PULSE ID',
                  'Allow others to look up your public profile using your exact PLS-XXXX-XXXX ID.'
                )}
                {renderToggleRow(
                  'discoverableByUsername',
                  'Discoverable by Username',
                  'Allow others to find your public profile by searching your exact @username.'
                )}
                {renderToggleRow(
                  'keepEmailPrivate',
                  'Keep Email Address Private',
                  'Store your email strictly in owner-only private storage and never expose it in search.'
                )}
                {renderToggleRow(
                  'keepPhonePrivate',
                  'Keep Phone Number Private',
                  'Keep your optional phone number isolated in private storage and hidden from everyone.'
                )}
              </section>

              <section className="p-card rounded-2xl divide-y divide-[var(--p-border)]">
                <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--p-text)]">Last Seen Visibility</p>
                    <p className="text-xs text-[var(--p-muted)]">
                      Choose who can view your last active timestamp.
                    </p>
                  </div>
                  <select
                    value={current.lastSeenVisibility}
                    disabled={savingKey === 'lastSeen'}
                    onChange={(e) =>
                      void handleLastSeenChange(e.target.value as LastSeenVisibility)
                    }
                    className="p-input min-h-[40px] px-3.5 py-2 rounded-xl text-xs"
                  >
                    <option value="everyone">Everyone</option>
                    <option value="contacts">Contacts Only</option>
                    <option value="nobody">Nobody</option>
                  </select>
                </div>
                {renderToggleRow(
                  'readReceipts',
                  'Read Receipts',
                  'Let conversation members see when you have read their messages.'
                )}
                {renderToggleRow(
                  'typingIndicators',
                  'Typing Indicators',
                  'Broadcast live typing presence while composing a message.'
                )}
                {renderToggleRow(
                  'showOnlineStatus',
                  'Show Online Status',
                  'Display your active online status to direct chat peers.'
                )}
                {renderToggleRow(
                  'e2eeEnabled',
                  'Default End-to-End Encryption (1-to-1)',
                  'Automatically enable Web Crypto ECDH + AES-GCM-256 encryption in direct chats when peer keys exist.'
                )}
              </section>

              <section className="p-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Ban className="w-4 h-4 text-[var(--p-danger)]" />
                  <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                    Blocked Users ({blockedUsers.length})
                  </h3>
                </div>
                {blockedUsers.length === 0 ? (
                  <p className="text-xs text-[var(--p-muted)]">You have not blocked any users.</p>
                ) : (
                  <div className="space-y-2">
                    {blockedUsers.map((b) => (
                      <div
                        key={b.blockedUid}
                        className="p-3 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-[var(--p-text)]">{b.displayName}</p>
                          <p className="text-xs text-[var(--p-muted)]">@{b.username}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleUnblock(b.blockedUid)}
                          className="p-btn-secondary min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium"
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 3. NOTIFICATIONS */}
          {activeCategory === 'notifications' && (
            <section className="p-card rounded-2xl divide-y divide-[var(--p-border)]">
              <div className="px-6 py-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                    Alert Preferences
                  </h3>
                  <p className="text-xs text-[var(--p-muted)] mt-0.5">
                    Browser notification status: {PERMISSION_STATUS_LABELS[statuses.notifications]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCategory('permissions')}
                  className="text-xs font-semibold text-[var(--p-signal)] hover:opacity-80 whitespace-nowrap"
                >
                  Open Permissions
                </button>
              </div>
              {renderToggleRow(
                'soundEnabled',
                'In-App Notification Sounds',
                'Play a subtle chime when new unread messages arrive.'
              )}
              {renderToggleRow(
                'browserNotifications',
                'Browser Tab Notifications',
                'Show desktop alerts via the browser Notification API while PULSE is open in a background tab.'
              )}
            </section>
          )}

          {/* 4. APPEARANCE */}
          {activeCategory === 'appearance' && (
            <section className="p-card rounded-2xl divide-y divide-[var(--p-border)]">
              <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[var(--p-text)]">Interface Theme</p>
                  <p className="text-xs text-[var(--p-muted)]">
                    Switch seamlessly between Obsidian Dark and Architectural Daylight.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingKey === 'theme'}
                    onClick={() => void handleThemeChange('dark')}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                      current.theme === 'dark'
                        ? 'p-btn-primary border-transparent'
                        : 'p-btn-secondary'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    Dark
                  </button>
                  <button
                    type="button"
                    disabled={savingKey === 'theme'}
                    onClick={() => void handleThemeChange('light')}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                      current.theme === 'light'
                        ? 'p-btn-primary border-transparent'
                        : 'p-btn-secondary'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    Light
                  </button>
                </div>
              </div>
              {renderToggleRow(
                'compactMode',
                'Compact Message Density',
                'Tighten vertical spacing inside active conversation threads.'
              )}
              {renderToggleRow(
                'enterToSend',
                'Press Enter to Send',
                'Send messages with Enter and use Shift + Enter for a new line.'
              )}
            </section>
          )}

          {/* 5. AUDIO AND VIDEO */}
          {activeCategory === 'audio_video' && (
            <section className="p-card rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                    Preferred Hardware Devices
                  </h3>
                  <p className="text-xs text-[var(--p-muted)] mt-0.5">
                    Browser-detected microphones and cameras used for voice notes and WebRTC calls.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshPermissions()}
                  className="p-btn-secondary min-h-[38px] px-3.5 rounded-xl text-xs font-medium text-[var(--p-signal)] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Devices
                </button>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="pref-audio-select" className="block text-xs font-medium text-[var(--p-text-secondary)]">
                    Preferred Microphone ({capabilities.audioInputs.length} detected)
                  </label>
                  <select
                    id="pref-audio-select"
                    value={preferredAudioId}
                    onChange={(e) => setPreferredAudioId(e.target.value)}
                    className="p-input w-full min-h-[42px] px-3.5 py-2 rounded-xl text-xs"
                  >
                    <option value="">System Default Microphone</option>
                    {capabilities.audioInputs.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pref-video-select" className="block text-xs font-medium text-[var(--p-text-secondary)]">
                    Preferred Camera ({capabilities.videoInputs.length} detected)
                  </label>
                  <select
                    id="pref-video-select"
                    value={preferredVideoId}
                    onChange={(e) => setPreferredVideoId(e.target.value)}
                    className="p-input w-full min-h-[42px] px-3.5 py-2 rounded-xl text-xs"
                  >
                    <option value="">System Default Camera</option>
                    {capabilities.videoInputs.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--p-muted)]">
                <span>
                  Device labels stay generic until you grant Microphone or Camera access once.
                </span>
                <button
                  type="button"
                  onClick={() => setActiveCategory('permissions')}
                  className="text-[var(--p-signal)] hover:opacity-80 font-semibold"
                >
                  Test Mic &amp; Camera →
                </button>
              </div>
            </section>
          )}

          {/* 6. PERMISSIONS */}
          {activeCategory === 'permissions' && (
            <div className="space-y-4">
              {onOpenPermissionSetup && (
                <div className="p-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--p-text)]">Guided Permission Setup</p>
                    <p className="text-xs text-[var(--p-muted)]">
                      Re-open the 4-card setup experience to configure microphone, camera, and
                      notifications.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPermissionSetup}
                    className="p-btn-secondary min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold"
                  >
                    Reopen Guided Setup
                  </button>
                </div>
              )}
              <PermissionsPanel />
            </div>
          )}

          {/* 7. STORAGE AND DATA */}
          {activeCategory === 'storage_data' && (
            <div className="space-y-5">
              <section className="grid sm:grid-cols-3 gap-3">
                <div className="p-card rounded-2xl p-4">
                  <p className="text-xs text-[var(--p-muted)]">Active Conversations</p>
                  <p className="font-display text-2xl font-semibold text-[var(--p-text)] font-mono-tabular mt-1">
                    {conversations.length}
                  </p>
                </div>
                <div className="p-card rounded-2xl p-4">
                  <p className="text-xs text-[var(--p-muted)]">Saved Contacts</p>
                  <p className="font-display text-2xl font-semibold text-[var(--p-text)] font-mono-tabular mt-1">
                    {contacts.length}
                  </p>
                </div>
                <div className="p-card rounded-2xl p-4">
                  <p className="text-xs text-[var(--p-muted)]">E2EE Browser Key</p>
                  <p className="font-display text-sm font-semibold text-[var(--p-signal)] mt-2">
                    {myPublicKeyJwk ? 'ECDH P-256 Active' : 'Generating...'}
                  </p>
                </div>
              </section>

              <section className="p-card rounded-2xl p-6 space-y-3 text-xs text-[var(--p-muted)] leading-relaxed">
                <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                  Spark Inline Storage Boundaries
                </h3>
                <p>
                  To preserve strict zero-cost Firebase Spark compatibility without activating Cloud
                  Storage or Cloud Billing:
                </p>
                <ul className="list-disc pl-4 space-y-1.5">
                  <li>
                    Inline file attachments and voice notes are capped at{' '}
                    <span className="font-mono-tabular text-[var(--p-text)] font-medium">
                      {Math.round(BLUEPRINT_LIMITS.MAX_SPARK_ATTACHMENT_BYTES / 1024)} KB
                    </span>{' '}
                    per message.
                  </li>
                  <li>
                    Uploaded or captured profile photos are automatically compressed client-side under{' '}
                    <span className="font-mono-tabular text-[var(--p-text)] font-medium">
                      {Math.round(BLUEPRINT_LIMITS.MAX_AVATAR_DATA_BYTES / 1024)} KB
                    </span>
                    .
                  </li>
                  <li>
                    Selected default audio/video device IDs and onboarding flags are stored strictly
                    in local browser storage.
                  </li>
                </ul>
              </section>
            </div>
          )}

          {/* 8. ABOUT PULSE */}
          {activeCategory === 'about' && (
            <section className="p-card rounded-2xl p-6 space-y-5">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[var(--p-signal)] shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h3 className="font-display text-base font-semibold text-[var(--p-text)]">
                    PULSE · The Next Generation of Human Connection
                  </h3>
                  <p className="text-xs text-[var(--p-muted)] leading-relaxed">
                    Real-time messaging, WebRTC peer-to-peer voice &amp; video calling, communities,
                    24h statuses, Web Crypto E2EE, Permanent PULSE ID discovery, and server-side
                    Gemini AI tools engineered for Firebase Spark.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-4 space-y-1.5 text-xs text-[var(--p-muted)] leading-relaxed">
                <p className="font-semibold text-[var(--p-text)]">Honest Free-Tier Notes</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    WebRTC calls use free public Google STUN servers; symmetric corporate NATs
                    requiring paid TURN relays cannot connect directly.
                  </li>
                  <li>
                    Browser notifications appear while a PULSE tab is open; background web push when
                    all tabs are closed requires Blaze Cloud Functions + FCM.
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={() => setSetupOpen(true)}
                className="p-btn-secondary min-h-[42px] px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2"
              >
                <BookOpen className="w-4 h-4 text-[var(--p-signal)]" />
                View Spark Setup Guide
              </button>
            </section>
          )}
        </div>
      </div>

      <SetupGuideModal open={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}
