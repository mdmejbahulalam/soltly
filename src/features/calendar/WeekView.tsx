import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { useDroppable } from '@dnd-kit/core';
import { format, isToday } from 'date-fns';
import { useEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/cn';
import { groupByDay } from '@/lib/calendar';
import { dayKey, hourLabel, slotDate } from '@/lib/dates';
import { useUI } from '@/store/ui';
import type { Channel, Post } from '@/types/domain';
import { useCalendarDrag, type DropData } from './CalendarDnd';
import { PostChip } from './PostChip';

interface Props {
  /** Seven days for the week view, one for the day view. */
  days: Date[];
  posts: Post[];
  channelsById: Map<string, Channel>;
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const FIRST_VISIBLE_HOUR = 7;
const ROW_HEIGHT = 64;

interface SlotCellProps {
  day: Date;
  hour: number;
  posts: Post[];
  channelsById: Map<string, Channel>;
}

function SlotCell({ day, hour, posts, channelsById }: SlotCellProps) {
  const openComposer = useUI((s) => s.openComposer);
  const canCreate = can(useSession((s) => s.role), 'create');
  const { dragging, movePost } = useCalendarDrag();
  const slot = slotDate(day, hour);
  // A slot whose whole hour is behind us can't take a rescheduled post.
  const past = slotDate(day, hour + 1).getTime() <= Date.now();
  const data: DropData = { slot };
  const { setNodeRef, isOver } = useDroppable({
    id: `slot:${slot.toISOString()}`,
    data,
    disabled: past,
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'group relative border-t border-l border-line transition-colors',
        isToday(day) && 'bg-accent-soft/40',
        dragging && past && 'opacity-50',
        isOver && 'bg-accent-soft ring-2 ring-accent ring-inset',
      )}
    >
      {canCreate && <button
        type="button"
        onClick={() => openComposer({ date: slot.toISOString() })}
        aria-label={`Create post on ${format(slot, 'EEEE MMM d')} at ${hourLabel(hour)}`}
        className="absolute inset-0 flex items-start justify-end p-1 text-lg leading-none text-muted opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
      >
        +
      </button>}
      {posts.length > 0 && (
        <ul className="pointer-events-none relative flex flex-col gap-1 p-1">
          {posts.map((post) => (
            <li key={post.id} className="pointer-events-auto">
              <PostChip post={post} channelsById={channelsById} onMove={movePost} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Hour-by-hour grid: seven columns for a week, one wide column for a day. */
export function WeekView({ days, posts, channelsById }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const single = days.length === 1;
  const columns = `56px repeat(${days.length}, minmax(0, 1fr))`;

  // Group posts by day + hour, sorted by time within each cell.
  const byCell = useMemo(() => {
    const map = new Map<string, Post[]>();
    for (const [key, list] of groupByDay(posts)) {
      for (const post of list) {
        const cell = `${key}-${new Date(post.scheduledAt as string).getHours()}`;
        map.set(cell, [...(map.get(cell) ?? []), post]);
      }
    }
    return map;
  }, [posts]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: FIRST_VISIBLE_HOUR * ROW_HEIGHT });
  }, []);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
      <div className={cn(!single && 'min-w-[760px]')}>
        {/* Day header */}
        <div className="sticky top-0 z-20 grid border-b border-line bg-canvas" style={{ gridTemplateColumns: columns }}>
          <div />
          {days.map((day) => {
            const today = isToday(day);
            return (
              <div key={dayKey(day)} className="flex flex-col items-center gap-0.5 py-2">
                <span className="text-[11px] font-medium tracking-wide text-muted uppercase">{format(day, 'EEE')}</span>
                <span
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full text-sm font-semibold',
                    today && 'bg-accent text-accent-ink',
                  )}
                  aria-current={today ? 'date' : undefined}
                >
                  {format(day, 'd')}
                </span>
              </div>
            );
          })}
        </div>

        {/* Hour rows */}
        {HOURS.map((hour) => (
          <div key={hour} className="grid" style={{ gridTemplateColumns: columns, minHeight: ROW_HEIGHT }}>
            <div className="pt-1 pr-2 text-right text-[11px] text-muted">{hour > 0 && hourLabel(hour)}</div>
            {days.map((day) => (
              <SlotCell
                key={dayKey(day)}
                day={day}
                hour={hour}
                posts={byCell.get(`${dayKey(day)}-${hour}`) ?? []}
                channelsById={channelsById}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
