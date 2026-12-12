import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  HelpCircle,
  Mic,
  RefreshCw,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import { stopMediaStream, usePermissions } from '../context/PermissionContext';
import {
  getBrowserSettingsInstructions,
  PERMISSION_STATUS_LABELS,
  PermissionKind,
  PermissionStatus,
} from '../lib/permissions';

function StatusBadge({ status }: { status: PermissionStatus }) {
  const label = PERMISSION_STATUS_LABELS[status];
  if (status === 'granted') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--p-success)]">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (status === 'denied') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--p-danger)]">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (status === 'unsupported') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--p-warning)]">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--p-text-secondary)]">
      <HelpCircle className="w-3.5 h-3.5 shrink-0 text-[var(--p-signal)]" />
      {label}
    </span>
  );
}

interface PermissionsPanelProps {
  compact?: boolean;
}

export function PermissionsPanel({ compact = false }: PermissionsPanelProps) {
  const {
    capabilities,
    statuses,
    preferredAudioId,
    preferredVideoId,
    acquireMicrophone,
    acquireCamera,
    requestNotifications,
    refreshPermissions,
  } = usePermissions();

  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const [testingCam, setTestingCam] = useState(false);
  const [camFacing, setCamFacing] = useState<'user' | 'environment'>('user');
  const [camError, setCamError] = useState<string | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);

  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  const stopMicTest = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    stopMediaStream(micStreamRef.current);
    micStreamRef.current = null;
    setTestingMic(false);
    setMicLevel(0);
  };

  const stopCamTest = () => {
    stopMediaStream(camStreamRef.current);
    camStreamRef.current = null;
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    setTestingCam(false);
  };

  useEffect(() => {
    return () => {
      stopMicTest();
      stopCamTest();
    };
  }, []);

  useEffect(() => {
    if (testingCam && camVideoRef.current && camStreamRef.current) {
      camVideoRef.current.srcObject = camStreamRef.current;
    }
  }, [testingCam]);

  const handleTestMicrophone = async () => {
    setMicError(null);
    if (testingMic) {
      stopMicTest();
      return;
    }
    const res = await acquireMicrophone(preferredAudioId || undefined);
    if (!res.stream) {
      setMicError(res.error || 'Unable to access microphone.');
      return;
    }
    micStreamRef.current = res.stream;
    setTestingMic(true);

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(res.stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i += 1) {
            const dev = Math.abs(data[i] - 128) / 128;
            if (dev > peak) peak = dev;
          }
          setMicLevel(Math.min(100, Math.round(peak * 220)));
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }
    } catch {
      // Stream granted even if Web Audio visualizer is unavailable
    }
  };

  const handleTestCamera = async (overrideFacing?: 'user' | 'environment') => {
    setCamError(null);
    if (testingCam && !overrideFacing) {
      stopCamTest();
      return;
    }
    if (testingCam && overrideFacing) {
      stopMediaStream(camStreamRef.current);
      camStreamRef.current = null;
    }

    const nextFacing = overrideFacing || camFacing;
    const res = await acquireCamera({
      deviceId: !overrideFacing && preferredVideoId ? preferredVideoId : undefined,
      facingMode: nextFacing,
      includeAudio: false,
    });
    if (!res.stream) {
      setTestingCam(false);
      setCamError(res.error || 'Unable to access camera.');
      return;
    }
    camStreamRef.current = res.stream;
    setCamFacing(nextFacing);
    setTestingCam(true);
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = res.stream;
    }
  };

  const handleEnableNotifications = async () => {
    setNotifFeedback(null);
    if (statuses.notifications === 'denied') {
      setNotifFeedback(getBrowserSettingsInstructions('notifications'));
      return;
    }
    const next = await requestNotifications();
    if (next === 'granted') {
      setNotifFeedback('Browser notifications granted. Alerts appear when PULSE is in a background tab.');
    } else if (next === 'denied') {
      setNotifFeedback(getBrowserSettingsInstructions('notifications'));
    } else if (next === 'unsupported') {
      setNotifFeedback('Notifications are not supported in this browser or context.');
    } else {
      setNotifFeedback('Notification prompt was dismissed without granting permission.');
    }
  };

  const rows: Array<{
    kind: PermissionKind;
    title: string;
    purpose: string;
    icon: typeof Mic;
    status: PermissionStatus;
  }> = [
    {
      kind: 'microphone',
      title: 'Microphone',
      purpose: 'Voice notes, 1-to-1 voice calls, and audio during video calls.',
      icon: Mic,
      status: statuses.microphone,
    },
    {
      kind: 'camera',
      title: 'Camera',
      purpose: 'Video calls and optional snapshot capture for your profile avatar.',
      icon: Camera,
      status: statuses.camera,
    },
    {
      kind: 'notifications',
      title: 'Notifications',
      purpose: 'Desktop/tab alerts for incoming messages and calls while tab is unfocused.',
      icon: Bell,
      status: statuses.notifications,
    },
  ];

  return (
    <div className="space-y-4">
      {!capabilities.isSecureContext && (
        <div className="rounded-xl bg-[var(--p-warning-soft)] border border-[var(--p-border)] p-3.5 text-xs text-[var(--p-warning)] flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            Media and notification permissions require HTTPS or localhost. Current context is not
            secure, so hardware access is disabled by the browser.
          </p>
        </div>
      )}

      <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--p-muted)]">
        <span>
          Browsers own hardware permissions. PULSE never changes OS/browser settings without your
          consent and text chat always works without mic or camera access.
        </span>
        <button
          type="button"
          onClick={() => void refreshPermissions()}
          className="inline-flex items-center gap-1.5 text-[var(--p-signal)] hover:opacity-80 font-medium whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Status
        </button>
      </div>

      <div className={compact ? 'space-y-3' : 'space-y-4'}>
        {rows.map((row) => {
          const Icon = row.icon;
          return (
            <div
              key={row.kind}
              className="p-card rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] flex items-center justify-center text-[var(--p-signal)] shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-sm font-semibold text-[var(--p-text)]">{row.title}</h3>
                      <span aria-hidden="true" className="text-[var(--p-muted)]">
                        ·
                      </span>
                      <StatusBadge status={row.status} />
                    </div>
                    <p className="text-xs text-[var(--p-muted)] mt-1 leading-relaxed">{row.purpose}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {row.kind === 'microphone' && (
                    <button
                      type="button"
                      disabled={row.status === 'unsupported'}
                      onClick={() => void handleTestMicrophone()}
                      className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-45 ${
                        testingMic
                          ? 'bg-rose-600 hover:bg-rose-500 text-white'
                          : row.status === 'not-granted' || row.status === 'denied'
                          ? 'p-btn-secondary'
                          : 'p-btn-primary'
                      }`}
                    >
                      {testingMic ? (
                        <>
                          <Square className="w-3.5 h-3.5" />
                          Stop Mic Test
                        </>
                      ) : row.status === 'not-granted' || row.status === 'denied' ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" />
                          Retry Microphone
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          Test Microphone
                        </>
                      )}
                    </button>
                  )}

                  {row.kind === 'camera' && (
                    <button
                      type="button"
                      disabled={row.status === 'unsupported'}
                      onClick={() => void handleTestCamera()}
                      className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-45 ${
                        testingCam
                          ? 'bg-rose-600 hover:bg-rose-500 text-white'
                          : row.status === 'not-granted' || row.status === 'denied'
                          ? 'p-btn-secondary'
                          : 'p-btn-primary'
                      }`}
                    >
                      {testingCam ? (
                        <>
                          <Square className="w-3.5 h-3.5" />
                          Stop Camera Test
                        </>
                      ) : row.status === 'not-granted' || row.status === 'denied' ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" />
                          Retry Camera
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5" />
                          Test Camera
                        </>
                      )}
                    </button>
                  )}

                  {row.kind === 'notifications' && (
                    <button
                      type="button"
                      disabled={row.status === 'unsupported' || row.status === 'granted'}
                      onClick={() => void handleEnableNotifications()}
                      className="p-btn-primary min-h-[40px] px-4 py-2 rounded-xl disabled:opacity-45 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      {row.status === 'granted'
                        ? 'Notifications Enabled'
                        : row.status === 'denied'
                        ? 'How to Unblock'
                        : row.status === 'not-granted'
                        ? 'Retry Notifications'
                        : 'Enable Notifications'}
                    </button>
                  )}
                </div>
              </div>

              {/* Microphone Live Input Meter */}
              {row.kind === 'microphone' && testingMic && (
                <div className="pt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--p-muted)]">
                    <span>Live microphone input check</span>
                    <span className="font-mono-tabular text-[var(--p-signal)]">{micLevel}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--p-surface-hover)] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[var(--p-accent)] to-[var(--p-signal-solid)] transition-all duration-75"
                      style={{ width: `${Math.max(4, micLevel)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Camera Live Preview */}
              {row.kind === 'camera' && testingCam && (
                <div className="pt-2 space-y-2">
                  <div className="relative rounded-xl overflow-hidden border border-[var(--p-border-strong)] bg-black max-w-sm">
                    <video
                      ref={camVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="w-full h-44 object-cover"
                    />
                    <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleTestCamera(camFacing === 'user' ? 'environment' : 'user')
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 text-[11px] font-medium text-white inline-flex items-center gap-1 border border-white/15"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Switch Camera
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Specific Error / Denied Instructions */}
              {row.kind === 'microphone' && micError && (
                <p className="text-xs text-[var(--p-danger)] bg-[var(--p-danger-soft)] border border-[var(--p-border)] rounded-xl p-3">
                  {micError}
                </p>
              )}
              {row.kind === 'camera' && camError && (
                <p className="text-xs text-[var(--p-danger)] bg-[var(--p-danger-soft)] border border-[var(--p-border)] rounded-xl p-3">
                  {camError}
                </p>
              )}
              {row.kind === 'notifications' && notifFeedback && (
                <p className="text-xs text-[var(--p-signal)] bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] rounded-xl p-3">
                  {notifFeedback}
                </p>
              )}
              {row.status === 'denied' && (
                <div className="text-xs text-[var(--p-danger)] bg-[var(--p-danger-soft)] border border-[var(--p-border)] rounded-xl p-3 leading-relaxed">
                  {getBrowserSettingsInstructions(row.kind)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
