import { addDays, format, startOfWeek } from 'date-fns';

/** Monday-first weeks. */
export const WEEK_STARTS_ON = 1 as const;

export function weekStart(anchor: Date): Date {
  return startOfWeek(anchor, { weekStartsOn: WEEK_STARTS_ON });
}

export function weekDays(anchor: Date): Date[] {
  const start = weekStart(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function formatWeekRange(anchor: Date): string {
  const days = weekDays(anchor);
  const first = days[0] as Date;
  const last = days[6] as Date;
  if (first.getFullYear() !== last.getFullYear()) {
    return `${format(first, 'MMM d, yyyy')} – ${format(last, 'MMM d, yyyy')}`;
  }
  if (first.getMonth() !== last.getMonth()) {
    return `${format(first, 'MMM d')} – ${format(last, 'MMM d, yyyy')}`;
  }
  return `${format(first, 'MMM d')} – ${format(last, 'd, yyyy')}`;
}

export function formatTime(iso: string): string {
  return format(new Date(iso), 'h:mm a');
}

export function hourLabel(hour: number): string {
  return format(new Date(2000, 0, 1, hour), 'h a');
}

/** The Date at `hour:00` on the given calendar day (local time). */
export function slotDate(day: Date, hour: number): Date {
  const d = new Date(day);
  d.setHours(hour, 0, 0, 0);
  return d;
}

export function dayKey(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}
