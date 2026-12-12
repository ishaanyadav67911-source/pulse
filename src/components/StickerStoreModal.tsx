import { useState } from 'react';
import { Check, Download, Heart, Package, Search, X } from 'lucide-react';
import { INITIAL_STICKER_PACKS } from '../data/stickerLibrary';
import { StickerCategory, StickerPack } from '../types/sticker';

interface StickerStoreModalProps {
  open: boolean;
  onClose: () => void;
  installedPackIds: string[];
  favoritePackIds: string[];
  onToggleInstallPack: (packId: string) => void;
  onToggleFavoritePack: (packId: string) => void;
}

const CATEGORIES: Array<{ id: StickerCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Packs' },
  { id: 'reactions', label: 'Reactions' },
  { id: 'memes', label: 'Memes' },
  { id: 'love', label: 'Love' },
  { id: 'savage', label: 'Savage' },
  { id: 'animals', label: 'Animals' },
  { id: 'indian', label: 'Indian & Festivals' },
  { id: 'work', label: 'Work & Study' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'morning', label: 'Morning & Night' },
  { id: 'celebration', label: 'Celebration' },
  { id: 'food', label: 'Foodie' },
  { id: 'travel', label: 'Travel' },
  { id: 'anime', label: 'Anime' },
];

export function StickerStoreModal({
  open,
  onClose,
  installedPackIds,
  favoritePackIds,
  onToggleInstallPack,
  onToggleFavoritePack,
}: StickerStoreModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<StickerCategory | 'all'>('all');
  const [previewPack, setPreviewPack] = useState<StickerPack | null>(null);

  if (!open) return null;

  const filteredPacks = INITIAL_STICKER_PACKS.filter((pack) => {
    const matchesCategory = selectedCategory === 'all' || pack.category === selectedCategory;
    const matchesSearch =
      !searchQuery.trim() ||
      pack.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      pack.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      pack.creator.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--p-backdrop)] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sticker-store-title"
    >
      <div className="glass-panel w-full max-w-4xl h-[88vh] rounded-2xl flex flex-col overflow-hidden relative">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--p-border)] flex items-center justify-between gap-4 shrink-0 bg-[var(--p-panel)]">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[var(--p-accent-soft)] border border-[var(--p-accent-border)] flex items-center justify-center text-[var(--p-accent-text)]">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 id="sticker-store-title" className="font-display text-lg font-semibold text-[var(--p-text)]">
                PULSE Sticker Store
              </h2>
              <p className="text-xs text-[var(--p-muted)]">
                Explore expressive sticker packs co-curated for zero-cost messaging.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sticker store"
            className="h-10 w-10 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Categories Bar */}
        <div className="p-4 border-b border-[var(--p-border)] bg-[var(--p-rail)] space-y-3 shrink-0">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--p-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sticker packs, memes, emojis or creators..."
              className="p-input w-full h-11 pl-10 pr-4 rounded-xl text-xs"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                  selectedCategory === cat.id
                    ? 'p-btn-primary border-transparent'
                    : 'bg-[var(--p-card)] border-[var(--p-border)] text-[var(--p-text-secondary)] hover:bg-[var(--p-surface-hover)]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-[var(--p-bg)]">
          {filteredPacks.map((pack) => {
            const isInstalled = installedPackIds.includes(pack.id);
            const isFav = favoritePackIds.includes(pack.id);

            return (
              <div
                key={pack.id}
                className="p-card rounded-2xl p-4 flex flex-col justify-between gap-4 hover:border-[var(--p-border-strong)] transition-all group"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="h-16 w-16 rounded-xl bg-[var(--p-surface)] border border-[var(--p-border)] flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                      onClick={() => setPreviewPack(pack)}
                    >
                      <img src={pack.coverUrl} alt={pack.name} className="w-12 h-12 object-contain" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {pack.isTrending && (
                          <span className="px-2 py-0.5 rounded-md bg-[var(--p-warning-soft)] text-[var(--p-warning)] text-[10px] font-bold">
                            TRENDING
                          </span>
                        )}
                        <span className="text-[11px] text-[var(--p-muted)] font-mono-tabular">
                          {pack.stickerCount} stickers
                        </span>
                      </div>
                      <h3
                        className="font-display text-sm font-semibold text-[var(--p-text)] truncate mt-1 cursor-pointer hover:text-[var(--p-accent-text)]"
                        onClick={() => setPreviewPack(pack)}
                      >
                        {pack.name}
                      </h3>
                      <p className="text-xs text-[var(--p-muted)] truncate">By {pack.creator}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleFavoritePack(pack.id)}
                      aria-label="Favorite pack"
                      className={`h-9 w-9 rounded-xl flex items-center justify-center border transition-colors shrink-0 ${
                        isFav
                          ? 'bg-[var(--p-danger-soft)] border-[var(--p-border)] text-[var(--p-danger)]'
                          : 'bg-[var(--p-surface)] border-[var(--p-border)] text-[var(--p-muted)] hover:text-[var(--p-text)]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <p className="text-xs text-[var(--p-text-secondary)] line-clamp-2 leading-relaxed">
                    {pack.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPreviewPack(pack)}
                    className="p-btn-secondary flex-1 h-9 rounded-xl text-xs font-medium"
                  >
                    Preview Pack
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleInstallPack(pack.id)}
                    className={`h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors border ${
                      isInstalled
                        ? 'bg-[var(--p-success-soft)] border-[var(--p-border)] text-[var(--p-success)] hover:bg-[var(--p-danger-soft)] hover:text-[var(--p-danger)]'
                        : 'p-btn-primary border-transparent'
                    }`}
                  >
                    {isInstalled ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Installed
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        Install
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Preview Pack Modal Overlay */}
        {previewPack && (
          <div className="absolute inset-0 z-50 bg-[var(--p-backdrop)] backdrop-blur-md flex items-center justify-center p-4">
            <div className="glass-panel w-full max-w-2xl max-h-[80vh] rounded-2xl flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--p-border)] flex items-center justify-between bg-[var(--p-panel)]">
                <div>
                  <h3 className="font-display text-base font-semibold text-[var(--p-text)]">{previewPack.name}</h3>
                  <p className="text-xs text-[var(--p-muted)]">
                    Created by {previewPack.creator} · {previewPack.stickerCount} stickers
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewPack(null)}
                  className="h-9 w-9 rounded-xl text-[var(--p-muted)] hover:text-[var(--p-text)] hover:bg-[var(--p-surface-hover)] flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 grid grid-cols-4 sm:grid-cols-6 gap-3 bg-[var(--p-bg)]">
                {previewPack.stickers.map((s) => (
                  <div
                    key={s.id}
                    className="aspect-square rounded-xl border border-[var(--p-border)] bg-[var(--p-card)] flex items-center justify-center p-2 hover:scale-105 transition-transform"
                  >
                    <img src={s.assetUrl} alt={s.keywords[0]} className="w-full h-full object-contain" />
                  </div>
                ))}
              </div>

              <div className="px-6 py-4 border-t border-[var(--p-border)] bg-[var(--p-panel)] flex items-center justify-between">
                <span className="text-xs text-[var(--p-muted)] font-mono-tabular">License: {previewPack.license}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewPack(null)}
                    className="p-btn-secondary px-4 py-2 rounded-xl text-xs font-medium"
                  >
                    Close Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleInstallPack(previewPack.id);
                    }}
                    className={`px-5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      installedPackIds.includes(previewPack.id)
                        ? 'bg-rose-600 hover:bg-rose-500 text-white'
                        : 'p-btn-primary'
                    }`}
                  >
                    {installedPackIds.includes(previewPack.id) ? 'Uninstall Pack' : 'Install Pack'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
