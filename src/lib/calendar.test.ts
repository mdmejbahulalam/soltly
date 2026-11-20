import { describe, expect, it } from 'vitest';
import { dayKey } from './dates';
import { defaultView, groupByDay, monthAgenda, monthGrid, parseView, shiftAnchor, viewTitle } from './calendar';
import type { Post } from '@/types/domain';

const post = (id: string, scheduledAt?: string): Post => ({
  id,
  caption: id,
  mediaIds: [],
  channelIds: [],
  variants: [],
  status: 'scheduled',
  scheduledAt,
  authorId: 'u',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

describe('monthGrid', () => {
  it('pads to whole Monday-first weeks that cover the month', () => {
    const weeks = monthGrid(new Date(2026, 10, 18)); // November 2026 starts on a Sunday
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(dayKey(weeks[0]![0]!)).toBe('2026-10-26'); // the Monday before Sunday Nov 1
    expect(dayKey(weeks.at(-1)!.at(-1)!)).toBe('2026-12-06'); // Nov 30 is a Monday, so a sixth week follows
    expect(weeks).toHaveLength(6);
  });

  it('uses only four rows when the month fits exactly', () => {
    // February 2027 starts on a Monday and has 28 days.
    const weeks = monthGrid(new Date(2027, 1, 10));
    expect(weeks).toHaveLength(4);
    expect(dayKey(weeks[0]![0]!)).toBe('2027-02-01');
    expect(dayKey(weeks[3]![6]!)).toBe('2027-02-28');
  });
});

describe('shiftAnchor', () => {
  const d = new Date(2026, 0, 31);
  it('moves by the unit the view shows', () => {
    expect(dayKey(shiftAnchor('day', d, 1))).toBe('2026-02-01');
    expect(dayKey(shiftAnchor('week', d, -1))).toBe('2026-01-24');
    expect(dayKey(shiftAnchor('month', d, 1))).toBe('2026-02-28');
    expect(dayKey(shiftAnchor('list', d, -1))).toBe('2025-12-31');
  });
});

describe('viewTitle', () => {
  const d = new Date(2026, 10, 18);
  it('names the period', () => {
    expect(viewTitle('month', d)).toBe('November 2026');
    expect(viewTitle('day', d)).toBe('Wednesday, Nov 18, 2026');
    expect(viewTitle('week', d)).toBe('Nov 16 – 22, 2026');
  });
});

describe('view parsing', () => {
  it('accepts known views only', () => {
    expect(parseView('month')).toBe('month');
    expect(parseView('year')).toBeNull();
    expect(parseView(null)).toBeNull();
  });
  it('defaults to day on phones and week otherwise', () => {
    expect(defaultView(375)).toBe('day');
    expect(defaultView(1024)).toBe('week');
  });
});

describe('grouping', () => {
  const a = new Date(2026, 10, 18, 15, 0).toISOString();
  const b = new Date(2026, 10, 18, 9, 0).toISOString();
  const c = new Date(2026, 11, 2, 9, 0).toISOString();

  it('groups by local day, earliest first, skipping unscheduled posts', () => {
    const map = groupByDay([post('late', a), post('early', b), post('draft')]);
    expect(map.get('2026-11-18')?.map((p) => p.id)).toEqual(['early', 'late']);
    expect(map.size).toBe(1);
  });

  it('builds a month agenda of only the days that have posts', () => {
    const agenda = monthAgenda([post('x', a), post('y', c)], new Date(2026, 10, 1));
    expect(agenda).toHaveLength(1);
    expect(dayKey(agenda[0]!.day)).toBe('2026-11-18');
  });
});
