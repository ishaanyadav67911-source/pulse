import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bell,
  Bot,
  CircleDot,
  Contact2,
  Globe,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Phone,
  Settings,
  Sun,
  User,
  UserSearch,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePermissions } from '../context/PermissionContext';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { updateUserSettings } from '../services/pulseService';
import { AppNavTab, NotificationItem, UserProfile } from '../types/pulse';
import { AssistantView } from './AssistantView';
import { Avatar } from './Avatar';
import { CallOverlay, OutgoingCallRequest } from './CallOverlay';
import { CallsView } from './CallsView';
import { ChatListPanel } from './ChatListPanel';
import { ChatWorkspace } from './ChatWorkspace';
import { CommunitiesView } from './CommunitiesView';
import { ContactsView } from './ContactsView';
import { CreateGroupModal } from './CreateGroupModal';
import { DashboardEmptyState } from './DashboardEmptyState';
import { FindPeopleView } from './FindPeopleView';
import { GroupsView } from './GroupsView';
import { NewChatModal } from './NewChatModal';
import { NotificationsPopover } from './NotificationsPopover';
import { ProfileView } from './ProfileView';
import { PulseLogo } from './PulseLogo';
import { SettingsCategory, SettingsView } from './SettingsView';
import { StatusView } from './StatusView';
import { VideoCallPreviewModal } from './VideoCallPreviewModal';

interface DashboardShellProps {
  onOpenPermissionSetup?: () => void;
}

