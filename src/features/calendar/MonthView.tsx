import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { useDroppable } from '@dnd-kit/core';
import * as Popover from '@radix-ui/react-popover';
import { addDays, format, isSameMonth, isToday, startOfDay } from 'date-fns';
import { Plus } from 'lucide-react';
import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { groupByDay, monthGrid } from '@/lib/calendar';
import { dayKey, slotDate, weekDays } from '@/lib/dates';
import { STATUS } from '@/lib/status';
import { useUI } from '@/store/ui';
import type { Channel, Post } from '@/types/domain';
import { useCalendarDrag, type DropData } from './CalendarDnd';
import { PostChip } from './PostChip';

interface Props {
  anchor: Date;
  posts: Post[];
  channelsById: Map<string, Channel>;
  /** Jump to the day view for a date (what tapping a day does on a phone). */
  onOpenDay: (day: Date) => void;
}

/** Chips shown in a cell before the rest collapse into "+N more". */
const MAX_CHIPS = 3;

interface CellProps extends Omit<Props, 'anchor' | 'posts'> {
  day: Date;
  inMonth: boolean;
  posts: Post[];
}

function DayCell({ day, inMonth, posts, channelsById, onOpenDay }: CellProps) {
  const openComposer = useUI((s) => s.openComposer);
  const canCreate = can(useSession((s) => s.role), 'create');
  const { dragging, movePost } = useCalendarDrag();
  const today = isToday(day);
  // A day that has fully passed can't take a rescheduled post.
  const past = addDays(startOfDay(day), 1).getTime() <= Date.now();
  const data: DropData = { day };
  const { setNodeRef, isOver } = useDroppable({ id: `day:${dayKey(day)}`, data, disabled: past });

  const shown = posts.slice(0, MAX_CHIPS);
  const hidden = posts.slice(MAX_CHIPS);
  const label = format(day, 'EEEE MMMM d');

  return (
    <div
      ref={setNodeRef}
      role="gridcell"
      aria-label={`${label}, ${posts.length} ${posts.length === 1 ? 'post' : 'posts'}`}
      className={cn(
        'group relative min-h-16 min-w-0 border-t border-l border-line transition-colors md:min-h-28',
        !inMonth && 'bg-surface-2/50',
        today && 'bg-accent-soft/40',
        dragging && past && 'opacity-50',
        isOver && 'bg-accent-soft ring-2 ring-accent ring-inset',
      )}
    >
      {/* Phones: too narrow for chips, so a day is a tap target with status dots. */}
      <button
        type="button"
        onClick={() => onOpenDay(day)}
        aria-label={`Open ${label}, ${posts.length} ${posts.length === 1 ? 'post' : 'posts'}`}
        className="flex size-full flex-col items-center gap-1 p-1 md:hidden"
      >
        <span
          className={cn(
            'flex size-6 items-center justify-center rounded-full text-xs font-semibold',
            !inMonth && 'text-muted',
            today && 'bg-accent text-accent-ink',
          )}
          aria-hidden="true"
        >
          {format(day, 'd')}
        </span>
        {posts.length > 0 && (
          <span className="flex flex-wrap justify-center gap-0.5" aria-hidden="true">
            {posts.slice(0, 4).map((post) => (
              <span key={post.id} className={cn('size-1.5 rounded-full bg-current', STATUS[post.status].text)} />
            ))}
          </span>
        )}
      </button>

      {/* Larger screens: the date, a quick-create button and the post chips. */}
      <div className="hidden p-1 md:block">
        <div className="flex items-center justify-between">
          <span
            className={cn(
              'flex size-6 items-center justify-center rounded-full text-xs font-semibold',
              !inMonth && 'text-muted',
              today && 'bg-accent text-accent-ink',
            )}
            aria-current={today ? 'date' : undefined}
            aria-hidden="true"
          >
            {format(day, 'd')}
          </span>
          {canCreate && <button
            type="button"
            data-dense
            onClick={() => openComposer({ date: slotDate(day, 9).toISOString() })}
            aria-label={`Create post on ${label}`}
            className="flex size-6 items-center justify-center rounded-ctl text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:bg-surface-2 focus-visible:opacity-100"
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </button>}
        </div>

        {posts.length > 0 && (
          <ul className="mt-1 flex flex-col gap-1">
            {shown.map((post) => (
              <li key={post.id}>
                <PostChip post={post} channelsById={channelsById} onMove={movePost} />
              </li>
            ))}
          </ul>
        )}

        {hidden.length > 0 && (
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                data-dense
                className="mt-1 w-full rounded-ctl px-1.5 py-0.5 text-left text-xs font-medium text-accent hover:bg-surface-2"
              >
                +{hidden.length} more
                <span className="sr-only"> posts on {label}</span>
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                sideOffset={6}
                collisionPadding={12}
                className="z-30 w-80 rounded-card border border-line bg-surface p-3 shadow-float"
              >
                <p className="text-sm font-semibold">{format(day, 'EEEE, MMM d')}</p>
                <ul className="mt-2 flex max-h-72 flex-col gap-1 overflow-y-auto">
                  {posts.map((post) => (
                    <li key={post.id}>
                      <PostChip post={post} channelsById={channelsById} onMove={movePost} dragDisabled />
                    </li>
                  ))}
                </ul>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
    </div>
  );
}

export function MonthView({ anchor, posts, channelsById, onOpenDay }: Props) {
  const weeks = useMemo(() => monthGrid(anchor), [anchor]);
  const byDay = useMemo(() => groupByDay(posts), [posts]);
  const header = weekDays(weeks[0]![0]!);

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div role="grid" aria-label={format(anchor, 'MMMM yyyy')} className="flex min-h-full flex-col">
        <div role="row" className="sticky top-0 z-20 grid grid-cols-7 border-b border-line bg-canvas">
          {header.map((day) => (
            <div
              key={dayKey(day)}
              role="columnheader"
              className="py-2 text-center text-[11px] font-medium tracking-wide text-muted uppercase"
            >
              {format(day, 'EEE')}
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={dayKey(week[0]!)} role="row" className="grid flex-1 grid-cols-7">
            {week.map((day) => (
              <DayCell
                key={dayKey(day)}
                day={day}
                inMonth={isSameMonth(day, anchor)}
                posts={byDay.get(dayKey(day)) ?? []}
                channelsById={channelsById}
                onOpenDay={onOpenDay}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
