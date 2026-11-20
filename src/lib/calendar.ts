import { addDays, addMonths, addWeeks, endOfMonth, format, isSameMonth, startOfMonth } from 'date-fns';
import { dayKey, formatWeekRange, weekDays, weekStart } from './dates';
import type { Post } from '@/types/domain';

export type CalendarView = 'month' | 'week' | 'day' | 'list';

export const VIEWS: { id: CalendarView; label: string; key: string }[] = [
  { id: 'month', label: 'Month', key: 'm' },
  { id: 'week', label: 'Week', key: 'w' },
  { id: 'day', label: 'Day', key: 'd' },
  { id: 'list', label: 'List', key: 'l' },
];

export function parseView(raw: string | null): CalendarView | null {
  return VIEWS.some((v) => v.id === raw) ? (raw as CalendarView) : null;
}

/** Phones start on the day view (one column fits); everything else on the week. */
export function defaultView(viewportWidth: number): CalendarView {
  return viewportWidth < 768 ? 'day' : 'week';
}

/**
 * The weeks that cover the month of `anchor`, Monday first, padded with the
 * neighbouring months' days so every row has seven cells.
 */
export function monthGrid(anchor: Date): Date[][] {
  const first = weekStart(startOfMonth(anchor));
  const last = endOfMonth(anchor);
  const weeks: Date[][] = [];
  for (let start = first; start <= last; start = addDays(start, 7)) {
    weeks.push(weekDays(start));
  }
  return weeks;
}

/** One step back (-1) or forward (1) in the unit the view shows. */
export function shiftAnchor(view: CalendarView, anchor: Date, direction: -1 | 1): Date {
  switch (view) {
    case 'month':
    case 'list':
      return addMonths(anchor, direction);
    case 'week':
      return addWeeks(anchor, direction);
    case 'day':
      return addDays(anchor, direction);
  }
}

export function unitLabel(view: CalendarView): string {
  return view === 'month' || view === 'list' ? 'month' : view;
}

export function viewTitle(view: CalendarView, anchor: Date): string {
  switch (view) {
    case 'month':
    case 'list':
      return format(anchor, 'MMMM yyyy');
    case 'week':
      return formatWeekRange(anchor);
    case 'day':
      return format(anchor, 'EEEE, MMM d, yyyy');
  }
}

/** Posts that have a time, grouped by local day (`yyyy-MM-dd`), earliest first within a day. */
export function groupByDay(posts: Post[]): Map<string, Post[]> {
  const map = new Map<string, Post[]>();
  for (const post of posts) {
    if (!post.scheduledAt) continue;
    const key = dayKey(new Date(post.scheduledAt));
    map.set(key, [...(map.get(key) ?? []), post]);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
  }
  return map;
}

/** The days of `anchor`'s month that have posts, in order, each with its posts. */
export function monthAgenda(posts: Post[], anchor: Date): { day: Date; posts: Post[] }[] {
  const byDay = groupByDay(posts);
  return [...byDay.entries()]
    .map(([key, list]) => ({ day: new Date(`${key}T00:00:00`), posts: list }))
    .filter(({ day }) => isSameMonth(day, anchor))
    .sort((a, b) => a.day.getTime() - b.day.getTime());
}
