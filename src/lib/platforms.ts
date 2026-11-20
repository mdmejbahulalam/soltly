import type { Platform } from '@/types/domain';

export interface PlatformMeta {
  label: string;
  /** 1–2 character mark used in the glyph. */
  short: string;
  /** Brand colour used only on the small glyph, never on whole cards. */
  color: string;
  maxChars: number;
}

export const PLATFORMS: Record<Platform, PlatformMeta> = {
  instagram: { label: 'Instagram', short: 'IG', color: '#C13584', maxChars: 2200 },
  facebook: { label: 'Facebook', short: 'FB', color: '#1877F2', maxChars: 63206 },
  linkedin: { label: 'LinkedIn', short: 'in', color: '#0A66C2', maxChars: 3000 },
  x: { label: 'X', short: 'X', color: '#111111', maxChars: 280 },
  tiktok: { label: 'TikTok', short: 'TT', color: '#222222', maxChars: 2200 },
  threads: { label: 'Threads', short: '@', color: '#222222', maxChars: 500 },
  pinterest: { label: 'Pinterest', short: 'P', color: '#E60023', maxChars: 500 },
  youtube: { label: 'YouTube Shorts', short: 'YT', color: '#E00000', maxChars: 5000 },
  bluesky: { label: 'Bluesky', short: 'Bs', color: '#1185FE', maxChars: 300 },
};
