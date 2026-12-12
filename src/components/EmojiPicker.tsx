import { useState } from 'react';

const EMOJI_GROUPS = [
  {
    label: 'Frequent',
    emojis: ['👍', '❤️', '🔥', '😂', '😮', '🎉', '✨', '🙌', '👏', '🚀', '💯', '⚡'],
  },
  {
    label: 'Faces',
    emojis: ['😀', '😄', '😁', '😅', '😊', '😎', '🤩', '🤔', '😴', '🥳', '😇', '🤝'],
  },
  {
    label: 'Signals',
    emojis: ['💬', '📡', '🔔', '🔒', '🛡️', '✅', '📌', '💡', '🎯', '📎', '🕒', '🌙'],
  },
];

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose?: () => void;
}

export function EmojiPicker({ onSelect, onClose }: EmojiPickerProps) {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <div className="glass-panel rounded-2xl p-3 w-64">
      <div className="flex items-center gap-1 pb-2 mb-2 border-b border-[var(--p-border)]">
        {EMOJI_GROUPS.map((group, idx) => (
          <button
            key={group.label}
            type="button"
            onClick={() => setActiveTab(idx)}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 border ${
              activeTab === idx
                ? 'bg-[var(--p-accent-soft)] text-[var(--p-accent-text)] border-[var(--p-accent-border)]'
                : 'border-transparent text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
            }`}
          >
            {group.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1">
        {EMOJI_GROUPS[activeTab].emojis.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              onSelect(emoji);
              onClose?.();
            }}
            className="h-9 w-9 rounded-lg flex items-center justify-center text-lg hover:bg-[var(--p-surface-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--p-accent)]"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
