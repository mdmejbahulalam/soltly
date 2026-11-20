import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { useDraggable } from '@dnd-kit/core';
import * as Popover from '@radix-ui/react-popover';
import { format } from 'date-fns';
import { CalendarClock, Pencil, RotateCcw } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/dates';
import { PLATFORMS } from '@/lib/platforms';
import { canReschedule } from '@/lib/reschedule';
import { STATUS } from '@/lib/status';
import { useUI } from '@/store/ui';
import type { Channel, Post } from '@/types/domain';

interface FaceProps {
  post: Post;
  channelsById: Map<string, Channel>;
}

function chipClass(post: Post) {
  return cn(
    'flex w-full min-w-0 items-center gap-1.5 rounded-ctl border border-line border-l-[3px] bg-surface px-1.5 py-1 text-left text-xs shadow-sm',
    STATUS[post.status].border,
  );
}

function channelsOf(post: Post, channelsById: Map<string, Channel>): Channel[] {
  return post.channelIds.map((id) => channelsById.get(id)).filter((c): c is Channel => c !== undefined);
}

function ChipContent({ post, channelsById }: FaceProps) {
  const status = STATUS[post.status];
  return (
    <>
      <span className="flex shrink-0 -space-x-1">
        {channelsOf(post, channelsById)
          .slice(0, 2)
          .map((c) => (
            <PlatformGlyph key={c.id} platform={c.platform} size="sm" />
          ))}
      </span>
      <span className="shrink-0 font-medium">{post.scheduledAt ? formatTime(post.scheduledAt) : ''}</span>
      <span className="min-w-0 flex-1 truncate text-muted">{post.caption}</span>
      <status.Icon className={cn('size-3.5 shrink-0', status.text)} aria-hidden="true" />
    </>
  );
}

/** What follows the pointer while a chip is being dragged. */
export function DragGhost({ post, channelsById }: FaceProps) {
  return (
    <div className={cn(chipClass(post), 'cursor-grabbing shadow-float')}>
      <ChipContent post={post} channelsById={channelsById} />
    </div>
  );
}

interface MoveFormProps {
  post: Post;
  onMove: (post: Post, to: Date) => boolean;
  onDone: () => void;
}

/** The keyboard-friendly alternative to dragging. */
function MoveForm({ post, onMove, onDone }: MoveFormProps) {
  const dateId = useId();
  const timeId = useId();
  const current = new Date(post.scheduledAt as string);
  const [date, setDate] = useState(format(current, 'yyyy-MM-dd'));
  const [time, setTime] = useState(format(current, 'HH:mm'));

  function submit() {
    if (!date || !time) return;
    const target = new Date(`${date}T${time}`);
    if (Number.isNaN(target.getTime())) return;
    if (onMove(post, target)) onDone();
  }

  return (
    <form
      className="mt-3 space-y-2 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={dateId} className="text-xs font-medium text-muted">
            Date
          </label>
          <input
            id={dateId}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 h-9 w-full rounded-ctl border border-line bg-canvas px-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor={timeId} className="text-xs font-medium text-muted">
            Time
          </label>
          <input
            id={timeId}
            type="time"
            step={300}
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="mt-1 h-9 w-full rounded-ctl border border-line bg-canvas px-2 text-sm"
          />
        </div>
      </div>
      <Button type="submit" variant="primary" size="sm" className="w-full justify-center">
        Move post
      </Button>
    </form>
  );
}

interface Props extends FaceProps {
  /** Returns true when the move was accepted. */
  onMove: (post: Post, to: Date) => boolean;
  /** For views with nothing to drop on (the list): the chip opens its popover but can't be dragged. */
  dragDisabled?: boolean;
}

export function PostChip({ post, channelsById, onMove, dragDisabled = false }: Props) {
  const channels = channelsOf(post, channelsById);
  const status = STATUS[post.status];
  const time = post.scheduledAt ? formatTime(post.scheduledAt) : '';
  const movable = canReschedule(post.status);
  const draggable = movable && !dragDisabled;
  const openComposer = useUI((s) => s.openComposer);
  const canCreate = can(useSession((s) => s.role), 'create');

  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState(false);

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: post.id,
    data: { post },
    disabled: !draggable,
  });

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setMoving(false);
      }}
    >
      <Popover.Trigger asChild>
        <button
          ref={setNodeRef}
          {...attributes}
          {...listeners}
          type="button"
          data-dense
          // dnd-kit adds role="button" and a drag description; keep the descriptive label.
          aria-label={`${status.label} post at ${time}: ${post.caption}`}
          // The chip always opens its popover, so it is never "disabled" for assistive tech,
          // even when it can't be dragged (published posts, the list view).
          {...(!draggable && {
            'aria-disabled': undefined,
            'aria-roledescription': undefined,
            'aria-describedby': undefined,
          })}
          className={cn(
            chipClass(post),
            'touch-manipulation transition-colors hover:bg-surface-2',
            draggable && 'cursor-grab',
            isDragging && 'opacity-40',
          )}
        >
          <ChipContent post={post} channelsById={channelsById} />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-30 w-72 rounded-card border border-line bg-surface p-4 shadow-float"
        >
          <div className="flex items-center justify-between gap-2">
            <StatusBadge status={post.status} />
            {post.scheduledAt && (
              <span className="text-xs text-muted">{format(new Date(post.scheduledAt), 'EEE MMM d, h:mm a')}</span>
            )}
          </div>
          <p className="mt-3 text-sm">{post.caption}</p>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {channels.map((c) => (
              <li
                key={c.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-line py-0.5 pr-2 pl-0.5 text-xs"
              >
                <PlatformGlyph platform={c.platform} size="sm" />
                {PLATFORMS[c.platform].label}
              </li>
            ))}
          </ul>
          {post.status === 'failed' && (
            <div className="mt-3 rounded-ctl border border-st-failed/40 bg-st-failed/10 p-3 text-xs">
              <p className="font-medium text-st-failed">Could not publish</p>
              <p className="mt-0.5 text-ink">{post.failureReason ?? 'Unknown error.'}</p>
              <Button variant="secondary" size="sm" className="mt-2">
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}

          {movable && canCreate ? (
            moving ? (
              <MoveForm
                post={post}
                onMove={onMove}
                onDone={() => {
                  setMoving(false);
                  setOpen(false);
                }}
              />
            ) : (
              <div className="mt-3 flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1 justify-center"
                  onClick={() => {
                    setOpen(false);
                    openComposer({ post });
                  }}
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  Edit
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1 justify-center"
                  onClick={() => setMoving(true)}
                >
                  <CalendarClock className="size-3.5" aria-hidden="true" />
                  Move to…
                </Button>
              </div>
            )
          ) : (
            <p className="mt-3 text-xs text-muted">{movable ? "Your role can't change this post." : "Published posts can't be rescheduled."}</p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
