import { Timestamp } from 'firebase/firestore';

export type StickerCategory =
  | 'love'
  | 'memes'
  | 'reactions'
  | 'sad'
  | 'savage'
  | 'friendship'
  | 'birthday'
  | 'morning'
  | 'night'
  | 'congrats'
  | 'celebration'
  | 'animals'
  | 'cute'
  | 'anime'
  | 'gaming'
  | 'sports'
  | 'food'
  | 'travel'
  | 'work'
  | 'festivals'
  | 'indian'
  | 'global'
  | 'trending'
  | 'animated'
  | 'text';

export interface StickerItem {
  id: string;
  packId: string;
  assetUrl: string; // SVG data URI, emoji code, or image URL
  emojiRepresentation?: string;
  format: 'svg' | 'png' | 'webp' | 'emoji';
  keywords: string[];
  category: StickerCategory;
  isAnimated?: boolean;
}

export interface StickerPack {
  id: string;
  name: string;
  creator: string;
  coverUrl: string;
  category: StickerCategory;
  description: string;
  stickerCount: number;
  license: string;
  isTrending?: boolean;
  createdAt: Timestamp | string;
  stickers: StickerItem[];
}

export interface InstalledStickerPackRecord {
  packId: string;
  installedAt: Timestamp | string;
  isFavorite: boolean;
}

export interface RecentStickerRecord {
  stickerId: string;
  packId: string;
  assetUrl: string;
  format: 'svg' | 'png' | 'webp' | 'emoji';
  lastUsedAt: Timestamp | string;
}

export interface CustomSticker {
  id: string;
  uid: string;
  assetUrl: string;
  caption: string;
  createdAt: Timestamp | string;
}
