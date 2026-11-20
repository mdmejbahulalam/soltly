import { useNotificationPrefs, useSaveNotificationPrefs } from '@/api/client';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/store/toasts';
import type { NotificationEvent, NotificationPrefs } from '@/types/domain';

const EVENTS: { id: NotificationEvent; label: string; hint: string }[] = [
  { id: 'post_published', label: 'Post published', hint: 'When one of your posts goes live.' },
  { id: 'post_failed', label: 'Post failed', hint: 'When publishing fails and needs attention.' },
  { id: 'approval_requested', label: 'Approval requested', hint: 'When someone asks you to review a post.' },
  { id: 'changes_requested', label: 'Changes requested', hint: 'When a reviewer sends your post back.' },
  { id: 'mention', label: 'Mentions', hint: 'When someone mentions your brand.' },
];

const DIGESTS = [
  { id: 'off', label: 'Off' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
] as const;

export function NotificationsTab() {
  const { data: prefs, isLoading, isError, refetch } = useNotificationPrefs();
  const save = useSaveNotificationPrefs();

  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !prefs) return <LoadError what="notification settings" onRetry={refetch} />;

  const commit = (next: NotificationPrefs) =>
    save.mutate(next, { onError: (e) => toast({ title: "Couldn't save that change", description: e.message }) });

  return (
    <div className="space-y-6">
      <section aria-labelledby="events-h">
        <h2 id="events-h" className="text-base font-semibold">What to be told about</h2>
        <p className="text-sm text-muted">Changes save as you make them.</p>
        <div className="mt-3 overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th scope="col" className="p-3 font-medium">Event</th>
                <th scope="col" className="p-3 text-center font-medium">In the app</th>
                <th scope="col" className="p-3 text-center font-medium">Email</th>
              </tr>
            </thead>
            <tbody>
              {EVENTS.map((ev) => {
                const rule = prefs.rules[ev.id];
                return (
                  <tr key={ev.id} className="border-t border-line">
                    <th scope="row" className="p-3 text-left font-normal">
                      <span className="block font-medium">{ev.label}</span>
                      <span className="block text-xs text-muted">{ev.hint}</span>
                    </th>
                    {(['inApp', 'email'] as const).map((channel) => (
                      <td key={channel} className="p-3 text-center">
                        <Switch
                          label={`${ev.label}: ${channel === 'inApp' ? 'in the app' : 'email'}`}
                          checked={rule[channel]}
                          onCheckedChange={(on) =>
                            commit({ ...prefs, rules: { ...prefs.rules, [ev.id]: { ...rule, [channel]: on } } })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="digest-h" className="rounded-card border border-line bg-surface p-4">
        <h2 id="digest-h" className="text-base font-semibold">Email digest</h2>
        <p className="text-sm text-muted">One summary of what happened, instead of one email per event.</p>
        <div role="radiogroup" aria-labelledby="digest-h" className="mt-3 inline-flex rounded-ctl border border-line p-0.5 text-sm">
          {DIGESTS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={prefs.digest === d.id}
              onClick={() => commit({ ...prefs, digest: d.id })}
              className={
                prefs.digest === d.id
                  ? 'h-8 rounded-[6px] bg-accent-soft px-4 font-medium text-accent'
                  : 'h-8 rounded-[6px] px-4 font-medium text-muted hover:text-ink'
              }
            >
              {d.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
