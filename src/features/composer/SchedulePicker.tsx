import * as Popover from '@radix-ui/react-popover';
import { addDays, addHours, format, nextMonday } from 'date-fns';
import { CalendarClock } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/Button';

interface Props {
  value: Date;
  onChange: (value: Date) => void;
}

function atNine(date: Date): Date {
  const d = new Date(date);
  d.setHours(9, 0, 0, 0);
  return d;
}

export function SchedulePicker({ value, onChange }: Props) {
  const dateId = useId();
  const timeId = useId();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  function setDate(next: string) {
    if (!next) return;
    const [y, m, d] = next.split('-').map(Number);
    const updated = new Date(value);
    updated.setFullYear(y ?? value.getFullYear(), (m ?? 1) - 1, d ?? 1);
    onChange(updated);
  }

  function setTime(next: string) {
    if (!next) return;
    const [h, min] = next.split(':').map(Number);
    const updated = new Date(value);
    updated.setHours(h ?? 0, min ?? 0, 0, 0);
    onChange(updated);
  }

  const now = new Date();
  const presets: { label: string; date: Date }[] = [
    { label: 'In 1 hour', date: addHours(now, 1) },
    { label: 'Tomorrow 9:00', date: atNine(addDays(now, 1)) },
    { label: 'Next Monday 9:00', date: atNine(nextMonday(now)) },
  ];

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="secondary" className="max-w-full">
          <CalendarClock className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="truncate">{format(value, 'EEE, MMM d · h:mm a')}</span>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          side="top"
          sideOffset={8}
          collisionPadding={12}
          className="z-[70] w-72 rounded-card border border-line bg-surface p-4 shadow-float"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={dateId} className="text-xs font-medium text-muted">
                Date
              </label>
              <input
                id={dateId}
                type="date"
                value={format(value, 'yyyy-MM-dd')}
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
                value={format(value, 'HH:mm')}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1 h-9 w-full rounded-ctl border border-line bg-canvas px-2 text-sm"
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-muted">Times are in {timezone}.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {presets.map((preset) => (
              <Button key={preset.label} variant="secondary" size="sm" onClick={() => onChange(preset.date)}>
                {preset.label}
              </Button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
