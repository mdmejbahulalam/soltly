import { format, isToday } from 'date-fns';
import { CalendarPlus } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/cn';
import { monthAgenda } from '@/lib/calendar';
import { can } from '@/lib/permissions';
import { dayKey } from '@/lib/dates';
import { useSession } from '@/store/session';
import { useUI } from '@/store/ui';
import type { Channel, Post } from '@/types/domain';
import { useMovePost } from './useMovePost';
import { PostChip } from './PostChip';

interface Props {
  anchor: Date;
  posts: Post[];
  channelsById: Map<string, Channel>;
}

/** An agenda: only the days of the month that have posts, each with its posts in time order. */
export function ListView({ anchor, posts, channelsById }: Props) {
  const movePost = useMovePost();
  const role = useSession((s) => s.role);
  const openComposer = useUI((s) => s.openComposer);
  const agenda = useMemo(() => monthAgenda(posts, anchor), [posts, anchor]);

  if (agenda.length === 0) {
    return (
      <EmptyState
        Icon={CalendarPlus}
        title={`Nothing scheduled in ${format(anchor, 'MMMM')}`}
        description="Use the arrows to look at another month, or schedule a post for this one."
        action={
          can(role, 'create') && (
            <Button variant="primary" onClick={() => openComposer()}>
              Create a post
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <ol className="mx-auto max-w-3xl space-y-5">
        {agenda.map(({ day, posts: dayPosts }) => (
          <li key={dayKey(day)}>
            <h2 className={cn('mb-2 text-sm font-semibold', isToday(day) && 'text-accent')}>
              {format(day, 'EEEE, MMM d')}
              {isToday(day) && (
                <span className="ml-2 text-xs font-medium">
                  <span className="sr-only">, </span>Today
                </span>
              )}
            </h2>
            <ul className="flex flex-col gap-1.5">
              {dayPosts.map((post) => (
                <li key={post.id}>
                  <PostChip post={post} channelsById={channelsById} onMove={movePost} dragDisabled />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
