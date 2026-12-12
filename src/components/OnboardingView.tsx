import React, { useState } from 'react';
import { AtSign, Check, Fingerprint, Loader2, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { normalizeUsername, validateDisplayName, validateUsername } from '../lib/validation';
import { createInitialUserProfile, isUsernameAvailable } from '../services/pulseService';
import { AvatarPreset, BLUEPRINT_LIMITS } from '../types/pulse';
import { Avatar, AVATAR_PRESET_STYLES } from './Avatar';

const PRESETS: AvatarPreset[] = ['violet', 'cyan', 'obsidian', 'emerald', 'amber', 'rose'];

export function OnboardingView() {
  const { firebaseUser, logout } = useAuth();
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarPreset, setAvatarPreset] = useState<AvatarPreset>('violet');
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleUsernameBlur = async () => {
    const clean = normalizeUsername(username);
    if (!clean) {
      setAvailability('idle');
      return;
    }
    const err = validateUsername(clean);
    if (err) {
      setAvailability('idle');
      return;
    }
    setAvailability('checking');
    try {
      const ok = await isUsernameAvailable(clean);
      setAvailability(ok ? 'available' : 'taken');
    } catch {
      setAvailability('idle');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);

    const nameErr = validateDisplayName(displayName);
    if (nameErr) {
      setError(nameErr);
      return;
    }
    const cleanUsername = normalizeUsername(username);
    const userErr = validateUsername(cleanUsername);
    if (userErr) {
      setError(userErr);
      return;
    }

    setSubmitting(true);
    try {
      const ok = await isUsernameAvailable(cleanUsername);
      if (!ok) {
        setAvailability('taken');
        setError('That @username is already claimed. Choose another.');
        setSubmitting(false);
        return;
      }

      await createInitialUserProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        username: cleanUsername,
        displayName,
        bio,
        avatarPreset,
        ...(firebaseUser.photoURL ? { photoURL: firebaseUser.photoURL } : {}),
      });
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--p-bg)] text-[var(--p-text)] flex items-center justify-center p-5 sm:p-6">
      <div className="glass-panel max-w-lg w-full rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[var(--p-text)]">
              Set up your PULSE identity
            </h1>
            <p className="text-sm text-[var(--p-text-secondary)] mt-1">
              Claim a unique handle so teammates and friends can reach you.
            </p>
          </div>
          <Avatar name={displayName || 'PULSE'} preset={avatarPreset} size="lg" />
        </div>

        <div className="rounded-xl border border-[var(--p-signal-border)] bg-[var(--p-signal-soft)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--p-text-secondary)]">
          <Fingerprint className="w-4 h-4 text-[var(--p-signal)] shrink-0 mt-0.5" />
          <span>
            A permanent <span className="font-mono-tabular font-semibold text-[var(--p-signal)]">PLS-XXXX-XXXX</span> ID is
            automatically reserved for your account upon completion.
          </span>
        </div>

        {error && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-rose-500/30 p-3.5 text-xs text-[var(--p-danger)]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="onboard-display-name"
              className="block text-xs font-medium text-[var(--p-text-secondary)]"
            >
              Display Name
            </label>
            <input
              id="onboard-display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Alex Mercer"
              maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
              required
              className="p-input w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="onboard-username"
                className="block text-xs font-medium text-[var(--p-text-secondary)]"
              >
                Unique Username
              </label>
              {availability === 'checking' && (
                <span className="text-xs text-[var(--p-muted)]">Checking...</span>
              )}
              {availability === 'available' && (
                <span className="text-xs font-medium text-[var(--p-signal)]">Available</span>
              )}
              {availability === 'taken' && (
                <span className="text-xs font-medium text-[var(--p-danger)]">Already taken</span>
              )}
            </div>
            <div className="relative">
              <AtSign className="w-4 h-4 text-[var(--p-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="onboard-username"
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                  setAvailability('idle');
                }}
                onBlur={handleUsernameBlur}
                placeholder="alex_mercer"
                minLength={BLUEPRINT_LIMITS.USERNAME_MIN}
                maxLength={BLUEPRINT_LIMITS.USERNAME_MAX}
                required
                className="p-input w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl text-sm"
              />
            </div>
            <p className="text-[11px] text-[var(--p-muted)]">
              3–24 characters using lowercase letters, numbers, and underscores.
            </p>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--p-text-secondary)]">
              Avatar Accent
            </span>
            <div className="grid grid-cols-6 gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAvatarPreset(preset)}
                  title={AVATAR_PRESET_STYLES[preset].label}
                  className={`relative h-11 rounded-xl flex items-center justify-center transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] ${
                    AVATAR_PRESET_STYLES[preset].bg
                  } ${
                    avatarPreset === preset
                      ? 'ring-2 ring-[var(--p-text)] scale-105'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {avatarPreset === preset && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="onboard-bio"
              className="block text-xs font-medium text-[var(--p-text-secondary)]"
            >
              Bio (Optional)
            </label>
            <input
              id="onboard-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Product designer & systems builder"
              maxLength={BLUEPRINT_LIMITS.BIO_MAX}
              className="p-input w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="p-btn-primary w-full min-h-[46px] py-2.5 px-4 rounded-xl disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            Complete Setup &amp; Enter PULSE
          </button>
        </form>

        <button
          type="button"
          onClick={logout}
          className="w-full min-h-[40px] text-xs text-[var(--p-muted)] hover:text-[var(--p-text)] transition-colors flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );
}
