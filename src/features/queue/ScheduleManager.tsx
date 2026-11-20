import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useCreateQueueSlot, useDeleteQueueSlot } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { toast } from '@/store/toasts';
import type { Channel, QueueSlot } from '@/types/domain';

/** Monday first, to match the calendar. Values are JS weekdays (0 = Sunday). */
const WEEKDAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 0, label: 'Sunday' },
] as const;

const weekdayLabel = (weekday: number) => WEEKDAYS.find((d) => d.value === weekday)?.label ?? '';
const weekdayOrder = (weekday: number) => WEEKDAYS.findIndex((d) => d.value === weekday);

function timeLabel(time: string) {
  const [h, m] = time.split(':').map(Number);
  return new Date(2000, 0, 1, h ?? 0, m ?? 0).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

interface Props {
  channel: Channel;
  slots: QueueSlot[];
}

/** The recurring posting times for one channel. */
export function ScheduleManager({ channel, slots }: Props) {
  const weekdayId = useId();
  const timeId = useId();
  const [weekday, setWeekday] = useState<number>(1);
  const [time, setTime] = useState('09:00');
  const { mutate: createSlot, isPending: creating } = useCreateQueueSlot();
  const { mutate: deleteSlot } = useDeleteQueueSlot();

  const sorted = [...slots].sort(
    (a, b) => weekdayOrder(a.weekday) - weekdayOrder(b.weekday) || a.time.localeCompare(b.time),
  );

  function add() {
    if (!time) return;
    if (slots.some((s) => s.weekday === weekday && s.time === time)) {
      toast({ title: 'Slot already exists', description: `${weekdayLabel(weekday)} at ${timeLabel(time)} is already in the schedule.` });
      return;
    }
    createSlot(
      { channelId: channel.id, weekday, time },
      {
        onSuccess: () => toast({ title: 'Slot added', description: `${weekdayLabel(weekday)} at ${timeLabel(time)}` }),
        onError: () => toast({ title: "Couldn't add the slot", description: 'Please try again.' }),
      },
    );
  }

  return (
    <section aria-label="Posting schedule" className="rounded-card border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">Posting schedule</h2>
      <p className="mt-0.5 text-xs text-muted">Posts you add to the queue take the next open slot for {channel.handle}.</p>

      {sorted.length === 0 ? (
        <p className="mt-4 rounded-ctl bg-surface-2 p-3 text-sm text-muted">No slots yet. Add your first posting time below.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {sorted.map((slot) => (
            <li key={slot.id} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="flex-1">
                {weekdayLabel(slot.weekday)} <span className="text-muted">· {timeLabel(slot.time)}</span>
              </span>
              {slot.paused && <span className="text-xs text-st-approval">Paused</span>}
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Remove ${weekdayLabel(slot.weekday)} ${timeLabel(slot.time)} slot`}
                onClick={() =>
                  deleteSlot(slot.id, {
                    onSuccess: () =>
                      toast({
                        title: 'Slot removed',
                        description: 'Posts that were in it stay scheduled at their time.',
                      }),
                    onError: () => toast({ title: "Couldn't remove the slot", description: 'Please try again.' }),
                  })
                }
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-4 grid grid-cols-[1fr_auto] gap-2 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div>
          <label htmlFor={weekdayId} className="text-xs font-medium text-muted">
            Day
          </label>
          <select
            id={weekdayId}
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
            className="mt-1 h-9 w-full rounded-ctl border border-line bg-canvas px-2 text-sm"
          >
            {WEEKDAYS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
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
            className="mt-1 h-9 rounded-ctl border border-line bg-canvas px-2 text-sm"
          />
        </div>
        <Button type="submit" variant="primary" size="sm" className="col-span-2 justify-center" disabled={creating}>
          {creating ? 'Adding…' : 'Add slot'}
        </Button>
      </form>
    </section>
  );
}