export function DashboardShell({ onOpenPermissionSetup }: DashboardShellProps) {
  const {
    profile,
    privateInfo,
    settings,
    conversations,
    notifications,
    incomingRequests,
    isOnline,
    dataError,
    clearDataError,
    logout,
  } = useAuth();
  const { statuses, preferredAudioId, acquireMicrophone, openPermissionPrompt } = usePermissions();

  const [activeTab, setActiveTab] = useState<AppNavTab>('chats');
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>('account');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [outgoingCall, setOutgoingCall] = useState<OutgoingCallRequest | null>(null);
  const [pendingVideoCall, setPendingVideoCall] = useState<OutgoingCallRequest | null>(null);
  const [isCallActive, setIsCallActive] = useState(false);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const clearOutgoingCall = useCallback(() => setOutgoingCall(null), []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setNotifOpen(false);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab('chats');
        window.setTimeout(() => {
          document.getElementById('pulse-chat-search')?.focus();
        }, 40);
        return;
      }

      if (!isInput && e.key === '/' && activeTab === 'chats') {
        e.preventDefault();
        document.getElementById('pulse-chat-search')?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab]);

  if (!profile) return null;

  const currentTheme = settings?.theme ?? 'dark';
  const handleQuickThemeToggle = () => {
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
    void updateUserSettings(profile.uid, {
      readReceipts: settings?.readReceipts ?? true,
      typingIndicators: settings?.typingIndicators ?? true,
      showOnlineStatus: settings?.showOnlineStatus ?? true,
      enterToSend: settings?.enterToSend ?? true,
      compactMode: settings?.compactMode ?? false,
      theme: nextTheme,
      lastSeenVisibility: settings?.lastSeenVisibility ?? 'everyone',
      soundEnabled: settings?.soundEnabled ?? true,
      browserNotifications: settings?.browserNotifications ?? false,
      e2eeEnabled: settings?.e2eeEnabled ?? true,
      discoverableById: settings?.discoverableById ?? profile.discoverableById ?? true,
      discoverableByUsername: settings?.discoverableByUsername ?? profile.discoverableByUsername ?? true,
      keepEmailPrivate: settings?.keepEmailPrivate ?? privateInfo?.keepEmailPrivate ?? true,
      keepPhonePrivate: settings?.keepPhonePrivate ?? privateInfo?.keepPhonePrivate ?? true,
    }).catch(() => {});
  };

  const totalUnread = conversations.reduce(
    (sum, c) => sum + (c.archived ? 0 : c.unreadCount || 0),
    0
  );
  const pendingRequestsCount = incomingRequests.filter((r) => r.status === 'pending').length;
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  const openConversation = (convId: string) => {
    setSelectedConversationId(convId);
    setActiveTab('chats');
    setMobileMenuOpen(false);
  };

  const handleOpenSettings = (category: SettingsCategory = 'account') => {
    setSettingsCategory(category);
    setActiveTab('settings');
    setMobileMenuOpen(false);
  };

  const initiateCall = async (req: OutgoingCallRequest) => {
    setCallNotice(null);
    if (isCallActive || pendingVideoCall || outgoingCall) {
      setCallNotice('Another call is already active. End the current call before starting a new one.');
      return;
    }

    if (req.callType === 'video') {
      setPendingVideoCall(req);
      return;
    }

    if (statuses.microphone !== 'granted') {
      const confirmed = await openPermissionPrompt({
        kind: 'voice-call',
        title: `Voice call with ${req.peer.displayName}`,
        description:
          'PULSE needs access to your microphone to transmit audio during this peer-to-peer voice call.',
        confirmLabel: 'Allow Microphone & Call',
      });
      if (!confirmed) return;
    }

    const micRes = await acquireMicrophone(preferredAudioId || undefined);
    if (!micRes.stream) {
      setCallNotice(micRes.error || 'Unable to access microphone for voice call.');
      return;
    }

    setOutgoingCall({ ...req, preacquiredStream: micRes.stream });
  };

  const handleStartCallFromChat = (
    peer: UserProfile,
    callType: 'voice' | 'video',
    conversationId: string
  ) => {
    void initiateCall({ peer, callType, conversationId });
  };

  const handleNotificationNavigate = (item: NotificationItem) => {
    if (item.targetId) {
      openConversation(item.targetId);
    } else if (item.type === 'call_missed') {
      setActiveTab('calls');
    }
  };

  const coreNavItems: Array<{
    id: AppNavTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnread },
    { id: 'find', label: 'Discover', icon: UserSearch, badge: pendingRequestsCount },
    { id: 'calls', label: 'Calls', icon: Phone },
    { id: 'status', label: 'Status', icon: CircleDot },
    { id: 'communities', label: 'Spaces', icon: Globe },
    { id: 'assistant', label: 'Copilot', icon: Bot },
  ];

  const directoryNavItems: Array<{
    id: AppNavTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    { id: 'contacts', label: 'Contacts', icon: Contact2 },
    { id: 'groups', label: 'Groups', icon: Users },
  ];

  const allMobileItems: Array<{
    id: AppNavTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    ...coreNavItems,
    ...directoryNavItems,
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const primaryMobileTabs: Array<{
    id: AppNavTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnread },
    { id: 'find', label: 'Find', icon: UserSearch, badge: pendingRequestsCount },
    { id: 'calls', label: 'Calls', icon: Phone },
    { id: 'assistant', label: 'AI', icon: Bot },
  ];

  const secondaryMobileTabs = allMobileItems.filter(
    (item) => !primaryMobileTabs.some((p) => p.id === item.id)
  );
  const isSecondaryActive = secondaryMobileTabs.some((t) => t.id === activeTab);
  const isMobileChatOpen = activeTab === 'chats' && selectedConversationId !== null;

  const renderRailButton = (item: {
    id: AppNavTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <div key={item.id} className="relative group/nav flex items-center justify-center w-full">
        {active && (
          <motion.span
            layoutId="pulse-rail-active"
            transition={{ type: 'spring', stiffness: 450, damping: 35 }}
            aria-hidden="true"
            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--p-accent)]"
          />
        )}
        <button
          type="button"
          onClick={() => setActiveTab(item.id)}
          title={item.label}
          aria-label={item.label}
          className={`relative h-10 w-10 rounded-xl flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
            active
              ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] border border-[var(--p-accent-border)] shadow-[var(--p-shadow-sm)]'
              : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] border border-transparent'
          }`}
        >
          <Icon className="w-[18px] h-[18px]" />
          {item.badge && item.badge > 0 ? (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--p-signal-solid)] text-[#06121A] text-[10px] font-bold font-mono-tabular flex items-center justify-center shadow-sm">
              {item.badge > 99 ? '99+' : item.badge}
            </span>
          ) : null}
        </button>
        <span className="pointer-events-none hidden md:group-hover/nav:flex items-center whitespace-nowrap absolute left-[64px] z-40 px-2.5 py-1 rounded-lg bg-[var(--p-elevated)] border border-[var(--p-border-strong)] text-[11px] font-medium text-[var(--p-text)] shadow-[var(--p-shadow-md)]">
          {item.label}
        </span>
      </div>
    );
  };

  return (
    <div className="pulse-shell h-screen w-screen overflow-hidden bg-[var(--p-bg)] text-[var(--p-text)] flex flex-col md:flex-row">
      {/* Desktop Navigation Rail */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex flex-col items-center justify-between w-[74px] py-3.5 border-r border-[var(--p-border)] bg-[var(--p-rail)] shrink-0 z-20"
      >
        <div className="w-full flex flex-col items-center gap-3 overflow-y-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            className="rounded-xl p-0.5 hover:scale-[1.03] active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            title="PULSE Home"
            aria-label="PULSE Home"
          >
            <PulseLogo size="md" />
          </button>

          <div className="w-8 h-px bg-[var(--p-border)] my-0.5" />

          <div className="w-full flex flex-col items-center gap-1">
            {coreNavItems.map(renderRailButton)}
          </div>

          <div className="w-8 h-px bg-[var(--p-border)] my-0.5" />

          <div className="w-full flex flex-col items-center gap-1">
            {directoryNavItems.map(renderRailButton)}
          </div>
        </div>

        <div className="w-full flex flex-col items-center gap-1.5 pt-2.5 border-t border-[var(--p-border)]">
          <div className="relative group/nav flex items-center justify-center w-full">
            <button
              type="button"
              onClick={handleQuickThemeToggle}
              title={currentTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={currentTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="h-10 w-10 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-signal)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              {currentTheme === 'dark' ? (
                <Sun className="w-[17px] h-[17px]" />
              ) : (
                <Moon className="w-[17px] h-[17px]" />
              )}
            </button>
            <span className="pointer-events-none hidden md:group-hover/nav:flex items-center whitespace-nowrap absolute left-[64px] z-40 px-2.5 py-1 rounded-lg bg-[var(--p-elevated)] border border-[var(--p-border-strong)] text-[11px] font-medium text-[var(--p-text)] shadow-[var(--p-shadow-md)]">
              {currentTheme === 'dark' ? 'Daylight Theme' : 'Obsidian Theme'}
            </span>
          </div>

          <div className="relative group/nav flex items-center justify-center w-full">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              title="Notifications"
              aria-label="Notifications"
              className={`relative h-10 w-10 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                notifOpen
                  ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] border border-[var(--p-accent-border)]'
                  : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] border border-transparent'
              }`}
            >
              <Bell className="w-[17px] h-[17px]" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--p-accent)] text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center">
                  {unreadNotifs > 9 ? '9+' : unreadNotifs}
                </span>
              )}
            </button>
            <span className="pointer-events-none hidden md:group-hover/nav:flex items-center whitespace-nowrap absolute left-[64px] z-40 px-2.5 py-1 rounded-lg bg-[var(--p-elevated)] border border-[var(--p-border-strong)] text-[11px] font-medium text-[var(--p-text)] shadow-[var(--p-shadow-md)]">
              Alerts
            </span>
          </div>

          <div className="relative group/nav flex items-center justify-center w-full">
            {activeTab === 'settings' && (
              <motion.span
                layoutId="pulse-rail-active"
                transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                aria-hidden="true"
                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--p-accent)]"
              />
            )}
            <button
              type="button"
              onClick={() => handleOpenSettings('account')}
              title="Settings"
              aria-label="Settings"
              className={`h-10 w-10 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                activeTab === 'settings'
                  ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] border border-[var(--p-accent-border)]'
                  : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] border border-transparent'
              }`}
            >
              <Settings className="w-[17px] h-[17px]" />
            </button>
            <span className="pointer-events-none hidden md:group-hover/nav:flex items-center whitespace-nowrap absolute left-[64px] z-40 px-2.5 py-1 rounded-lg bg-[var(--p-elevated)] border border-[var(--p-border-strong)] text-[11px] font-medium text-[var(--p-text)] shadow-[var(--p-shadow-md)]">
              Settings
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            title={`${profile.displayName} (@${profile.username})`}
            aria-label="Profile"
            className={`mt-1 rounded-xl p-0.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
              activeTab === 'profile' ? 'ring-2 ring-[var(--p-accent)]' : 'hover:opacity-90'
            }`}
          >
            <Avatar
              name={profile.displayName}
              preset={profile.avatarPreset}
              photoDataUrl={profile.photoDataUrl}
              status={profile.status}
              size="sm"
            />
          </button>

          <button
            type="button"
            onClick={logout}
            title="Sign Out"
            aria-label="Sign Out"
            className="h-9 w-9 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {!isOnline && (
          <div className="bg-[var(--p-warning-soft)] border-b border-[var(--p-border)] px-4 py-2 text-xs text-[var(--p-warning)] flex items-center gap-2 shrink-0">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>You are currently offline. Messages will sync automatically when reconnected.</span>
          </div>
        )}

        {(dataError || callNotice) && (
          <div className="bg-[var(--p-danger-soft)] border-b border-[var(--p-border)] px-4 py-2.5 text-xs text-[var(--p-danger)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {callNotice || (dataError ? parseFirestoreErrorMessage(new Error(dataError)) : '')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                clearDataError();
                setCallNotice(null);
              }}
              aria-label="Dismiss alert"
              className="opacity-75 hover:opacity-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {activeTab === 'chats' && (
            <>
              <div
                className={`${
                  selectedConversationId ? 'hidden md:block' : 'block'
                } w-full md:w-[330px] lg:w-[360px] h-full shrink-0`}
              >
                <ChatListPanel
                  selectedConversationId={selectedConversationId}
                  onSelectConversation={(id) => setSelectedConversationId(id)}
                  onOpenNewChat={() => setNewChatOpen(true)}
                  onOpenNewGroup={() => setNewGroupOpen(true)}
                  onOpenStatus={() => setActiveTab('status')}
                  onOpenAssistant={() => setActiveTab('assistant')}
                />
              </div>

              <div
                className={`${
                  selectedConversationId ? 'flex' : 'hidden md:flex'
                } flex-1 h-full min-w-0`}
              >
                {selectedConversationId ? (
                  <ChatWorkspace
                    conversationId={selectedConversationId}
                    onBackMobile={() => setSelectedConversationId(null)}
                    onConversationClosed={() => setSelectedConversationId(null)}
                    onStartCall={handleStartCallFromChat}
                  />
                ) : (
                  <DashboardEmptyState
                    onOpenNewChat={() => setNewChatOpen(true)}
                    onOpenNewGroup={() => setNewGroupOpen(true)}
                    onGoToFind={() => setActiveTab('find')}
                    onGoToAssistant={() => setActiveTab('assistant')}
                  />
                )}
              </div>
            </>
          )}

          {activeTab === 'find' && (
            <div className="flex-1 h-full min-w-0">
              <FindPeopleView onOpenConversation={openConversation} />
            </div>
          )}

          {activeTab === 'calls' && (
            <div className="flex-1 h-full min-w-0">
              <CallsView onStartCall={(req) => void initiateCall(req)} />
            </div>
          )}

          {activeTab === 'status' && (
            <div className="flex-1 h-full min-w-0">
              <StatusView onOpenConversation={openConversation} />
            </div>
          )}

          {activeTab === 'communities' && (
            <div className="flex-1 h-full min-w-0">
              <CommunitiesView onOpenChannelConversation={openConversation} />
            </div>
          )}

          {activeTab === 'assistant' && (
            <div className="flex-1 h-full min-w-0">
              <AssistantView onOpenConversation={openConversation} />
            </div>
          )}

          {activeTab === 'contacts' && (
            <div className="flex-1 h-full min-w-0">
              <ContactsView onOpenConversation={openConversation} />
            </div>
          )}

          {activeTab === 'groups' && (
            <div className="flex-1 h-full min-w-0">
              <GroupsView
                onOpenGroup={openConversation}
                onCreateGroup={() => setNewGroupOpen(true)}
              />
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="flex-1 h-full min-w-0">
              <ProfileView onNavigateSettings={handleOpenSettings} />
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="flex-1 h-full min-w-0">
              <SettingsView
                initialCategory={settingsCategory}
                onOpenPermissionSetup={onOpenPermissionSetup}
              />
            </div>
          )}
        </div>

        {/* Mobile Bottom Navigation Bar */}
        {!isMobileChatOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[var(--p-border)] bg-[var(--p-rail)]/95 backdrop-blur-xl px-2 pt-1.5 pb-safe grid grid-cols-5 gap-1 shrink-0"
          >
            {primaryMobileTabs.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`relative min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'text-[var(--p-accent-text)] bg-[var(--p-accent-soft)]'
                      : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
                  }`}
                >
                  <Icon className="w-[17px] h-[17px]" />
                  <span>{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--p-signal-solid)] text-[#06121A] text-[9px] font-bold font-mono-tabular flex items-center justify-center">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`relative min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
                isSecondaryActive || mobileMenuOpen
                  ? 'text-[var(--p-accent-text)] bg-[var(--p-accent-soft)]'
                  : 'text-[var(--p-muted)] hover:text-[var(--p-text)]'
              }`}
            >
              <Menu className="w-[17px] h-[17px]" />
              <span>More</span>
              {unreadNotifs > 0 && (
                <span className="absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--p-accent)] text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center">
                  {unreadNotifs > 9 ? '9+' : unreadNotifs}
                </span>
              )}
            </button>
          </nav>
        )}
      </div>

      {/* Mobile Secondary Menu Sheet */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            key="mobile-more-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="md:hidden fixed inset-0 z-50 bg-[var(--p-backdrop)] backdrop-blur-sm flex items-end"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 36 }}
              className="w-full rounded-t-3xl border-t border-[var(--p-border-strong)] bg-[var(--p-panel)] px-5 pt-3 pb-safe space-y-4 shadow-[var(--p-shadow-lg)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto w-10 h-1 rounded-full bg-[var(--p-border-strong)]" />

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={profile.displayName}
                    preset={profile.avatarPreset}
                    photoDataUrl={profile.photoDataUrl}
                    status={profile.status}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--p-text)] truncate">
                      {profile.displayName}
                    </p>
                    <p className="text-xs font-mono-tabular text-[var(--p-signal)] truncate">
                      @{profile.username}
                      {profile.pulseId ? ` · ${profile.pulseId}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleQuickThemeToggle}
                    aria-label="Toggle theme"
                    className="min-h-[40px] min-w-[40px] rounded-xl p-btn-secondary flex items-center justify-center"
                  >
                    {currentTheme === 'dark' ? (
                      <Sun className="w-4 h-4 text-[var(--p-signal)]" />
                    ) : (
                      <Moon className="w-4 h-4 text-[var(--p-accent-text)]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {secondaryMobileTabs.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`min-h-[58px] p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[var(--p-accent-soft)] border-[var(--p-accent-border)] text-[var(--p-accent-text)]'
                          : 'p-card text-[var(--p-text-secondary)] hover:bg-[var(--p-surface-hover)]'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-[var(--p-signal)]" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 pb-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setNotifOpen(true);
                  }}
                  className="min-h-[44px] px-4 rounded-xl p-btn-secondary text-xs font-medium flex items-center justify-center gap-2"
                >
                  <Bell className="w-4 h-4 text-[var(--p-signal)]" />
                  Alerts {unreadNotifs > 0 ? `(${unreadNotifs})` : ''}
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="min-h-[44px] px-4 rounded-xl border border-rose-500/30 bg-[var(--p-danger-soft)] text-xs font-semibold text-[var(--p-danger)] flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <NewChatModal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        onConversationOpened={openConversation}
      />

      <CreateGroupModal
        open={newGroupOpen}
        onClose={() => setNewGroupOpen(false)}
        onGroupCreated={openConversation}
      />

      <NotificationsPopover
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onNavigateTarget={handleNotificationNavigate}
      />

      <VideoCallPreviewModal
        request={pendingVideoCall}
        onCancel={() => setPendingVideoCall(null)}
        onConfirmStart={(confirmedReq) => {
          setPendingVideoCall(null);
          setOutgoingCall(confirmedReq);
        }}
      />

      <CallOverlay
        outgoingRequest={outgoingCall}
        onClearOutgoing={clearOutgoingCall}
        onCallActiveChange={setIsCallActive}
      />
    </div>
  );
}
