import { format } from 'date-fns';
import { useCallback } from 'react';
import { ApiError, useApprovePost, useRequestChanges, useUpdatePost } from '@/api/client';
import type { PostPatch } from '@/lib/posts';
import { dismissToast, toast } from '@/store/toasts';
import type { Post } from '@/types/domain';

const WHEN = "EEE, MMM d 'at' h:mm a";

/** The server's own words when it refuses (e.g. a role problem); a generic line otherwise. */
const why = (error: unknown, fallback: string) =>
  error instanceof ApiError && error.status === 403 ? error.message : fallback;

/** How a post stood before an action, so Undo can put it back exactly, review clock included. */
function before(post: Post): PostPatch {
  return {
    status: post.status,
    approverId: post.approverId ?? null,
    submittedAt: post.submittedAt ?? null,
    scheduledAt: post.scheduledAt ?? null,
  };
}

export const hasFutureTime = (post: Post): boolean =>
  post.scheduledAt !== undefined && new Date(post.scheduledAt).getTime() > Date.now();

/**
 * The moves along Draft → In review → Approved → Scheduled. Each one shows on
 * the board at once, offers Undo, and says so if the server refuses.
 */
export function useApprovalActions() {
  const { mutate: approveMutate } = useApprovePost();
  const { mutate: changesMutate } = useRequestChanges();
  const { mutate: update } = useUpdatePost();

  const undo = useCallback(
    (post: Post) => () =>
      update(
        { id: post.id, patch: before(post) },
        { onError: (e) => toast({ title: "Couldn't undo that", description: why(e, 'Please try again.') }) },
      ),
    [update],
  );

  const approve = useCallback(
    (post: Post) => {
      const toastId = toast({
        title: 'Post approved',
        description: 'It is ready to schedule.',
        action: { label: 'Undo', onClick: undo(post) },
      });
      approveMutate(post.id, {
        onError: (e) => {
          dismissToast(toastId);
          toast({ title: "Couldn't approve the post", description: why(e, 'Nothing was changed.') });
        },
      });
    },
    [approveMutate, undo],
  );

  const requestChanges = useCallback(
    (post: Post, note: string) => {
      const toastId = toast({
        title: 'Changes requested',
        description: 'The post is back in drafts with your note.',
        action: { label: 'Undo', onClick: undo(post) },
      });
      changesMutate(
        { id: post.id, note },
        {
          onError: (e) => {
            dismissToast(toastId);
            toast({ title: "Couldn't send your note", description: why(e, 'Nothing was changed.') });
          },
        },
      );
    },
    [changesMutate, undo],
  );

  /** Draft → In review, or In review → Draft (withdraw). */
  const moveTo = useCallback(
    (post: Post, status: 'draft' | 'needs_approval') => {
      const toastId = toast({
        title: status === 'needs_approval' ? 'Sent for review' : 'Withdrawn from review',
        action: { label: 'Undo', onClick: undo(post) },
      });
      update(
        { id: post.id, patch: { status } },
        {
          onError: (e) => {
            dismissToast(toastId);
            toast({ title: "Couldn't update the post", description: why(e, 'Nothing was changed.') });
          },
        },
      );
    },
    [update, undo],
  );

  /** Approved → Scheduled, at the post's own time unless a new one is given. */
  const schedule = useCallback(
    (post: Post, when?: Date): boolean => {
      const target = when ?? (post.scheduledAt ? new Date(post.scheduledAt) : undefined);
      if (!target || target.getTime() <= Date.now()) {
        toast({ title: 'Pick a time in the future', description: 'That time has already passed.' });
        return false;
      }
      const toastId = toast({
        title: 'Post scheduled',
        description: format(target, WHEN),
        action: { label: 'Undo', onClick: undo(post) },
      });
      update(
        { id: post.id, patch: { status: 'scheduled', scheduledAt: target.toISOString() } },
        {
          onError: (e) => {
            dismissToast(toastId);
            toast({ title: "Couldn't schedule the post", description: why(e, 'Nothing was changed.') });
          },
        },
      );
      return true;
    },
    [update, undo],
  );

  return { approve, requestChanges, moveTo, schedule };
}
