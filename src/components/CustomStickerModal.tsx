import React, { useState } from 'react';
import { Image as ImageIcon, Sparkles, X } from 'lucide-react';
import { CustomSticker } from '../types/sticker';

interface CustomStickerModalProps {
  open: boolean;
  onClose: () => void;
  onSaveCustomSticker: (sticker: CustomSticker) => void;
}

const SAMPLE_EMOJIS = ['🔥', '💖', '🚀', '😎', '🎉', '✨', '👑', '💯', '😂', '🐱', '☕', '⚡'];
const BG_PRESETS = [
  'linear-gradient(135deg, #8B5CF6 0%, #06B6D4 100%)',
  'linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)',
  'linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)',
  'linear-gradient(135deg, #10B981 0%, #06B6D4 100%)',
  'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)',
  'linear-gradient(135deg, #18181B 0%, #3F3F46 100%)',
];

export function CustomStickerModal({ open, onClose, onSaveCustomSticker }: CustomStickerModalProps) {
  const [text, setText] = useState('PULSE');
  const [selectedEmoji, setSelectedEmoji] = useState('🔥');
  const [bgGradient, setBgGradient] = useState(BG_PRESETS[0]);
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      setPhotoDataUrl(String(evt.target?.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSticker = () => {
    let assetUrl = '';
    if (photoDataUrl) {
      assetUrl = photoDataUrl;
    } else {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">
        <defs>
          <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${bgGradient.includes('#8B5CF6') ? '#8B5CF6' : '#EC4899'}"/>
            <stop offset="100%" stop-color="${bgGradient.includes('#06B6D4') ? '#06B6D4' : '#8B5CF6'}"/>
          </linearGradient>
        </defs>
        <rect width="112" height="112" x="4" y="4" rx="36" fill="url(#bg)" stroke="rgba(255,255,255,0.3)" stroke-width="3"/>
        <text x="60" y="52" font-size="46" text-anchor="middle" dominant-baseline="central">${selectedEmoji}</text>
        <text x="60" y="94" font-family="Outfit, sans-serif" font-weight="700" font-size="14" fill="#ffffff" text-anchor="middle">${text.slice(0, 12)}</text>
      </svg>`;
      assetUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    }

    const newSticker: CustomSticker = {
      id: `custom_${Date.now()}`,
      uid: '',
      assetUrl,
      caption: text,
      createdAt: new Date().toISOString(),
    };

    onSaveCustomSticker(newSticker);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--p-backdrop)] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-sticker-title"
    >
      <div className="glass-panel w-full max-w-md rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 id="custom-sticker-title" className="font-display text-base font-semibold text-[var(--p-text)]">
                Create Custom Sticker
              </h2>
              <p className="text-xs text-[var(--p-muted)]">Design your own expressive sticker in seconds.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom sticker creator"
            className="h-9 w-9 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Preview Canvas */}
        <div className="flex flex-col items-center justify-center p-6 rounded-2xl bg-[var(--p-surface)] border border-[var(--p-border)] space-y-3">
          <div
            className="w-32 h-32 rounded-3xl flex flex-col items-center justify-center shadow-xl border-2 border-white/25 overflow-hidden relative"
            style={{ background: photoDataUrl ? 'transparent' : bgGradient }}
          >
            {photoDataUrl ? (
              <img src={photoDataUrl} alt="Custom sticker" className="w-full h-full object-cover" />
            ) : (
              <>
                <span className="text-5xl">{selectedEmoji}</span>
                <span className="font-display font-bold text-xs text-white tracking-wider mt-1 drop-shadow-md">
                  {text || 'PULSE'}
                </span>
              </>
            )}
          </div>
          <p className="text-[11px] text-[var(--p-muted)]">Live preview</p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[var(--p-text-secondary)] mb-1">Sticker Text</label>
            <input
              type="text"
              maxLength={12}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Enter short caption..."
              className="p-input w-full h-10 px-3 rounded-xl text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--p-text-secondary)] mb-1.5">Choose Emoji Icon</label>
            <div className="grid grid-cols-6 gap-1.5">
              {SAMPLE_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setSelectedEmoji(emoji);
                    setPhotoDataUrl('');
                  }}
                  className={`h-9 rounded-xl text-lg flex items-center justify-center border transition-colors ${
                    selectedEmoji === emoji && !photoDataUrl
                      ? 'bg-[var(--p-accent-soft)] border-[var(--p-accent-border)] text-[var(--p-text)]'
                      : 'bg-[var(--p-surface)] border-[var(--p-border)] hover:bg-[var(--p-surface-hover)]'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--p-text-secondary)] mb-1.5">Background Accent</label>
            <div className="grid grid-cols-6 gap-1.5">
              {BG_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setBgGradient(preset);
                    setPhotoDataUrl('');
                  }}
                  style={{ background: preset }}
                  aria-label="Select sticker background"
                  className={`h-8 rounded-lg transition-transform ${
                    bgGradient === preset && !photoDataUrl
                      ? 'ring-2 ring-[var(--p-accent)] ring-offset-2 ring-offset-[var(--p-card)] scale-105'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--p-text-secondary)] mb-1.5">Or Upload Photo</label>
            <label className="flex items-center justify-center gap-2 h-10 px-4 rounded-xl border border-dashed border-[var(--p-border-strong)] bg-[var(--p-surface)] hover:bg-[var(--p-surface-hover)] cursor-pointer text-xs text-[var(--p-text-secondary)] transition-colors">
              <ImageIcon className="w-4 h-4 text-[var(--p-signal)]" />
              <span>{photoDataUrl ? 'Change photo' : 'Upload image / photo'}</span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="p-btn-secondary px-4 py-2 rounded-xl text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleGenerateSticker}
            className="p-btn-primary px-5 py-2 rounded-xl text-xs font-semibold"
          >
            Save to Custom Pack
          </button>
        </div>
      </div>
    </div>
  );
}
