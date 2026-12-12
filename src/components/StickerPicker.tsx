import { useState } from 'react';
import { Clock, Heart, Plus, Search, Sparkles, Store } from 'lucide-react';
import { INITIAL_STICKER_PACKS } from '../data/stickerLibrary';
import { CustomSticker, StickerItem } from '../types/sticker';

interface StickerPickerProps {
  open: boolean;
  onClose: () => void;
  onSelectSticker: (item: StickerItem | CustomSticker) => void;
  installedPackIds: string[];
  favoritePackIds: string[];
  customStickers: CustomSticker[];
  recentStickerIds?: string[];
  onOpenStickerStore: () => void;
  onOpenCustomCreator: () => void;
}

export function StickerPicker({
  open,
  onClose,
  onSelectSticker,
  installedPackIds,
  favoritePackIds,
  customStickers,
  recentStickerIds = [],
  onOpenStickerStore,
  onOpenCustomCreator,
}: StickerPickerProps) {
  const [activeTab, setActiveTab] = useState<'all' | 'recent' | 'favorites' | 'custom' | string>(
    recentStickerIds.length > 0 ? 'recent' : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  if (!open) return null;

  const installedPacks = INITIAL_STICKER_PACKS.filter(
    (p) => p.id === 'pack_pulse_reactions' || installedPackIds.includes(p.id)
  );
  const favoritePacks = INITIAL_STICKER_PACKS.filter((p) => favoritePackIds.includes(p.id));
  const allInstalledStickers: StickerItem[] = installedPacks.flatMap((p) => p.stickers);

  const recentItems: Array<StickerItem | CustomSticker> = recentStickerIds
    .map(
      (id) =>
        customStickers.find((c) => c.id === id) ||
        allInstalledStickers.find((s) => s.id === id)
    )
    .filter((item): item is StickerItem | CustomSticker => Boolean(item));

  const trimmed = searchQuery.trim().toLowerCase();
  const filteredStickers: StickerItem[] = trimmed
    ? allInstalledStickers.filter(
        (s) =>
          s.keywords.some((k) => k.toLowerCase().includes(trimmed)) ||
          s.category.toLowerCase().includes(trimmed)
      )
    : activeTab === 'favorites'
    ? favoritePacks.flatMap((p) => p.stickers)
    : activeTab.startsWith('pack_')
    ? installedPacks.find((p) => p.id === activeTab)?.stickers || []
    : allInstalledStickers;

  return (
    <div
      className="glass-panel absolute bottom-16 left-4 z-40 w-80 sm:w-96 rounded-2xl flex flex-col overflow-hidden"
      role="region"
      aria-label="Sticker Picker"
    >
      {/* Header & Search */}
      <div className="p-3 border-b border-[var(--p-border)] bg-[var(--p-panel)] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display text-xs font-semibold text-[var(--p-text)] uppercase tracking-wider">
            Stickers
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCustomCreator();
              }}
              title="Create Custom Sticker"
              className="h-8 px-2.5 rounded-lg bg-[var(--p-accent-soft)] hover:opacity-85 border border-[var(--p-accent-border)] text-[var(--p-accent-text)] text-[11px] font-semibold inline-flex items-center gap-1 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" />
              Create
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStickerStore();
              }}
              title="Sticker Store"
              className="h-8 px-2.5 rounded-lg bg-[var(--p-signal-soft)] hover:opacity-85 border border-[var(--p-signal-border)] text-[var(--p-signal)] text-[11px] font-semibold inline-flex items-center gap-1 transition-opacity"
            >
              <Store className="w-3.5 h-3.5" />
              Store
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--p-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search stickers by keyword..."
            className="p-input w-full h-9 pl-9 pr-3 rounded-xl text-xs"
          />
        </div>
      </div>

      {/* Categories / Pack Tabs */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-[var(--p-border)] bg-[var(--p-rail)] overflow-x-auto no-scrollbar shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('recent')}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors ${
            activeTab === 'recent'
              ? 'bg-[var(--p-accent)] text-white shadow-sm'
              : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
          }`}
        >
          <Clock className="w-3 h-3" />
          Recent
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'all'
              ? 'bg-[var(--p-accent)] text-white shadow-sm'
              : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
          }`}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('favorites')}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors ${
            activeTab === 'favorites'
              ? 'bg-[var(--p-accent)] text-white shadow-sm'
              : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
          }`}
        >
          <Heart className="w-3 h-3" />
          Favs
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('custom')}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors ${
            activeTab === 'custom'
              ? 'bg-[var(--p-accent)] text-white shadow-sm'
              : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
          }`}
        >
          <Sparkles className="w-3 h-3" />
          Custom ({customStickers.length})
        </button>
        {installedPacks.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setActiveTab(p.id)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === p.id
                ? 'bg-[var(--p-accent)] text-white shadow-sm'
                : 'text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)]'
            }`}
          >
            {p.name.split(' ')[0]}
          </button>
        ))}
      </div>

      {/* Sticker Grid Body */}
      <div className="h-64 overflow-y-auto p-3 grid grid-cols-4 gap-2 bg-[var(--p-card)] content-start">
        {!trimmed && activeTab === 'recent' ? (
          recentItems.length === 0 ? (
            <div className="col-span-4 p-8 text-center text-xs text-[var(--p-muted)] space-y-2">
              <p>Stickers you send appear here for fast one-tap reuse.</p>
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className="text-[var(--p-signal)] font-semibold hover:underline"
              >
                Browse all stickers
              </button>
            </div>
          ) : (
            recentItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSticker(item);
                  onClose();
                }}
                className="aspect-square rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-1.5 hover:scale-105 hover:border-[var(--p-accent)] transition-all flex items-center justify-center overflow-hidden"
              >
                <img
                  src={item.assetUrl}
                  alt={'caption' in item ? item.caption : item.keywords[0]}
                  className="w-full h-full object-contain rounded-lg"
                />
              </button>
            ))
          )
        ) : !trimmed && activeTab === 'custom' ? (
          customStickers.length === 0 ? (
            <div className="col-span-4 p-8 text-center text-xs text-[var(--p-muted)]">
              No custom stickers yet. Click &quot;Create&quot; to make your own!
            </div>
          ) : (
            customStickers.map((cs) => (
              <button
                key={cs.id}
                type="button"
                onClick={() => {
                  onSelectSticker(cs);
                  onClose();
                }}
                className="aspect-square rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-1.5 hover:scale-105 hover:border-[var(--p-accent)] transition-all flex items-center justify-center overflow-hidden"
              >
                <img src={cs.assetUrl} alt={cs.caption} className="w-full h-full object-cover rounded-lg" />
              </button>
            ))
          )
        ) : filteredStickers.length === 0 ? (
          <div className="col-span-4 p-8 text-center text-xs text-[var(--p-muted)]">
            {activeTab === 'favorites'
              ? 'Favorite packs from the Store to pin them here.'
              : 'No stickers matched your search.'}
          </div>
        ) : (
          filteredStickers.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                onSelectSticker(s);
                onClose();
              }}
              className="aspect-square rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] p-2 hover:scale-105 hover:border-[var(--p-accent)] transition-all flex items-center justify-center overflow-hidden group"
            >
              <img src={s.assetUrl} alt={s.keywords[0]} className="w-full h-full object-contain" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}
