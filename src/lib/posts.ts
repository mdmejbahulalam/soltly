import type { Post, PostStatus, PostVariant } from '@/types/domain';

/**
 * A partial update to a post. `null` clears an optional field (JSON can't carry
 * `undefined`), so `scheduledAt: null` means "unschedule".
 */
export interface PostPatch {
  caption?: string;
  channelIds?: string[];
  mediaIds?: string[];
  variants?: PostVariant[];
  status?: PostStatus;
  scheduledAt?: string | null;
  queueSlotId?: string | null;
  approverId?: string | null;
  /** Normally derived from `status`; pass it to restore an exact value (undo). */
  submittedAt?: string | null;
}

/** Shared by the mock API and the optimistic updates so they always agree. */
export function applyPatch(post: Post, patch: PostPatch, now: Date = new Date()): Post {
  const { scheduledAt, queueSlotId, approverId, submittedAt, ...rest } = patch;
  const next: Post = { ...post, updatedAt: now.toISOString() };

  if (rest.caption !== undefined) next.caption = rest.caption;
  if (rest.channelIds !== undefined) next.channelIds = rest.channelIds;
  if (rest.mediaIds !== undefined) next.mediaIds = rest.mediaIds;
  if (rest.variants !== undefined) next.variants = rest.variants;
  if (rest.status !== undefined) {
    next.status = rest.status;
    // The review clock starts when a post enters review and stops when it leaves.
    if (rest.status !== 'needs_approval') next.submittedAt = undefined;
    else if (post.status !== 'needs_approval') next.submittedAt = now.toISOString();
  }
  if (scheduledAt !== undefined) next.scheduledAt = scheduledAt ?? undefined;
  if (queueSlotId !== undefined) next.queueSlotId = queueSlotId ?? undefined;
  if (approverId !== undefined) next.approverId = approverId ?? undefined;
  if (submittedAt !== undefined) next.submittedAt = submittedAt ?? undefined;
  return next;
}
