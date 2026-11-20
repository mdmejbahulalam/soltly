import { describe, expect, it } from 'vitest';
import type { Post } from '@/types/domain';
import { columnFor, groupByColumn, isOverdue, waitingSince } from './workflow';

const now = new Date('2026-11-20T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const hoursAhead = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

function post(id: string, overrides: Partial<Post> = {}): Post {
  return {
    id,
    caption: id,
    mediaIds: [],
    channelIds: ['ch'],
    variants: [],
    status: 'draft',
    authorId: 'u1',
    createdAt: hoursAgo(100),
    updatedAt: hoursAgo(50),
    ...overrides,
  };
}

describe('columnFor', () => {
  it('maps each status to its stage', () => {
    expect(columnFor(post('a', { status: 'draft' }), now)).toBe('draft');
    expect(columnFor(post('b', { status: 'needs_approval' }), now)).toBe('in_review');
    expect(columnFor(post('c', { status: 'approved' }), now)).toBe('approved');
    expect(columnFor(post('d', { status: 'scheduled', scheduledAt: hoursAhead(5) }), now)).toBe('scheduled');
  });

  it('leaves out posts that are finished or already due', () => {
    expect(columnFor(post('e', { status: 'published' }), now)).toBeNull();
    expect(columnFor(post('f', { status: 'failed' }), now)).toBeNull();
    expect(columnFor(post('g', { status: 'scheduled', scheduledAt: hoursAgo(1) }), now)).toBeNull();
    expect(columnFor(post('h', { status: 'scheduled' }), now)).toBeNull();
  });
});

describe('groupByColumn', () => {
  it('puts the longest-waiting review first', () => {
    const groups = groupByColumn(
      [
        post('recent', { status: 'needs_approval', submittedAt: hoursAgo(3) }),
        post('oldest', { status: 'needs_approval', submittedAt: hoursAgo(60) }),
        post('middle', { status: 'needs_approval', submittedAt: hoursAgo(20) }),
      ],
      now,
    );
    expect(groups.in_review.map((p) => p.id)).toEqual(['oldest', 'middle', 'recent']);
  });

  it('orders approved and scheduled by publish time, drafts by last edit', () => {
    const groups = groupByColumn(
      [
        post('later', { status: 'approved', scheduledAt: hoursAhead(30) }),
        post('sooner', { status: 'approved', scheduledAt: hoursAhead(2) }),
        post('d-old', { updatedAt: hoursAgo(80) }),
        post('d-new', { updatedAt: hoursAgo(1) }),
      ],
      now,
    );
    expect(groups.approved.map((p) => p.id)).toEqual(['sooner', 'later']);
    expect(groups.draft.map((p) => p.id)).toEqual(['d-new', 'd-old']);
  });

  it('returns every column even when empty', () => {
    expect(groupByColumn([], now)).toEqual({ draft: [], in_review: [], approved: [], scheduled: [] });
  });
});

describe('review waiting time', () => {
  it('uses submittedAt, falling back to the last edit', () => {
    expect(waitingSince(post('a', { submittedAt: hoursAgo(5) }))).toBe(hoursAgo(5));
    const legacy = post('b', { updatedAt: hoursAgo(9) });
    expect(waitingSince(legacy)).toBe(legacy.updatedAt);
  });

  it('flags reviews older than two days as overdue', () => {
    expect(isOverdue(post('a', { status: 'needs_approval', submittedAt: hoursAgo(49) }), now)).toBe(true);
    expect(isOverdue(post('b', { status: 'needs_approval', submittedAt: hoursAgo(47) }), now)).toBe(false);
    expect(isOverdue(post('c', { status: 'approved', submittedAt: hoursAgo(100) }), now)).toBe(false);
  });
});
