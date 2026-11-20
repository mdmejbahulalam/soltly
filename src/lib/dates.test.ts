import { describe, expect, it } from 'vitest';
import { formatWeekRange, weekDays } from './dates';

describe('weekDays', () => {
  it('returns seven days starting on Monday', () => {
    const days = weekDays(new Date(2026, 10, 20)); // Fri 20 Nov 2026
    expect(days).toHaveLength(7);
    expect(days[0]?.getDay()).toBe(1);
    expect(days[0]?.getDate()).toBe(16);
    expect(days[6]?.getDate()).toBe(22);
  });
});

describe('formatWeekRange', () => {
  it('collapses the month when the week is inside one month', () => {
    expect(formatWeekRange(new Date(2026, 10, 20))).toBe('Nov 16 – 22, 2026');
  });

  it('shows both months when the week spans two', () => {
    expect(formatWeekRange(new Date(2026, 10, 30))).toBe('Nov 30 – Dec 6, 2026');
  });

  it('shows both years across New Year', () => {
    expect(formatWeekRange(new Date(2026, 11, 31))).toBe('Dec 28, 2026 – Jan 3, 2027');
  });
});
