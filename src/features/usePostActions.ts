import { format } from 'date-fns';
import { useCallback } from 'react';
import { useCreatePost, useDeletePost, useUpdatePost } from '@/api/client';
import type { PostPatch } from '@/lib/posts';
import { dismissToast, toast } from '@/store/toasts';
import type { Post, QueueSlot } from '@/types/domain';

const WHEN = "EEE, MMM d 'at' h:mm a";

/** How a post looked before an action, so Undo can put it back exactly. */
function snapshot(post: Post): PostPatch {
  return {
    status: post.status,
    scheduledAt: post.scheduledAt ?? null,
    queueSlotId: post.queueSlotId ?? null,
  };
}

/**
 * Actions shared by the Queue and Drafts pages. Each one updates the screen at
 * once, shows a toast with Undo, and reports a failure if the server refuses.
 */
export function usePostActions() {
  const { mutate: update } = useUpdatePost();
  const { mutate: remove } = useDeletePost();
  const { mutate: create } = useCreatePost();

  /** Puts a post at a time, optionally in a queue slot. Returns false if the time has passed. */
  const schedule = useCallback(
    (post: Post, when: Date, slot?: QueueSlot): boolean => {
      if (when.getTime() <= Date.now()) {
        toast({ title: "Can't schedule in the past", description: 'Pick a time in the future.' });
        return false;
      }
      const before = snapshot(post);
      const toastId = toast({
        title: slot ? 'Added to queue' : 'Post scheduled',
        description: format(when, WHEN),
        action: { label: 'Undo', onClick: () => update({ id: post.id, patch: before }) },
      });
      update(
        {
          id: post.id,
          patch: { status: 'scheduled', scheduledAt: when.toISOString(), queueSlotId: slot?.id ?? null },
        },
        {
          onError: () => {
            dismissToast(toastId);
            toast({ title: "Couldn't schedule the post", description: 'Nothing was changed.' });
          },
        },
      );
      return true;
    },
    [update],
  );

  /** Takes a post out of the schedule and back into drafts. */
  const unschedule = useCallback(
    (post: Post) => {
      const before = snapshot(post);
      const toastId = toast({
        title: 'Moved back to drafts',
        action: { label: 'Undo', onClick: () => update({ id: post.id, patch: before }) },
      });
      update(
        { id: post.id, patch: { status: 'draft', scheduledAt: null, queueSlotId: null } },
        {
          onError: () => {
            dismissToast(toastId);
            toast({ title: "Couldn't move the post", description: 'Nothing was changed.' });
          },
        },
      );
    },
    [update],
  );

  const deletePost = useCallback(
    (post: Post) => {
      const toastId = toast({
        title: 'Post deleted',
        action: {
          label: 'Undo',
          onClick: () =>
            create(post, {
              onError: () => toast({ title: "Couldn't restore the post", description: 'Please try again.' }),
            }),
        },
      });
      remove(post.id, {
        onError: () => {
          dismissToast(toastId);
          toast({ title: "Couldn't delete the post", description: 'It is still there.' });
        },
      });
    },
    [remove, create],
  );

  return { schedule, unschedule, deletePost };
}
