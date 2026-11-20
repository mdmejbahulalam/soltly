import type { MediaAsset } from '@/types/domain';

export type MediaTypeFilter = 'all' | 'image' | 'video';
export type MediaSort = 'newest' | 'most_used' | 'name';

export interface MediaFilters {
  query: string;
  /** `null` = every folder. */
  folder: string | null;
  tags: string[];
  type: MediaTypeFilter;
}

export const NO_FILTERS: MediaFilters = { query: '', folder: null, tags: [], type: 'all' };

export const DEFAULT_FOLDER = 'Unsorted';

/** Lower-case, no leading `#`, single spaces become dashes. Empty when nothing usable is left. */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

/** Adds tags, normalised, without duplicates, keeping the order they were added in. */
export function mergeTags(existing: string[], additions: string[]): string[] {
  const out = [...existing];
  for (const raw of additions) {
    const tag = normalizeTag(raw);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/** A partial edit to an asset. `null` clears the alt text. */
export interface MediaPatch {
  name?: string;
  altText?: string | null;
  folder?: string;
  tags?: string[];
}

/** Shared by the mock API and the optimistic update, like `applyPatch` for posts. */
export function applyMediaPatch(asset: MediaAsset, patch: MediaPatch): MediaAsset {
  const next = { ...asset };
  if (patch.name !== undefined) next.name = patch.name.trim() || asset.name;
  if (patch.altText !== undefined) next.altText = patch.altText?.trim() || undefined;
  if (patch.folder !== undefined) next.folder = patch.folder;
  if (patch.tags !== undefined) next.tags = patch.tags;
  return next;
}

export function filterMedia(assets: MediaAsset[], filters: MediaFilters): MediaAsset[] {
  const needle = filters.query.trim().toLowerCase();
  return assets.filter((a) => {
    if (filters.folder !== null && a.folder !== filters.folder) return false;
    if (filters.type !== 'all' && a.type !== filters.type) return false;
    // Every chosen tag must be present, so adding a tag narrows the list.
    if (!filters.tags.every((t) => a.tags.includes(t))) return false;
    if (!needle) return true;
    return (
      a.name.toLowerCase().includes(needle) ||
      (a.altText ?? '').toLowerCase().includes(needle) ||
      a.tags.some((t) => t.includes(needle))
    );
  });
}

/** Names compare naturally, so "photo 2" comes before "photo 10". */
const byName = (a: MediaAsset, b: MediaAsset) => a.name.localeCompare(b.name, undefined, { numeric: true });

export function sortMedia(assets: MediaAsset[], sort: MediaSort): MediaAsset[] {
  const copy = [...assets];
  switch (sort) {
    case 'newest':
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case 'most_used':
      return copy.sort((a, b) => b.usageCount - a.usageCount || byName(a, b));
    case 'name':
      return copy.sort(byName);
  }
}

export function tagCounts(assets: MediaAsset[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const a of assets) for (const t of a.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Folder names with how many assets each holds. Folders that are empty still appear. */
export function folderCounts(assets: MediaAsset[], knownFolders: string[]): { folder: string; count: number }[] {
  const counts = new Map<string, number>(knownFolders.map((f) => [f, 0]));
  for (const a of assets) counts.set(a.folder, (counts.get(a.folder) ?? 0) + 1);
  return [...counts]
    .map(([folder, count]) => ({ folder, count }))
    .sort((a, b) => a.folder.localeCompare(b.folder));
}

/** Image shapes the platforms care about, as a short label ("4:5", "16:9", "1:1"). */
export function aspectLabel(width: number, height: number): string {
  if (width <= 0 || height <= 0) return '';
  const ratio = width / height;
  const known: [number, string][] = [
    [1, '1:1'],
    [4 / 5, '4:5'],
    [5 / 4, '5:4'],
    [16 / 9, '16:9'],
    [9 / 16, '9:16'],
    [1.91, '1.91:1'],
    [4 / 3, '4:3'],
    [3 / 4, '3:4'],
  ];
  const match = known.find(([r]) => Math.abs(r - ratio) / r < 0.03);
  return match ? match[1] : `${ratio.toFixed(2)}:1`;
}

/** The demo data has no real video files, only poster images standing in for them. */
export const isPlayable = (a: Pick<MediaAsset, 'type' | 'url'>): boolean =>
  a.type === 'video' && !a.url.startsWith('data:image/');

/** Images need alt text for accessibility; videos don't use it here. */
export const needsAlt = (a: Pick<MediaAsset, 'type' | 'altText'>): boolean =>
  a.type === 'image' && !(a.altText ?? '').trim();
