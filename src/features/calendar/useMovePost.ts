import { format } from 'date-fns';
import { useCallback } from 'react';
import { useReschedulePost } from '@/api/client';
import { canReschedule } from '@/lib/reschedule';
import { dismissToast, toast } from '@/store/toasts';
import type { Post } from '@/types/domain';

const WHEN = "EEE, MMM d 'at' h:mm a";

/**
 * Moves a post to a new time with an optimistic update and an Undo toast.
 * Returns true when the move was accepted (so a caller can close its UI).
 */
export function useMovePost() {
  const { mutate } = useReschedulePost();

  return useCallback(
    (post: Post, to: Date): boolean => {
      const from = post.scheduledAt;
      if (!from || !canReschedule(post.status)) return false;

      if (to.getTime() <= Date.now()) {
        toast({ title: "Can't move to the past", description: 'Pick a time in the future.' });
        return false;
      }
      if (to.getTime() === new Date(from).getTime()) return false;

      const fromStatus = post.status;
      const toastId = toast({
        title: 'Post moved',
        description: format(to, WHEN),
        action: {
          label: 'Undo',
          onClick: () =>
            mutate(
              { id: post.id, scheduledAt: from, status: fromStatus, queueSlotId: post.queueSlotId ?? null },
              {
                onError: () =>
                  toast({ title: "Couldn't undo the move", description: 'Please move it back manually.' }),
              },
            ),
        },
      });

      mutate(
        { id: post.id, scheduledAt: to.toISOString() },
        {
          onError: () => {
            dismissToast(toastId);
            toast({
              title: "Couldn't move the post",
              description: `It is back at ${format(new Date(from), WHEN)}.`,
            });
          },
        },
      );
      return true;
    },
    [mutate],
  );
}
