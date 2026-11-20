import { describe, expect, it } from 'vitest';
import type { Post } from '@/types/domain';
import { applyPatch } from './posts';

const base: Post = {
  id: 'p1',
  caption: 'Hello',
  mediaIds: [],
  channelIds: ['ig'],
  variants: [],
  status: 'scheduled',
  scheduledAt: '2026-11-23T09:00:00.000Z',
  queueSlotId: 'slot1',
  authorId: 'u1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

describe('applyPatch', () => {
  it('changes only the fields that were given', () => {
    const next = applyPatch(base, { caption: 'New' });
    expect(next.caption).toBe('New');
    expect(next.channelIds).toEqual(['ig']);
    expect(next.scheduledAt).toBe(base.scheduledAt);
  });

  it('clears optional fields when they are null', () => {
    const next = applyPatch(base, { status: 'draft', scheduledAt: null, queueSlotId: null });
    expect(next.status).toBe('draft');
    expect(next.scheduledAt).toBeUndefined();
    expect(next.queueSlotId).toBeUndefined();
  });

  it('does not mutate the original', () => {
    applyPatch(base, { caption: 'New' });
    expect(base.caption).toBe('Hello');
  });

  describe('review clock', () => {
    const now = new Date('2026-11-20T10:00:00.000Z');

    it('starts when a post enters review', () => {
      const next = applyPatch({ ...base, status: 'draft' }, { status: 'needs_approval' }, now);
      expect(next.submittedAt).toBe(now.toISOString());
    });

    it('keeps the original start when other fields change during review', () => {
      const inReview: Post = { ...base, status: 'needs_approval', submittedAt: '2026-11-18T08:00:00.000Z' };
      expect(applyPatch(inReview, { caption: 'Tweaked' }, now).submittedAt).toBe(inReview.submittedAt);
      expect(applyPatch(inReview, { status: 'needs_approval' }, now).submittedAt).toBe(inReview.submittedAt);
    });

    it('stops when the post leaves review', () => {
      const inReview: Post = { ...base, status: 'needs_approval', submittedAt: '2026-11-18T08:00:00.000Z' };
      expect(applyPatch(inReview, { status: 'draft' }, now).submittedAt).toBeUndefined();
    });

    it('can be restored exactly, as undo does', () => {
      const approved: Post = { ...base, status: 'approved', approverId: 'u2' };
      const undone = applyPatch(
        approved,
        { status: 'needs_approval', approverId: null, submittedAt: '2026-11-18T08:00:00.000Z' },
        now,
      );
      expect(undone.status).toBe('needs_approval');
      expect(undone.approverId).toBeUndefined();
      expect(undone.submittedAt).toBe('2026-11-18T08:00:00.000Z');
    });
  });

  it('records the approver and can clear it', () => {
    const approved = applyPatch({ ...base, status: 'needs_approval' }, { status: 'approved', approverId: 'u2' });
    expect(approved.approverId).toBe('u2');
    expect(applyPatch(approved, { approverId: null }).approverId).toBeUndefined();
  });
});
