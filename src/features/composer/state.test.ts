import { describe, expect, it } from 'vitest';
import { altFromCaption, composerReducer, effectiveCaption, initialState, type DraftMedia } from './state';

describe('composerReducer', () => {
  const base = { ...initialState('2099-01-01T09:00:00.000Z'), caption: 'Hello', channelIds: ['ig', 'x'] };

  it('uses the shared caption until a channel is overridden', () => {
    expect(effectiveCaption(base, 'x')).toBe('Hello');
    const next = composerReducer(base, { type: 'override', channelId: 'x', value: 'Short' });
    expect(effectiveCaption(next, 'x')).toBe('Short');
    expect(effectiveCaption(next, 'ig')).toBe('Hello');
  });

  it('keeps an intentionally empty override', () => {
    const next = composerReducer(base, { type: 'override', channelId: 'x', value: '' });
    expect(effectiveCaption(next, 'x')).toBe('');
  });

  it('drops the override when a channel is removed', () => {
    const withOverride = composerReducer(base, { type: 'override', channelId: 'x', value: 'Short' });
    const next = composerReducer(withOverride, { type: 'toggleChannel', id: 'x' });
    expect(next.channelIds).toEqual(['ig']);
    expect(next.overrides).toEqual({});
  });

  it('resets an override back to the shared caption', () => {
    const withOverride = composerReducer(base, { type: 'override', channelId: 'x', value: 'Short' });
    const next = composerReducer(withOverride, { type: 'resetOverride', channelId: 'x' });
    expect(effectiveCaption(next, 'x')).toBe('Hello');
  });

  it('preselects the clicked calendar slot', () => {
    expect(initialState('2099-01-01T09:00:00.000Z').scheduledAt.toISOString()).toBe('2099-01-01T09:00:00.000Z');
  });

  it('moves a past time to a future one', () => {
    expect(initialState('2020-01-01T09:00:00.000Z').scheduledAt.getTime()).toBeGreaterThan(Date.now());
  });

  describe('alt text', () => {
    const image: DraftMedia = { id: 'm1', url: 'u', type: 'image', name: 'a.png', altText: '' };

    it('starts as the caption and follows it until edited', () => {
      let s = composerReducer(base, { type: 'addMedia', items: [image] });
      expect(s.media[0].altText).toBe('Hello');
      s = composerReducer(s, { type: 'caption', value: 'Hello world' });
      expect(s.media[0].altText).toBe('Hello world');
      s = composerReducer(s, { type: 'alt', id: 'm1', value: 'A planet' });
      s = composerReducer(s, { type: 'caption', value: 'Changed again' });
      expect(s.media[0].altText).toBe('A planet');
    });

    it('keeps alt text a library image already has', () => {
      const s = composerReducer(base, { type: 'addMedia', items: [{ ...image, altText: 'Saved alt' }] });
      expect(s.media[0].altText).toBe('Saved alt');
    });

    it('keeps one line of at most 120 characters', () => {
      expect(altFromCaption('One\n\nTwo   three')).toBe('One Two three');
      expect(altFromCaption('x'.repeat(300)).length).toBeLessThanOrEqual(120);
    });
  });
});
