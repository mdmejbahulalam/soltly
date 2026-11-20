import { ListOrdered, PauseCircle } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useChannels, usePauseChannelQueue, usePosts, useQueueSlots } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { Skeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { cn } from '@/lib/cn';
import { buildQueueRows } from '@/lib/queue';
import { toast } from '@/store/toasts';
import { QueueTimeline } from './QueueTimeline';
import { ScheduleManager } from './ScheduleManager';

export default function QueuePage() {
  const [params, setParams] = useSearchParams();
  const { data: channels = [], isLoading: loadingChannels } = useChannels();
  const { data: slots = [], isLoading: loadingSlots } = useQueueSlots();
  const { data: posts = [], isLoading: loadingPosts, isError, refetch } = usePosts();
  const { mutate: setPaused } = usePauseChannelQueue();

  // Default to the first channel that already has a schedule.
  const requested = params.get('channel');
  const selected =
    channels.find((c) => c.id === requested) ??
    channels.find((c) => slots.some((s) => s.channelId === c.id)) ??
    channels[0];

  const channelSlots = useMemo(() => slots.filter((s) => s.channelId === selected?.id), [slots, selected]);
  const paused = channelSlots.length > 0 && channelSlots.every((s) => s.paused);
  const channelsById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const rows = useMemo(
    () => (selected ? buildQueueRows(slots, posts, selected.id) : []),
    [slots, posts, selected],
  );
  const drafts = useMemo(
    () =>
      posts
        .filter((p) => p.status === 'draft' && selected && p.channelIds.includes(selected.id))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [posts, selected],
  );

  const loading = loadingChannels || loadingSlots || loadingPosts;
  const filled = rows.filter((r) => r.post).length;

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="mr-auto">
            <h1 className="text-xl font-semibold tracking-tight">Queue</h1>
            <p className="text-sm text-muted">Recurring slots per channel. Posts fill the next open slot.</p>
          </div>
          {selected && (
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch
                checked={paused}
                disabled={channelSlots.length === 0}
                onCheckedChange={(next) =>
                  setPaused(
                    { channelId: selected.id, paused: next },
                    { onError: () => toast({ title: "Couldn't update the queue", description: 'Please try again.' }) },
                  )
                }
                label={`Pause queue for ${selected.handle}`}
              />
              Pause queue
            </label>
          )}
        </div>

        <div role="group" aria-label="Channel" className="mt-4 flex flex-wrap gap-1.5">
          {channels.map((channel) => {
            const active = channel.id === selected?.id;
            const count = slots.filter((s) => s.channelId === channel.id).length;
            return (
              <button
                key={channel.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      next.set('channel', channel.id);
                      return next;
                    },
                    { replace: true },
                  )
                }
                className={cn(
                  'inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface py-0 pr-3 pl-1.5 text-sm font-medium transition-colors hover:bg-surface-2',
                  active && 'border-accent bg-accent-soft text-accent hover:bg-accent-soft',
                )}
              >
                <PlatformGlyph platform={channel.platform} size="sm" />
                {channel.handle}
                <span className="text-xs text-muted">{count === 0 ? 'no slots' : `${count}/wk`}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="mt-6 space-y-2" aria-busy="true" aria-label="Loading queue">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            Icon={ListOrdered}
            title="Couldn't load the queue"
            description="Something went wrong while fetching posts."
            action={<Button onClick={() => refetch()}>Retry</Button>}
          />
        ) : selected ? (
          <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <section aria-label="Upcoming queue">
              {paused && (
                <div className="mb-4 flex items-center gap-3 rounded-card border border-st-approval/40 bg-st-approval/10 p-3 text-sm">
                  <PauseCircle className="size-5 shrink-0 text-st-approval" aria-hidden="true" />
                  <p className="flex-1">
                    Queue paused for {selected.handle}. Posts stay in their slots but won't publish until you resume.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPaused({ channelId: selected.id, paused: false })}
                  >
                    Resume
                  </Button>
                </div>
              )}

              {rows.length === 0 ? (
                <EmptyState
                  Icon={ListOrdered}
                  title="No upcoming slots"
                  description="Add the days and times you like to post, and queued posts will fill them in order."
                />
              ) : (
                <>
                  <p className="mb-3 text-xs text-muted">
                    {filled} of {rows.length} slots filled in the next three weeks. Drag the handle to reorder.
                  </p>
                  <QueueTimeline rows={rows} paused={paused} channelsById={channelsById} drafts={drafts} />
                </>
              )}
            </section>

            <ScheduleManager channel={selected} slots={channelSlots} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
