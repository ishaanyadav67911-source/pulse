import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BrowserCapabilities,
  derivePermissionStatus,
  detectBrowserCapabilities,
  PermissionKind,
  PermissionRequestResult,
  PermissionStatus,
  queryBrowserPermissionState,
  requestCameraStream,
  requestMicrophoneStream,
  requestNotificationsStatus,
  stopMediaStream,
  wasPermissionAsked,
} from '../lib/permissions';

export interface PermissionPromptRequest {
  kind: 'microphone' | 'camera' | 'video-call' | 'voice-call';
  title: string;
  description: string;
  confirmLabel: string;
  allowCameraSwitch?: boolean;
}

interface PermissionContextValue {
  capabilities: BrowserCapabilities;
  statuses: Record<PermissionKind, PermissionStatus>;
  preferredAudioId: string;
  preferredVideoId: string;
  setPreferredAudioId: (id: string) => void;
  setPreferredVideoId: (id: string) => void;
  refreshPermissions: () => Promise<void>;
  acquireMicrophone: (deviceId?: string) => Promise<PermissionRequestResult>;
  acquireCamera: (options?: {
    deviceId?: string;
    facingMode?: 'user' | 'environment';
    includeAudio?: boolean;
  }) => Promise<PermissionRequestResult>;
  requestNotifications: () => Promise<PermissionStatus>;
  activePrompt: PermissionPromptRequest | null;
  openPermissionPrompt: (req: PermissionPromptRequest) => Promise<boolean>;
  resolvePermissionPrompt: (confirmed: boolean) => void;
}

const DEFAULT_CAPABILITIES: BrowserCapabilities = {
  isSecureContext: true,
  supportsMediaDevices: false,
  supportsGetUserMedia: false,
  supportsMediaRecorder: false,
  supportsNotifications: false,
  supportsPermissionsApi: false,
  hasMicHardware: null,
  hasCameraHardware: null,
  audioInputs: [],
  videoInputs: [],
};

const PermissionContext = createContext<PermissionContextValue | null>(null);

