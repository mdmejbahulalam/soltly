import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { format } from 'date-fns';
import { GripVertical, Pencil, Plus, Undo2 } from 'lucide-react';
import { Fragment, type HTMLAttributes, type Ref } from 'react';
import { useReorderQueue } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/cn';
import { dayKey } from '@/lib/dates';
import { reorderAssignments, type QueueRow } from '@/lib/queue';
import { dismissToast, toast } from '@/store/toasts';
import { useUI } from '@/store/ui';
import type { Channel, Post } from '@/types/domain';
import { usePostActions } from '../usePostActions';

interface Props {
  rows: QueueRow[];
  paused: boolean;
  channelsById: Map<string, Channel>;
  /** Drafts that could fill an empty slot on this channel. */
  drafts: Post[];
}

const clockLabel = (date: Date) => format(date, 'h:mm a');

export function QueueTimeline({ rows, paused, channelsById, drafts }: Props) {
  const { mutate: reorder } = useReorderQueue();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = rows.findIndex((r) => r.key === active.id);
    const to = rows.findIndex((r) => r.key === over.id);
    const assignments = reorderAssignments(rows, from, to);
    if (assignments.length === 0) return;

    const postsById = new Map(rows.flatMap((r) => (r.post ? [[r.post.id, r.post] as const] : [])));
    const undo = assignments.flatMap((a) => {
      const original = postsById.get(a.id);
      return original?.scheduledAt && original.queueSlotId
        ? [{ id: a.id, scheduledAt: original.scheduledAt, queueSlotId: original.queueSlotId }]
        : [];
    });

    const toastId = toast({
      title: 'Queue reordered',
      description: `${assignments.length} ${assignments.length === 1 ? 'post' : 'posts'} moved to new slots.`,
      action: { label: 'Undo', onClick: () => reorder(undo) },
    });
    reorder(assignments, {
      onError: () => {
        dismissToast(toastId);
        toast({ title: "Couldn't reorder the queue", description: 'Everything is back where it was.' });
      },
    });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={rows.map((r) => r.key)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2">
          {rows.map((row, index) => {
            const startsDay = index === 0 || dayKey(rows[index - 1]?.date as Date) !== dayKey(row.date);
            return (
              <Fragment key={row.key}>
                {startsDay && (
                  <li
                    aria-hidden="true"
                    className="pt-3 pl-[4.75rem] text-xs font-semibold tracking-wide text-muted uppercase first:pt-0"
                  >
                    {format(row.date, 'EEEE, MMM d')}
                  </li>
                )}
                <QueueRowItem row={row} index={index} paused={paused} channelsById={channelsById} drafts={drafts} />
              </Fragment>
            );
          })}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

interface RowProps {
  row: QueueRow;
  index: number;
  paused: boolean;
  channelsById: Map<string, Channel>;
  drafts: Post[];
}

function QueueRowItem({ row, index, paused, channelsById, drafts }: RowProps) {
  // Only filled rows can be picked up, but every row can be dropped on.
  const sortable = useSortable({ id: row.key, disabled: row.post ? false : { draggable: true } });
  const { setNodeRef, transform, transition, isDragging } = sortable;

  return (
    <li className={cn('grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3', paused && 'opacity-60')}>
      <time dateTime={row.date.toISOString()} className="text-right text-sm font-medium tabular-nums">
        {clockLabel(row.date)}
      </time>
      <div
        ref={setNodeRef}
        // Only the card slides; the time label stays with its slot.
        style={{
          transform: transform ? CSS.Translate.toString({ x: 0, y: transform.y, scaleX: 1, scaleY: 1 }) : undefined,
          transition,
        }}
        className={cn('relative h-16', isDragging && 'z-10')}
      >
        {row.post ? (
          <QueuePostCard
            post={row.post}
            position={index + 1}
            channelsById={channelsById}
            dragging={isDragging}
            handleRef={sortable.setActivatorNodeRef}
            handleProps={{ ...sortable.attributes, ...sortable.listeners }}
          />
        ) : (
          <EmptySlot row={row} drafts={drafts} />
        )}
      </div>
    </li>
  );
}

interface CardProps {
  post: Post;
  position: number;
  channelsById: Map<string, Channel>;
  dragging: boolean;
  handleRef: Ref<HTMLButtonElement>;
  handleProps: HTMLAttributes<HTMLButtonElement>;
}

function QueuePostCard({ post, position, channelsById, dragging, handleRef, handleProps }: CardProps) {
  const openComposer = useUI((s) => s.openComposer);
  const { unschedule } = usePostActions();
  const channels = post.channelIds.map((id) => channelsById.get(id)).filter((c): c is Channel => c !== undefined);

  return (
    <div
      className={cn(
        'flex h-full items-center gap-2 rounded-card border border-line bg-surface pr-2 pl-1',
        dragging && 'shadow-float',
      )}
    >
      <button
        ref={handleRef}
        type="button"
        {...handleProps}
        aria-label={`Reorder post ${position}. Press space to pick it up, then use the arrow keys.`}
        className="flex h-10 w-7 shrink-0 pointer-coarse:w-11 cursor-grab touch-none items-center justify-center rounded-ctl text-muted hover:bg-surface-2 active:cursor-grabbing"
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
      <span className="flex shrink-0 -space-x-1">
        {channels.slice(0, 2).map((c) => (
          <PlatformGlyph key={c.id} platform={c.platform} size="sm" />
        ))}
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm leading-snug">{post.caption}</p>
      </div>
      <StatusBadge status={post.status} className="hidden shrink-0 sm:inline-flex" />
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label="Edit post"
        title="Edit"
        onClick={() => openComposer({ post })}
      >
        <Pencil className="size-4" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label="Move back to drafts"
        title="Move back to drafts"
        onClick={() => unschedule(post)}
      >
        <Undo2 className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

function EmptySlot({ row, drafts }: { row: QueueRow; drafts: Post[] }) {
  const openComposer = useUI((s) => s.openComposer);
  const { schedule } = usePostActions();

  return (
    <div className="flex h-full items-center justify-between gap-2 rounded-card border border-dashed border-line px-3">
      <span className="text-sm text-muted">Open slot</span>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="secondary" size="sm">
            <Plus className="size-3.5" aria-hidden="true" />
            Fill slot
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-30 w-72 rounded-card border border-line bg-surface p-1 shadow-float"
          >
            {drafts.length > 0 && (
              <DropdownMenu.Label className="px-2.5 py-1.5 text-xs font-medium text-muted">
                Use a draft
              </DropdownMenu.Label>
            )}
            {drafts.slice(0, 5).map((draft) => (
              <DropdownMenu.Item
                key={draft.id}
                onSelect={() => schedule(draft, row.date, row.slot)}
                className="cursor-pointer truncate rounded-ctl px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
              >
                {draft.caption}
              </DropdownMenu.Item>
            ))}
            {drafts.length > 0 && <DropdownMenu.Separator className="my-1 h-px bg-line" />}
            <DropdownMenu.Item
              onSelect={() =>
                openComposer({
                  date: row.date.toISOString(),
                  channelId: row.slot.channelId,
                  queueSlotId: row.slot.id,
                })
              }
              className="flex cursor-pointer items-center gap-2 rounded-ctl px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
            >
              <Plus className="size-4 text-muted" aria-hidden="true" />
              Create a new post
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
