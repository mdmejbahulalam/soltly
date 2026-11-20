import { describe, expect, it } from 'vitest';
import {
  countChars,
  truncateToLimit,
  validateAspectRatio,
  validateCaption,
  validateMedia,
  validateSchedule,
} from './validation';

describe('validateCaption', () => {
  it('requires a channel and a caption', () => {
    const codes = validateCaption('   ', []).map((i) => i.code);
    expect(codes).toContain('no_channels');
    expect(codes).toContain('empty');
  });

  it('flags captions over the X limit but not LinkedIn', () => {
    const caption = 'a'.repeat(300);
    const issues = validateCaption(caption, ['x', 'linkedin']);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'too_long', platform: 'x' });
    expect(issues[0]?.message).toContain('20 characters over');
  });

  it('counts an emoji as one character', () => {
    expect(countChars('hi 👍')).toBe(4);
  });
});

describe('truncateToLimit', () => {
  it('leaves short text alone', () => {
    expect(truncateToLimit('hello', 10)).toBe('hello');
  });

  it('cuts to the limit including the ellipsis', () => {
    const result = truncateToLimit('a'.repeat(300), 280);
    expect(countChars(result)).toBe(280);
    expect(result.endsWith('…')).toBe(true);
  });
});

describe('validateMedia', () => {
  it('warns about images without alt text only', () => {
    const issues = validateMedia([
      { id: 'a', type: 'image', altText: 'A dog' },
      { id: 'b', type: 'image' },
      { id: 'c', type: 'video' },
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'missing_alt', severity: 'warning', mediaId: 'b' });
  });
});

describe('validateAspectRatio', () => {
  const tall = { id: 't', type: 'image' as const, width: 500, height: 1000 };
  const square = { id: 's', type: 'image' as const, width: 1000, height: 1000 };

  it('flags images outside 4:5 – 1.91:1 for Instagram', () => {
    const issues = validateAspectRatio([tall, square], ['instagram']);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.mediaId).toBe('t');
  });

  it('ignores other platforms', () => {
    expect(validateAspectRatio([tall], ['linkedin'])).toHaveLength(0);
  });
});

describe('validateSchedule', () => {
  const now = new Date(2026, 10, 20, 12, 0);

  it('rejects times in the past', () => {
    expect(validateSchedule(new Date(2026, 10, 20, 11, 0), now)[0]?.code).toBe('past_time');
  });

  it('accepts future times', () => {
    expect(validateSchedule(new Date(2026, 10, 21, 9, 0), now)).toHaveLength(0);
  });
});
