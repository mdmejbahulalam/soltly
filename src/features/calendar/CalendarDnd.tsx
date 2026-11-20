import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { format } from 'date-fns';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { formatTime } from '@/lib/dates';
import type { Channel, Post } from '@/types/domain';
import { DragGhost } from './PostChip';
import { useMovePost } from './useMovePost';

/**
 * What a droppable passes in `data`:
 * - `slot`: an exact hour (week and day views). The post takes that day and hour.
 * - `day`:  a whole day (month view). The post keeps its time of day.
 */
export interface DropData {
  slot?: Date;
  day?: Date;
}

interface DragState {
  /** True while any post is being dragged, so cells can dim what can't take it. */
  dragging: boolean;
  movePost: (post: Post, to: Date) => boolean;
}

const DragContext = createContext<DragState>({ dragging: false, movePost: () => false });
export const useCalendarDrag = () => useContext(DragContext);

/** Where a post lands when dropped on `drop`, or null when the drop isn't a calendar target. */
export function dropTarget(post: Post, drop: DropData | undefined): Date | null {
  if (!post.scheduledAt || !drop) return null;
  const original = new Date(post.scheduledAt);
  if (drop.slot) {
    // Dropping on an hour changes the day and hour; the minutes stay as they were.
    const target = new Date(drop.slot);
    target.setMinutes(original.getMinutes(), 0, 0);
    return target;
  }
  if (drop.day) {
    const target = new Date(drop.day);
    target.setHours(original.getHours(), original.getMinutes(), 0, 0);
    return target;
  }
  return null;
}

function describe(drop: DropData | undefined): string | undefined {
  if (drop?.slot) return format(drop.slot, 'EEEE h a');
  if (drop?.day) return format(drop.day, 'EEEE MMMM d');
  return undefined;
}

interface Props {
  channelsById: Map<string, Channel>;
  children: ReactNode;
}

/** Shared drag-to-reschedule behaviour for the week, day and month views. */
export function CalendarDnd({ channelsById, children }: Props) {
  const movePost = useMovePost();
  const [activePost, setActivePost] = useState<Post | null>(null);

  // Mouse needs a small drag before it counts, so clicks still open the popover.
  // Touch needs a short press, so swiping still scrolls the calendar.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );

  function onDragStart(event: DragStartEvent) {
    setActivePost((event.active.data.current?.post as Post | undefined) ?? null);
  }

  function onDragEnd(event: DragEndEvent) {
    setActivePost(null);
    const post = event.active.data.current?.post as Post | undefined;
    if (!post) return;
    const target = dropTarget(post, event.over?.data.current as DropData | undefined);
    if (target) movePost(post, target);
  }

  return (
    <DragContext.Provider value={{ dragging: activePost !== null, movePost }}>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActivePost(null)}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              'Drag with a mouse or a long press to move this post to another time. With a keyboard, open the post and choose Move to.',
          },
          announcements: {
            onDragStart: ({ active }) => {
              const post = active.data.current?.post as Post | undefined;
              return post?.scheduledAt ? `Picked up the post at ${formatTime(post.scheduledAt)}.` : 'Picked up a post.';
            },
            onDragOver: ({ over }) => {
              const where = describe(over?.data.current as DropData | undefined);
              return where ? `Over ${where}.` : undefined;
            },
            onDragEnd: ({ over }) => {
              const where = describe(over?.data.current as DropData | undefined);
              return where ? `Dropped on ${where}.` : 'Dropped outside the calendar. The post did not move.';
            },
            onDragCancel: () => 'Move cancelled. The post did not move.',
          },
        }}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {activePost ? <DragGhost post={activePost} channelsById={channelsById} /> : null}
        </DragOverlay>
      </DndContext>
    </DragContext.Provider>
  );
}
