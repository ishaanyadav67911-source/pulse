import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Camera,
  CheckCircle2,
  HelpCircle,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Square,
  XCircle,
} from 'lucide-react';
import { stopMediaStream, usePermissions } from '../context/PermissionContext';
import {
  getBrowserSettingsInstructions,
  PERMISSION_STATUS_LABELS,
  PermissionStatus,
} from '../lib/permissions';

interface PermissionOnboardingViewProps {
  userName: string;
  onComplete: () => void;
}

function StatusReadout({ status }: { status: PermissionStatus }) {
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

export function PermissionOnboardingView({
  userName,
  onComplete,
}: PermissionOnboardingViewProps) {
  const {
    capabilities,
    statuses,
    preferredAudioId,
    preferredVideoId,
    acquireMicrophone,
    acquireCamera,
    requestNotifications,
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

  const [notifMsg, setNotifMsg] = useState<string | null>(null);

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

  const handleFinish = () => {
    stopMicTest();
    stopCamTest();
    onComplete();
  };

  const handleMicAction = async () => {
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
      // Visualizer optional
    }
  };

  const handleCamAction = async (overrideFacing?: 'user' | 'environment') => {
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

  const handleNotifications = async () => {
    setNotifMsg(null);
    if (statuses.notifications === 'denied') {
      setNotifMsg(getBrowserSettingsInstructions('notifications'));
      return;
    }
    const next = await requestNotifications();
    if (next === 'granted') {
      setNotifMsg('Notifications enabled for incoming messages and calls.');
    } else if (next === 'denied') {
      setNotifMsg(getBrowserSettingsInstructions('notifications'));
    } else if (next === 'unsupported') {
      setNotifMsg('Browser notifications are unavailable in this environment.');
    } else {
      setNotifMsg('Notification request dismissed. You can enable it anytime in Settings.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text)] flex flex-col justify-center py-8 px-4 sm:px-6 overflow-y-auto">
      <div className="max-w-3xl w-full mx-auto space-y-6">
        <header className="space-y-2.5">
          <p className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] font-medium text-[var(--p-signal)]">
            Device Setup · {userName}
          </p>
          <h1
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--p-text)]"
            style={{ textWrap: 'balance' }}
          >
            Welcome to a better way to connect.
          </h1>
          <p className="text-sm sm:text-base text-[var(--p-text-secondary)] leading-relaxed max-w-2xl">
            Set up your PULSE experience. You control what your device shares.
          </p>
        </header>

        {!capabilities.isSecureContext && (
          <div className="rounded-2xl border border-amber-400/30 bg-[var(--p-warning-soft)] p-4 text-xs text-[var(--p-warning)] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Media hardware permissions require HTTPS or localhost. You can still skip ahead and use
              PULSE text messaging, groups, communities, and AI tools right away.
            </p>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          {/* Card 1: Microphone */}
          <section className="p-card rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="h-10 w-10 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)] shrink-0">
                  <Mic className="w-5 h-5" />
                </div>
                <StatusReadout status={statuses.microphone} />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--p-text)]">Microphone</h2>
                <p className="text-xs text-[var(--p-text-secondary)] mt-1 leading-relaxed">
                  Used for voice messages, 1-to-1 voice calls, and video call audio. Tracks stop
                  immediately after any recording or test ends.
                </p>
              </div>
              {testingMic && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-[11px] text-[var(--p-muted)]">
                    <span>Input level</span>
                    <span className="font-mono-tabular text-[var(--p-signal)]">{micLevel}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--p-surface)] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#6658F6] to-cyan-400 transition-all duration-75"
                      style={{ width: `${Math.max(4, micLevel)}%` }}
                    />
                  </div>
                </div>
              )}
              {micError && (
                <p className="text-xs text-[var(--p-danger)] bg-[var(--p-danger-soft)] border border-rose-500/25 rounded-xl p-2.5">
                  {micError}
                </p>
              )}
              {!micError && statuses.microphone === 'denied' && (
                <p className="text-xs text-[var(--p-danger)] bg-[var(--p-danger-soft)] border border-rose-500/25 rounded-xl p-2.5 leading-relaxed">
                  {getBrowserSettingsInstructions('microphone')}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={statuses.microphone === 'unsupported'}
              onClick={() => void handleMicAction()}
              className={`min-h-[44px] w-full px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                testingMic ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'p-btn-secondary'
              }`}
            >
              {testingMic ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  Stop Microphone Test
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                  {statuses.microphone === 'granted'
                    ? 'Test Microphone'
                    : statuses.microphone === 'denied' || statuses.microphone === 'not-granted'
                    ? 'Retry Microphone'
                    : 'Allow & Test Microphone'}
                </>
              )}
            </button>
          </section>

          {/* Card 2: Camera */}
          <section className="p-card rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="h-10 w-10 rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] flex items-center justify-center text-[var(--p-signal)] shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <StatusReadout status={statuses.camera} />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--p-text)]">Camera</h2>
                <p className="text-xs text-[var(--p-text-secondary)] mt-1 leading-relaxed">
                  Used for video calls and optional profile photo snapshots. Always shows a preview
                  before a video call starts.
                </p>
              </div>
              {testingCam && (
                <div className="relative rounded-xl overflow-hidden border border-[var(--p-border-strong)] bg-black">
                  <video
                    ref={camVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-36 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleCamAction(camFacing === 'user' ? 'environment' : 'user')
                    }
                    className="absolute bottom-2 right-2 px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 text-[11px] font-medium text-white inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Switch
                  </button>
                </div>
              )}
              {camError && (
                <p className="text-xs text-[var(--p-danger)] bg-[var(--p-danger-soft)] border border-rose-500/25 rounded-xl p-2.5">
                  {camError}
                </p>
              )}
              {!camError && statuses.camera === 'denied' && (
                <p className="text-xs text-[var(--p-danger)] bg-[var(--p-danger-soft)] border border-rose-500/25 rounded-xl p-2.5 leading-relaxed">
                  {getBrowserSettingsInstructions('camera')}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={statuses.camera === 'unsupported'}
              onClick={() => void handleCamAction()}
              className={`min-h-[44px] w-full px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                testingCam ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'p-btn-secondary'
              }`}
            >
              {testingCam ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  Stop Camera Test
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                  {statuses.camera === 'granted'
                    ? 'Preview Camera'
                    : statuses.camera === 'denied' || statuses.camera === 'not-granted'
                    ? 'Retry Camera'
                    : 'Allow & Preview Camera'}
                </>
              )}
            </button>
          </section>

          {/* Card 3: Notifications */}
          <section className="p-card rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="h-10 w-10 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)] shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <StatusReadout status={statuses.notifications} />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--p-text)]">
                  Notifications
                </h2>
                <p className="text-xs text-[var(--p-text-secondary)] mt-1 leading-relaxed">
                  Receive desktop or mobile browser alerts for incoming messages and calls while
                  PULSE is open in another tab.
                </p>
              </div>
              {notifMsg && (
                <p className="text-xs text-[var(--p-signal)] bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] rounded-xl p-2.5 leading-relaxed">
                  {notifMsg}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={statuses.notifications === 'unsupported' || statuses.notifications === 'granted'}
              onClick={() => void handleNotifications()}
              className="p-btn-secondary min-h-[44px] w-full px-4 py-2.5 rounded-xl disabled:opacity-45 text-xs font-semibold inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
            >
              <Bell className="w-3.5 h-3.5 text-[var(--p-signal)]" />
              {statuses.notifications === 'granted'
                ? 'Notifications Enabled'
                : statuses.notifications === 'denied'
                ? 'View Unblock Steps'
                : 'Enable Notifications'}
            </button>
          </section>

          {/* Card 4: Additional Permissions & Local Control */}
          <section className="p-card rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="h-10 w-10 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] flex items-center justify-center text-[var(--p-text)] shrink-0">
                  <Sliders className="w-5 h-5" />
                </div>
                <span className="font-mono-tabular text-[11px] uppercase tracking-wider font-medium text-[var(--p-signal)]">
                  Zero-Trust
                </span>
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--p-text)]">
                  Additional permissions
                </h2>
                <ul className="text-xs text-[var(--p-text-secondary)] mt-2 space-y-1.5 leading-relaxed">
                  <li>
                    · File picker &amp; clipboard access are strictly browser-initiated on click.
                  </li>
                  <li>
                    · Default audio/video device preferences stay stored locally in your browser.
                  </li>
                  <li>
                    · Text messaging, groups, and AI features always work even if hardware access is
                    declined.
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[var(--p-muted)] pt-1">
              <ShieldCheck className="w-4 h-4 text-[var(--p-success)] shrink-0" />
              <span>Revisit or test permissions anytime in Settings → Permissions.</span>
            </div>
          </section>
        </div>

        <footer className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleFinish}
            className="p-btn-secondary min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
          >
            Skip for now
          </button>

          <button
            type="button"
            onClick={handleFinish}
            className="p-btn-primary min-h-[44px] px-6 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
          >
            Continue to PULSE
            <ArrowRight className="w-4 h-4" />
          </button>
        </footer>
      </div>
    </div>
  );
}
