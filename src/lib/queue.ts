import { addDays } from 'date-fns';
import type { Post, QueueSlot } from '@/types/domain';

const minuteOf = (date: Date | string) => Math.floor(new Date(date).getTime() / 60_000);

export interface QueueOccurrence {
  /** Stable id for one slot on one date, e.g. "slot_ch_ig_1|29414400". */
  key: string;
  slot: QueueSlot;
  date: Date;
}

/** Every future time a channel's recurring slots land on, in order. Paused slots are included. */
export function upcomingOccurrences(
  slots: QueueSlot[],
  channelId: string,
  now: Date = new Date(),
  horizonDays = 21,
): QueueOccurrence[] {
  const mine = slots.filter((s) => s.channelId === channelId).sort((a, b) => a.time.localeCompare(b.time));
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const result: QueueOccurrence[] = [];
  for (let offset = 0; offset <= horizonDays; offset++) {
    const day = addDays(startOfToday, offset);
    for (const slot of mine) {
      if (slot.weekday !== day.getDay()) continue;
      const [hours, minutes] = slot.time.split(':').map(Number);
      const date = new Date(day);
      date.setHours(hours ?? 0, minutes ?? 0, 0, 0);
      if (date <= now) continue;
      result.push({ key: `${slot.id}|${minuteOf(date)}`, slot, date });
    }
  }
  return result;
}

export interface QueueRow extends QueueOccurrence {
  /** The post filling this slot, if any. */
  post?: Post;
}

/** Upcoming slots for a channel, each paired with the post that sits in it. */
export function buildQueueRows(
  slots: QueueSlot[],
  posts: Post[],
  channelId: string,
  now: Date = new Date(),
  horizonDays = 21,
): QueueRow[] {
  const bySlot = new Map<string, Post>();
  for (const post of posts) {
    if (post.queueSlotId && post.scheduledAt) {
      bySlot.set(`${post.queueSlotId}|${minuteOf(post.scheduledAt)}`, post);
    }
  }
  return upcomingOccurrences(slots, channelId, now, horizonDays).map((occurrence) => ({
    ...occurrence,
    post: bySlot.get(occurrence.key),
  }));
}

export interface QueueAssignment {
  id: string;
  /** ISO 8601, UTC. */
  scheduledAt: string;
  queueSlotId: string;
}

/**
 * Moving a post from row `from` to row `to` shifts everything in between by one
 * row (empty slots included). The slot times stay put; the posts move between
 * them. Returns only the posts whose slot actually changed.
 */
export function reorderAssignments(rows: QueueRow[], from: number, to: number): QueueAssignment[] {
  if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return [];

  const contents = rows.map((row) => row.post);
  const moved = [...contents];
  const [item] = moved.splice(from, 1);
  moved.splice(to, 0, item);

  const assignments: QueueAssignment[] = [];
  moved.forEach((post, index) => {
    const row = rows[index];
    if (post && row && post.id !== contents[index]?.id) {
      assignments.push({ id: post.id, scheduledAt: row.date.toISOString(), queueSlotId: row.slot.id });
    }
  });
  return assignments;
}

/**
 * The earliest queue slot (within `horizonDays`) for any of the given channels
 * that is in the future and not already taken by a post on the same channel.
 */
export function nextQueueSlot(
  slots: QueueSlot[],
  channelIds: string[],
  posts: Post[],
  now: Date = new Date(),
  horizonDays = 28,
): { date: Date; slot: QueueSlot } | null {
  const taken = new Set(
    posts
      .filter((p) => p.scheduledAt)
      .flatMap((p) => p.channelIds.map((id) => `${id}|${minuteOf(p.scheduledAt as string)}`)),
  );

  const candidates = channelIds
    .flatMap((channelId) =>
      upcomingOccurrences(
        slots.filter((s) => !s.paused),
        channelId,
        now,
        horizonDays,
      ),
    )
    .filter((o) => !taken.has(`${o.slot.channelId}|${minuteOf(o.date)}`))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const first = candidates[0];
  return first ? { date: first.date, slot: first.slot } : null;
}

export function nextQueueTime(
  slots: QueueSlot[],
  channelIds: string[],
  posts: Post[],
  now: Date = new Date(),
  horizonDays = 28,
): Date | null {
  return nextQueueSlot(slots, channelIds, posts, now, horizonDays)?.date ?? null;
}
