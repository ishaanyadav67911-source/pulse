import React, { useEffect, useRef, useState } from 'react';
import {
  AtSign,
  Camera,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { stopMediaStream, usePermissions } from '../context/PermissionContext';
import { computeKeyFingerprint } from '../lib/crypto';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { compressImageToDataUrl } from '../lib/media';
import { normalizeUsername, validateDisplayName, validateUsername } from '../lib/validation';
import { changeUsername, updateUserProfile } from '../services/pulseService';
import { AvatarPreset, BLUEPRINT_LIMITS, UserStatus } from '../types/pulse';
import { Avatar, AVATAR_PRESET_STYLES } from './Avatar';
import { SettingsCategory } from './SettingsView';

const PRESETS: AvatarPreset[] = ['violet', 'cyan', 'obsidian', 'emerald', 'amber', 'rose'];

interface ProfileViewProps {
  onNavigateSettings?: (category: SettingsCategory) => void;
}

export function ProfileView({ onNavigateSettings }: ProfileViewProps) {
  const { profile, privateInfo, firebaseUser, myPublicKeyJwk } = useAuth();
  const { capabilities, statuses, acquireCamera, openPermissionPrompt } = usePermissions();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarPreset, setAvatarPreset] = useState<AvatarPreset>(profile?.avatarPreset || 'violet');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>(profile?.photoDataUrl || '');
  const [status, setStatus] = useState<UserStatus>(profile?.status || 'online');
  const [usernameInput, setUsernameInput] = useState(profile?.username || '');
  const [fingerprint, setFingerprint] = useState<string | null>(null);

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingUsername, setSavingUsername] = useState(false);
  const [copiedPulseId, setCopiedPulseId] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Camera snapshot capture modal
  const [cameraOpen, setCameraOpen] = useState(false);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);

  const stopCameraCapture = () => {
    stopMediaStream(cameraStreamRef.current);
    cameraStreamRef.current = null;
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      stopMediaStream(cameraStreamRef.current);
      cameraStreamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && cameraVideoRef.current && cameraStreamRef.current) {
      cameraVideoRef.current.srcObject = cameraStreamRef.current;
    }
  }, [cameraOpen]);

  const handleCopyPulseId = async () => {
    if (!profile?.pulseId) return;
    try {
      await navigator.clipboard.writeText(profile.pulseId);
      setCopiedPulseId(true);
      window.setTimeout(() => setCopiedPulseId(false), 2000);
    } catch {
      setError('Clipboard access unavailable. Please copy your PULSE ID manually.');
    }
  };

  useEffect(() => {
    if (!myPublicKeyJwk) return;
    void computeKeyFingerprint(myPublicKeyJwk).then(setFingerprint).catch(() => setFingerprint(null));
  }, [myPublicKeyJwk]);

  if (!profile) return null;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageToDataUrl(
        file,
        360,
        BLUEPRINT_LIMITS.MAX_AVATAR_DATA_BYTES
      );
      setPhotoDataUrl(compressed.dataUrl);
      setFeedback('Profile photo prepared. Click Save Profile to publish.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleOpenCameraCapture = async () => {
    setError(null);
    setFeedback(null);
    if (!capabilities.supportsGetUserMedia) {
      setError(
        !capabilities.isSecureContext
          ? 'Camera capture requires HTTPS or localhost. You can upload an image file instead.'
          : 'Camera capture is unavailable in this browser. You can upload an image file instead.'
      );
      return;
    }

    if (statuses.camera !== 'granted') {
      const ok = await openPermissionPrompt({
        kind: 'camera',
        title: 'Camera access for profile photo',
        description:
          'Take a quick snapshot for your PULSE profile picture. Camera tracks stop immediately after capture or closing.',
        confirmLabel: 'Allow Camera',
      });
      if (!ok) return;
    }

    const res = await acquireCamera({ facingMode: 'user', includeAudio: false });
    if (!res.stream) {
      setError(res.error || 'Unable to access camera.');
      return;
    }
    cameraStreamRef.current = res.stream;
    setCameraOpen(true);
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = res.stream;
    }
  };

  const handleCaptureSnapshot = () => {
    const video = cameraVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      stopCameraCapture();
      setError('Camera frame not ready yet. Please try again.');
      return;
    }

    const maxDim = 360;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(64, Math.round(video.videoWidth * scale));
    const height = Math.max(64, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      stopCameraCapture();
      setError('Unable to process snapshot.');
      return;
    }
    ctx.drawImage(video, 0, 0, width, height);

    let quality = 0.85;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > BLUEPRINT_LIMITS.MAX_AVATAR_DATA_BYTES && quality > 0.3) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    stopCameraCapture();
    setPhotoDataUrl(dataUrl);
    setFeedback('Camera snapshot captured. Click Save Profile to publish.');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const err = validateDisplayName(displayName);
    if (err) {
      setError(err);
      return;
    }

    setSavingProfile(true);
    try {
      await updateUserProfile(profile.uid, {
        displayName,
        bio,
        avatarPreset,
        status,
        photoDataUrl,
      });
      setFeedback('Profile details updated.');
    } catch (err2) {
      setError(parseFirestoreErrorMessage(err2));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const clean = normalizeUsername(usernameInput);
    const err = validateUsername(clean);
    if (err) {
      setError(err);
      return;
    }
    if (clean === profile.username) {
      setFeedback('Username is unchanged.');
      return;
    }

    setSavingUsername(true);
    try {
      await changeUsername(profile.uid, profile.username, clean);
      setUsernameInput(clean);
      setFeedback(`Username updated to @${clean}.`);
    } catch (err2) {
      setError(parseFirestoreErrorMessage(err2));
    } finally {
      setSavingUsername(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--p-bg)] p-5 sm:p-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[var(--p-text)]">User Profile</h1>
            <p className="text-sm text-[var(--p-muted)] mt-1">
              Manage your public identity, profile picture, bio, availability status, and unique handle.
            </p>
          </div>

          {onNavigateSettings && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateSettings('privacy')}
                className="p-btn-secondary min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Shield className="w-3.5 h-3.5 text-[var(--p-signal)]" />
                Privacy
              </button>
              <button
                type="button"
                onClick={() => onNavigateSettings('permissions')}
                className="p-btn-secondary min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Sliders className="w-3.5 h-3.5 text-[var(--p-accent-text)]" />
                Permissions
              </button>
            </div>
          )}
        </div>

        {/* Identity Card */}
        <div className="p-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar
              name={displayName || profile.displayName}
              preset={avatarPreset}
              photoDataUrl={photoDataUrl || undefined}
              status={status}
              size="xl"
            />
            <div className="min-w-0 space-y-1">
              <h2 className="font-display text-xl font-semibold text-[var(--p-text)] truncate">
                {displayName || profile.displayName}
              </h2>
              <p className="text-sm text-[var(--p-signal)] font-medium">@{profile.username}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--p-muted)] pt-1">
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5" />
                  {privateInfo?.email || firebaseUser?.email}
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--p-success)] font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified Account
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="p-btn-secondary min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--p-signal)]" />
              Upload
            </button>
            <button
              type="button"
              onClick={() => void handleOpenCameraCapture()}
              className="p-btn-secondary min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5 text-[var(--p-accent-text)]" />
              Take Photo
            </button>
            {photoDataUrl && (
              <button
                type="button"
                onClick={() => setPhotoDataUrl('')}
                title="Remove photo"
                aria-label="Remove profile photo"
                className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-[var(--p-border)] text-[var(--p-muted)] hover:text-[var(--p-danger)] hover:bg-[var(--p-danger-soft)] flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Camera Snapshot Drawer */}
        {cameraOpen && (
          <div className="p-card-elevated rounded-2xl border border-[var(--p-accent-border)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[var(--p-text)]">
                Capture Profile Photo
              </h3>
              <button
                type="button"
                onClick={stopCameraCapture}
                aria-label="Close camera capture"
                className="p-1.5 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video
              ref={cameraVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full max-w-sm rounded-xl border border-[var(--p-border-strong)] bg-black aspect-video object-cover mx-auto"
            />
            <div className="flex justify-center gap-2.5">
              <button
                type="button"
                onClick={stopCameraCapture}
                className="p-btn-secondary min-h-[40px] px-4 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCaptureSnapshot}
                className="p-btn-primary min-h-[40px] px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                Capture Snapshot
              </button>
            </div>
          </div>
        )}

        {/* Permanent PULSE ID Section */}
        <section className="p-card rounded-2xl border border-[var(--p-signal-border)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-[var(--p-signal)] shrink-0" />
              <h3 className="font-display text-sm font-semibold text-[var(--p-text)]">Permanent PULSE ID</h3>
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--p-muted)]">
                <Lock className="w-3 h-3" />
                Locked
              </span>
            </div>
            <p className="font-mono-tabular text-xl sm:text-2xl font-bold tracking-wider text-[var(--p-signal)]">
              {profile.pulseId || 'Assigning permanent ID...'}
            </p>
            <p className="text-xs text-[var(--p-muted)] leading-relaxed">
              Your PULSE ID is permanently bound to your account, cannot be changed or edited, and
              will never be reassigned even if an account is deleted.
            </p>
          </div>

          <button
            type="button"
            disabled={!profile.pulseId}
            onClick={() => void handleCopyPulseId()}
            className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[var(--p-signal-soft)] hover:bg-[var(--p-signal)] hover:text-white border border-[var(--p-signal-border)] disabled:opacity-50 text-[var(--p-signal)] text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition-colors"
          >
            {copiedPulseId ? (
              <>
                <Check className="w-4 h-4" />
                Copied PULSE ID
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy PULSE ID
              </>
            )}
          </button>
        </section>

        {fingerprint && (
          <div className="p-card rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--p-text-secondary)]">
              <KeyRound className="w-4 h-4 text-[var(--p-signal)] shrink-0" />
              <span>Your ECDH P-256 Key Fingerprint</span>
            </div>
            <span className="text-xs font-mono-tabular text-[var(--p-signal)] font-medium">{fingerprint}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-[var(--p-border)] p-3.5 text-xs text-[var(--p-danger)]">
            {error}
          </div>
        )}
        {feedback && (
          <div className="rounded-xl bg-[var(--p-signal-soft)] border border-[var(--p-signal-border)] p-3.5 text-xs text-[var(--p-signal)] font-medium">
            {feedback}
          </div>
        )}

        {/* Profile Form */}
        <form
          onSubmit={handleSaveProfile}
          className="p-card rounded-2xl p-6 space-y-5"
        >
          <h3 className="font-display text-base font-semibold text-[var(--p-text)]">Public Profile</h3>

          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="block text-xs font-medium text-[var(--p-text-secondary)]">
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
              required
              className="p-input w-full min-h-[42px] px-4 py-2.5 rounded-xl text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-bio" className="block text-xs font-medium text-[var(--p-text-secondary)]">
              Bio / About
            </label>
            <textarea
              id="profile-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.BIO_MAX}
              placeholder="Share what you are working on..."
              className="p-input w-full px-4 py-2.5 rounded-xl text-sm resize-none"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--p-text-secondary)]">Availability Status</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'online', label: 'Online' },
                  { id: 'away', label: 'Away' },
                  { id: 'offline', label: 'Appear Offline' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-medium border transition-colors ${
                    status === opt.id
                      ? 'bg-[var(--p-accent-soft)] border-[var(--p-accent-border)] text-[var(--p-accent-text)] font-semibold'
                      : 'bg-[var(--p-surface)] border-[var(--p-border)] text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--p-text-secondary)]">Avatar Accent</span>
            <div className="grid grid-cols-6 gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAvatarPreset(preset)}
                  className={`h-11 rounded-xl flex items-center justify-center transition-transform ${
                    AVATAR_PRESET_STYLES[preset].bg
                  } ${
                    avatarPreset === preset
                      ? 'ring-2 ring-[var(--p-accent)] ring-offset-2 ring-offset-[var(--p-card)] scale-105'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {avatarPreset === preset && <Check className="w-4 h-4 text-white drop-shadow" />}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="p-btn-primary min-h-[42px] px-5 py-2.5 rounded-xl disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-2"
            >
              {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Profile
            </button>
          </div>
        </form>

        {/* Username Swap Form */}
        <form
          onSubmit={handleSaveUsername}
          className="p-card rounded-2xl p-6 space-y-4"
        >
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--p-text)]">Change Username</h3>
            <p className="text-xs text-[var(--p-muted)] mt-1">
              Updates your unique handle atomically in the username registry.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <AtSign className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={usernameInput}
                onChange={(e) =>
                  setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                }
                minLength={BLUEPRINT_LIMITS.USERNAME_MIN}
                maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                required
                className="p-input w-full min-h-[42px] pl-10 pr-4 py-2.5 rounded-xl text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingUsername || normalizeUsername(usernameInput) === profile.username}
              className="p-btn-secondary min-h-[42px] px-5 py-2.5 rounded-xl disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingUsername && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Update Handle
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
