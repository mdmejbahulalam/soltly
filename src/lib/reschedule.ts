import type { PostStatus } from '@/types/domain';

/** Published (or publishing) posts are already out the door. */
export function canReschedule(status: PostStatus): boolean {
  return status !== 'published' && status !== 'publishing';
}

/**
 * Moving a draft or a failed post to a time puts it back in the schedule.
 * Every other status is kept as it was. The mock API and the optimistic
 * update both use this so they agree.
 */
export function statusAfterReschedule(status: PostStatus): PostStatus {
  return status === 'draft' || status === 'failed' ? 'scheduled' : status;
}
