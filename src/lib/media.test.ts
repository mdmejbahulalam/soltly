import { describe, expect, it } from 'vitest';
import type { MediaAsset } from '@/types/domain';
import {
  aspectLabel,
  filterMedia,
  folderCounts,
  mergeTags,
  needsAlt,
  NO_FILTERS,
  normalizeTag,
  sortMedia,
  tagCounts,
} from './media';

function asset(id: string, overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id,
    name: id,
    url: `u/${id}`,
    type: 'image',
    width: 1080,
    height: 1080,
    folder: 'Brand',
    tags: [],
    usageCount: 0,
    createdAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('normalizeTag', () => {
  it('lower-cases, strips # and punctuation, and dashes spaces', () => {
    expect(normalizeTag('  #Behind The Scenes! ')).toBe('behind-the-scenes');
    expect(normalizeTag('###')).toBe('');
    expect(normalizeTag('Café')).toBe('café');
  });
});

describe('mergeTags', () => {
  it('adds new tags once, in order, ignoring blanks', () => {
    expect(mergeTags(['logo'], ['#Hero', 'logo', ' ', 'hero'])).toEqual(['logo', 'hero']);
  });
});

describe('filterMedia', () => {
  const assets = [
    asset('logo-dark', { tags: ['logo', 'brand'], altText: 'Dark logo' }),
    asset('team-photo', { folder: 'Team', tags: ['people'] }),
    asset('demo-reel', { type: 'video', folder: 'Product', tags: ['demo', 'brand'] }),
  ];

  it('returns everything with no filters', () => {
    expect(filterMedia(assets, NO_FILTERS)).toHaveLength(3);
  });

  it('filters by folder and type', () => {
    expect(filterMedia(assets, { ...NO_FILTERS, folder: 'Team' }).map((a) => a.id)).toEqual(['team-photo']);
    expect(filterMedia(assets, { ...NO_FILTERS, type: 'video' }).map((a) => a.id)).toEqual(['demo-reel']);
  });

  it('requires every selected tag', () => {
    expect(filterMedia(assets, { ...NO_FILTERS, tags: ['brand'] })).toHaveLength(2);
    expect(filterMedia(assets, { ...NO_FILTERS, tags: ['brand', 'logo'] }).map((a) => a.id)).toEqual(['logo-dark']);
  });

  it('searches name, alt text and tags, ignoring case', () => {
    expect(filterMedia(assets, { ...NO_FILTERS, query: 'DARK' }).map((a) => a.id)).toEqual(['logo-dark']);
    expect(filterMedia(assets, { ...NO_FILTERS, query: 'peop' }).map((a) => a.id)).toEqual(['team-photo']);
    expect(filterMedia(assets, { ...NO_FILTERS, query: 'nothing' })).toEqual([]);
  });
});

describe('sortMedia', () => {
  const assets = [
    asset('b', { usageCount: 1, createdAt: '2026-11-02T00:00:00.000Z' }),
    asset('a10', { usageCount: 5, createdAt: '2026-11-01T00:00:00.000Z' }),
    asset('a2', { usageCount: 5, createdAt: '2026-11-03T00:00:00.000Z' }),
  ];

  it('sorts newest first', () => {
    expect(sortMedia(assets, 'newest').map((a) => a.id)).toEqual(['a2', 'b', 'a10']);
  });
  it('sorts most used first, then by name', () => {
    expect(sortMedia(assets, 'most_used').map((a) => a.id)).toEqual(['a2', 'a10', 'b']);
  });
  it('sorts names with numbers naturally and does not mutate', () => {
    expect(sortMedia(assets, 'name').map((a) => a.id)).toEqual(['a2', 'a10', 'b']);
    expect(assets.map((a) => a.id)).toEqual(['b', 'a10', 'a2']);
  });
});

describe('counts', () => {
  const assets = [
    asset('1', { folder: 'Brand', tags: ['x', 'y'] }),
    asset('2', { folder: 'Brand', tags: ['x'] }),
    asset('3', { folder: 'Team', tags: ['x'] }),
  ];

  it('counts tags, most common first', () => {
    expect(tagCounts(assets)).toEqual([
      { tag: 'x', count: 3 },
      { tag: 'y', count: 1 },
    ]);
  });

  it('lists empty folders too', () => {
    expect(folderCounts(assets, ['Brand', 'Team', 'Events'])).toEqual([
      { folder: 'Brand', count: 2 },
      { folder: 'Events', count: 0 },
      { folder: 'Team', count: 1 },
    ]);
  });
});

describe('aspectLabel', () => {
  it('names common shapes and falls back to a ratio', () => {
    expect(aspectLabel(1080, 1080)).toBe('1:1');
    expect(aspectLabel(1080, 1350)).toBe('4:5');
    expect(aspectLabel(1920, 1080)).toBe('16:9');
    expect(aspectLabel(1200, 628)).toBe('1.91:1');
    expect(aspectLabel(1000, 400)).toBe('2.50:1');
    expect(aspectLabel(0, 0)).toBe('');
  });
});

describe('needsAlt', () => {
  it('flags images without alt text only', () => {
    expect(needsAlt({ type: 'image', altText: '  ' })).toBe(true);
    expect(needsAlt({ type: 'image', altText: 'A dog' })).toBe(false);
    expect(needsAlt({ type: 'video' })).toBe(false);
  });
});