export function PermissionProvider({ children }: { children: React.ReactNode }) {
  const [capabilities, setCapabilities] = useState<BrowserCapabilities>(DEFAULT_CAPABILITIES);
  const [statuses, setStatuses] = useState<Record<PermissionKind, PermissionStatus>>({
    microphone: 'not-requested',
    camera: 'not-requested',
    notifications: 'not-requested',
  });
  const [preferredAudioId, setPreferredAudioIdState] = useState<string>(() => {
    try {
      return localStorage.getItem('pulse_pref_audio_id') || '';
    } catch {
      return '';
    }
  });
  const [preferredVideoId, setPreferredVideoIdState] = useState<string>(() => {
    try {
      return localStorage.getItem('pulse_pref_video_id') || '';
    } catch {
      return '';
    }
  });

  const [activePrompt, setActivePrompt] = useState<PermissionPromptRequest | null>(null);
  const [promptResolver, setPromptResolver] = useState<((confirmed: boolean) => void) | null>(null);

  const setPreferredAudioId = useCallback((id: string) => {
    setPreferredAudioIdState(id);
    try {
      localStorage.setItem('pulse_pref_audio_id', id);
    } catch {
      // Ignore storage failure
    }
  }, []);

  const setPreferredVideoId = useCallback((id: string) => {
    setPreferredVideoIdState(id);
    try {
      localStorage.setItem('pulse_pref_video_id', id);
    } catch {
      // Ignore storage failure
    }
  }, []);

  const refreshPermissions = useCallback(async () => {
    const caps = await detectBrowserCapabilities();
    setCapabilities(caps);

    const [micQuery, camQuery, notifQuery] = await Promise.all([
      queryBrowserPermissionState('microphone'),
      queryBrowserPermissionState('camera'),
      queryBrowserPermissionState('notifications'),
    ]);

    setStatuses((prev) => ({
      microphone:
        prev.microphone === 'granted' && micQuery === 'unknown'
          ? 'granted'
          : prev.microphone === 'denied' && micQuery === 'unknown'
          ? 'denied'
          : derivePermissionStatus({
              supported: caps.supportsGetUserMedia,
              browserState: micQuery,
              wasPreviouslyAsked: wasPermissionAsked('microphone'),
              hardwarePresent: caps.hasMicHardware,
            }),
      camera:
        prev.camera === 'granted' && camQuery === 'unknown'
          ? 'granted'
          : prev.camera === 'denied' && camQuery === 'unknown'
          ? 'denied'
          : derivePermissionStatus({
              supported: caps.supportsGetUserMedia,
              browserState: camQuery,
              wasPreviouslyAsked: wasPermissionAsked('camera'),
              hardwarePresent: caps.hasCameraHardware,
            }),
      notifications: derivePermissionStatus({
        supported: caps.supportsNotifications,
        browserState: notifQuery,
        wasPreviouslyAsked: wasPermissionAsked('notifications'),
      }),
    }));
  }, []);

  useEffect(() => {
    void refreshPermissions();

    const handleDeviceChange = () => {
      void refreshPermissions();
    };
    if (navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshPermissions();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (navigator.mediaDevices?.removeEventListener) {
        navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [refreshPermissions]);

  const acquireMicrophone = useCallback(
    async (deviceId?: string): Promise<PermissionRequestResult> => {
      const targetId = deviceId ?? (preferredAudioId || undefined);
      const res = await requestMicrophoneStream(targetId);
      setStatuses((prev) => ({ ...prev, microphone: res.status }));
      if (res.stream) {
        await refreshPermissions();
      }
      return res;
    },
    [preferredAudioId, refreshPermissions]
  );

  const acquireCamera = useCallback(
    async (options?: {
      deviceId?: string;
      facingMode?: 'user' | 'environment';
      includeAudio?: boolean;
    }): Promise<PermissionRequestResult> => {
      const res = await requestCameraStream({
        deviceId: options?.deviceId ?? (!options?.facingMode && preferredVideoId ? preferredVideoId : undefined),
        facingMode: options?.facingMode,
        includeAudio: options?.includeAudio,
      });
      setStatuses((prev) => ({
        ...prev,
        camera: res.status,
        ...(options?.includeAudio && res.stream ? { microphone: 'granted' } : {}),
      }));
      if (res.stream) {
        await refreshPermissions();
      }
      return res;
    },
    [preferredVideoId, refreshPermissions]
  );

  const requestNotifications = useCallback(async (): Promise<PermissionStatus> => {
    const next = await requestNotificationsStatus();
    setStatuses((prev) => ({ ...prev, notifications: next }));
    return next;
  }, []);

  const openPermissionPrompt = useCallback(
    (req: PermissionPromptRequest): Promise<boolean> => {
      return new Promise((resolve) => {
        setActivePrompt(req);
        setPromptResolver(() => resolve);
      });
    },
    []
  );

  const resolvePermissionPrompt = useCallback(
    (confirmed: boolean) => {
      setActivePrompt(null);
      if (promptResolver) {
        promptResolver(confirmed);
        setPromptResolver(null);
      }
    },
    [promptResolver]
  );

  // Clean up any dangling resolver if unmounted
  useEffect(() => {
    return () => {
      if (promptResolver) {
        promptResolver(false);
      }
    };
  }, [promptResolver]);

  return (
    <PermissionContext.Provider
      value={{
        capabilities,
        statuses,
        preferredAudioId,
        preferredVideoId,
        setPreferredAudioId,
        setPreferredVideoId,
        refreshPermissions,
        acquireMicrophone,
        acquireCamera,
        requestNotifications,
        activePrompt,
        openPermissionPrompt,
        resolvePermissionPrompt,
      }}
    >
      {children}
    </PermissionContext.Provider>
  );
}

export function usePermissions() {
  const ctx = useContext(PermissionContext);
  if (!ctx) {
    throw new Error('usePermissions must be used inside PermissionProvider');
  }
  return ctx;
}

export { stopMediaStream };
