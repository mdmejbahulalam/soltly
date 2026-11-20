import { describe, expect, it } from 'vitest';
import type { Post, QueueSlot } from '@/types/domain';
import { buildQueueRows, nextQueueSlot, nextQueueTime, reorderAssignments, upcomingOccurrences } from './queue';

const slot = (id: string, channelId: string, weekday: number, time: string, paused = false): QueueSlot => ({
  id,
  channelId,
  weekday,
  time,
  paused,
});

function post(channelId: string, when: Date): Post {
  return {
    id: 'p',
    caption: 'x',
    mediaIds: [],
    channelIds: [channelId],
    variants: [],
    status: 'scheduled',
    scheduledAt: when.toISOString(),
    authorId: 'u',
    createdAt: when.toISOString(),
    updatedAt: when.toISOString(),
  };
}

describe('nextQueueTime', () => {
  // Fri 20 Nov 2026, noon
  const now = new Date(2026, 10, 20, 12, 0);

  it('returns the next slot for the channel', () => {
    const slots = [slot('a', 'ig', 1, '09:00')]; // Mondays
    expect(nextQueueTime(slots, ['ig'], [], now)).toEqual(new Date(2026, 10, 23, 9, 0));
  });

  it('skips slots earlier today and already-taken slots', () => {
    const slots = [slot('a', 'ig', 5, '09:00'), slot('b', 'ig', 1, '09:00')];
    const taken = [post('ig', new Date(2026, 10, 23, 9, 0))];
    // Fri 09:00 already passed, Mon 23 is taken, so next Friday.
    expect(nextQueueTime(slots, ['ig'], taken, now)).toEqual(new Date(2026, 10, 27, 9, 0));
  });

  it('ignores paused slots and other channels', () => {
    const slots = [slot('a', 'ig', 1, '09:00', true), slot('b', 'li', 1, '09:00')];
    expect(nextQueueTime(slots, ['ig'], [], now)).toBeNull();
  });
});

describe('nextQueueSlot', () => {
  const now = new Date(2026, 10, 20, 12, 0);

  it('returns the slot as well as the time', () => {
    const slots = [slot('a', 'ig', 1, '09:00')];
    const result = nextQueueSlot(slots, ['ig'], [], now);
    expect(result?.slot.id).toBe('a');
    expect(result?.date).toEqual(new Date(2026, 10, 23, 9, 0));
  });

  it('picks the earliest slot across several channels', () => {
    const slots = [slot('a', 'ig', 1, '09:00'), slot('b', 'li', 6, '08:00')];
    expect(nextQueueSlot(slots, ['ig', 'li'], [], now)?.slot.id).toBe('b'); // Sat 21 comes before Mon 23
  });
});

describe('upcomingOccurrences', () => {
  const now = new Date(2026, 10, 20, 12, 0); // Fri

  it('lists future slot times in order and includes paused slots', () => {
    const slots = [slot('a', 'ig', 1, '09:00'), slot('b', 'ig', 5, '17:00', true)];
    const dates = upcomingOccurrences(slots, 'ig', now, 9).map((o) => o.date);
    expect(dates).toEqual([
      new Date(2026, 10, 20, 17, 0), // today, later
      new Date(2026, 10, 23, 9, 0),
      new Date(2026, 10, 27, 17, 0),
    ]);
  });
});

describe('buildQueueRows + reorderAssignments', () => {
  const now = new Date(2026, 10, 20, 12, 0);
  const slots = [slot('a', 'ig', 1, '09:00'), slot('b', 'ig', 3, '09:00'), slot('c', 'ig', 5, '17:00')];
  // Fri 20 17:00 (slot c), Mon 23 (a), Wed 25 (b), Fri 27 17:00 (c)...
  const withSlot = (id: string, slotId: string, when: Date): Post => ({ ...post('ig', when), id, queueSlotId: slotId });
  const posts = [
    withSlot('p1', 'c', new Date(2026, 10, 20, 17, 0)),
    withSlot('p3', 'b', new Date(2026, 10, 25, 9, 0)),
  ];
  const rows = buildQueueRows(slots, posts, 'ig', now, 9);

  it('pairs posts with the slot they sit in and leaves gaps empty', () => {
    expect(rows.map((r) => r.post?.id)).toEqual(['p1', undefined, 'p3', undefined]);
  });

  it('moves a post down and shifts the rows in between', () => {
    const result = reorderAssignments(rows, 0, 2);
    // contents [p1, -, p3, -] -> [-, p3, p1, -]
    expect(result).toEqual([
      { id: 'p3', scheduledAt: new Date(2026, 10, 23, 9, 0).toISOString(), queueSlotId: 'a' },
      { id: 'p1', scheduledAt: new Date(2026, 10, 25, 9, 0).toISOString(), queueSlotId: 'b' },
    ]);
  });

  it('moves a post into an empty slot', () => {
    expect(reorderAssignments(rows, 2, 3)).toEqual([
      { id: 'p3', scheduledAt: rows[3]?.date.toISOString(), queueSlotId: 'c' },
    ]);
  });

  it('does nothing when the row did not change', () => {
    expect(reorderAssignments(rows, 1, 1)).toEqual([]);
  });
});
