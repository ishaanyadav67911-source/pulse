import React, { useState } from 'react';
import { AtSign, Check, Loader2, Plus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import { normalizeUsername, validateGroupName, validateUsername } from '../lib/validation';
import { createGroupChat, findUserByUsername } from '../services/pulseService';
import { AvatarPreset, BLUEPRINT_LIMITS, UserProfile } from '../types/pulse';
import { Avatar, AVATAR_PRESET_STYLES } from './Avatar';

interface CreateGroupModalProps {
  open: boolean;
  onClose: () => void;
  onGroupCreated: (conversationId: string) => void;
}

const PRESETS: AvatarPreset[] = ['violet', 'cyan', 'obsidian', 'emerald', 'amber', 'rose'];

export function CreateGroupModal({ open, onClose, onGroupCreated }: CreateGroupModalProps) {
  const { profile, contacts } = useAuth();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [avatarPreset, setAvatarPreset] = useState<AvatarPreset>('cyan');
  const [selectedMembers, setSelectedMembers] = useState<
    Array<{ uid: string; displayName: string; username: string; avatarPreset: AvatarPreset }>
  >([]);
  const [handleInput, setHandleInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !profile) return null;

  const toggleContact = (c: {
    uid: string;
    displayName: string;
    nickname?: string;
    username: string;
    avatarPreset: AvatarPreset;
  }) => {
    setSelectedMembers((prev) => {
      if (prev.some((m) => m.uid === c.uid)) {
        return prev.filter((m) => m.uid !== c.uid);
      }
      if (prev.length >= BLUEPRINT_LIMITS.MAX_GROUP_MEMBERS - 1) return prev;
      return [
        ...prev,
        {
          uid: c.uid,
          displayName: c.nickname || c.displayName,
          username: c.username,
          avatarPreset: c.avatarPreset,
        },
      ];
    });
  };

  const handleAddByUsername = async () => {
    setError(null);
    const clean = normalizeUsername(handleInput);
    const err = validateUsername(clean);
    if (err) {
      setError(err);
      return;
    }
    if (clean === profile.username) {
      setError('You are automatically added as group admin.');
      return;
    }
    if (selectedMembers.some((m) => m.username === clean)) {
      setHandleInput('');
      return;
    }
    setLookingUp(true);
    try {
      const found: UserProfile | null = await findUserByUsername(clean);
      if (!found) {
        setError(`User @${clean} not found.`);
      } else {
        setSelectedMembers((prev) => [
          ...prev,
          {
            uid: found.uid,
            displayName: found.displayName,
            username: found.username,
            avatarPreset: found.avatarPreset,
          },
        ]);
        setHandleInput('');
      }
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setLookingUp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nameErr = validateGroupName(name);
    if (nameErr) {
      setError(nameErr);
      return;
    }

    setSubmitting(true);
    try {
      const convId = await createGroupChat({
        creator: profile,
        name,
        description,
        avatarPreset,
        members: selectedMembers,
      });
      setName('');
      setDescription('');
      setSelectedMembers([]);
      onGroupCreated(convId);
      onClose();
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--p-backdrop)] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-group-title"
    >
      <div className="glass-panel max-w-lg w-full rounded-2xl p-6 space-y-5 max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4">
          <h2 id="create-group-title" className="font-display text-lg font-semibold text-[var(--p-text)]">
            Create Group Channel
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[var(--p-danger-soft)] border border-[var(--p-border)] p-3 text-xs text-[var(--p-danger)]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar name={name || 'Group'} preset={avatarPreset} isGroup size="lg" />
            <div className="flex-1 space-y-1.5">
              <label htmlFor="group-name" className="block text-xs font-medium text-[var(--p-text-secondary)]">
                Group Name
              </label>
              <input
                id="group-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Core Engineering"
                maxLength={BLUEPRINT_LIMITS.CONVERSATION_NAME_MAX}
                required
                className="p-input w-full px-3.5 py-2.5 rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="group-desc" className="block text-xs font-medium text-[var(--p-text-secondary)]">
              Description (Optional)
            </label>
            <input
              id="group-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Release coordination & design reviews"
              maxLength={BLUEPRINT_LIMITS.CONVERSATION_DESC_MAX}
              className="p-input w-full px-3.5 py-2.5 rounded-xl text-sm"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--p-text-secondary)]">Group Accent</span>
            <div className="grid grid-cols-6 gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAvatarPreset(preset)}
                  className={`h-9 rounded-xl flex items-center justify-center transition-transform ${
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

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--p-text-secondary)]">Add Members</span>
              <span className="text-xs text-[var(--p-muted)] font-mono-tabular">
                {selectedMembers.length} selected
              </span>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <AtSign className="w-4 h-4 text-[var(--p-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={handleInput}
                  onChange={(e) => setHandleInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddByUsername();
                    }
                  }}
                  placeholder="Add by @username"
                  className="p-input w-full pl-9 pr-3 py-2 rounded-xl text-xs"
                />
              </div>
              <button
                type="button"
                disabled={lookingUp || !handleInput.trim()}
                onClick={handleAddByUsername}
                className="p-btn-secondary px-3.5 py-2 rounded-xl disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1"
              >
                {lookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Add
              </button>
            </div>

            {selectedMembers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedMembers.map((m) => (
                  <button
                    key={m.uid}
                    type="button"
                    onClick={() =>
                      setSelectedMembers((prev) => prev.filter((item) => item.uid !== m.uid))
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] text-xs text-[var(--p-accent-text)] font-medium hover:opacity-85"
                  >
                    <span>@{m.username}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}

            {contacts.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1 rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)] p-2">
                {contacts.map((c) => {
                  const isSelected = selectedMembers.some((m) => m.uid === c.uid);
                  return (
                    <button
                      key={c.uid}
                      type="button"
                      onClick={() => toggleContact(c)}
                      className={`w-full p-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                        isSelected
                          ? 'bg-[var(--p-accent-soft)] text-[var(--p-text)]'
                          : 'hover:bg-[var(--p-surface-hover)] text-[var(--p-text-secondary)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={c.nickname || c.displayName} preset={c.avatarPreset} size="xs" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{c.nickname || c.displayName}</p>
                          <p className="text-[11px] text-[var(--p-muted)] truncate">@{c.username}</p>
                        </div>
                      </div>
                      <span
                        className={`h-4 w-4 rounded border flex items-center justify-center ${
                          isSelected
                            ? 'bg-[var(--p-accent)] border-[var(--p-accent)] text-white'
                            : 'border-[var(--p-border-strong)]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="p-btn-secondary px-4 py-2 rounded-xl text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="p-btn-primary px-5 py-2 rounded-xl disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-2"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create Group
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
