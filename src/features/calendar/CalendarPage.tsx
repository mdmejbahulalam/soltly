import { format, isValid, parseISO } from 'date-fns';
import { CalendarPlus, CalendarX2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useChannels, usePosts, useSetSampleContent } from '@/api/client';
import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { VIEWS, defaultView, parseView, shiftAnchor, unitLabel, viewTitle, type CalendarView } from '@/lib/calendar';
import { weekDays } from '@/lib/dates';
import { useHotkeys } from '@/lib/useHotkeys';
import { useUI } from '@/store/ui';
import { CalendarDnd } from './CalendarDnd';
import { ListView } from './ListView';
import { MonthView } from './MonthView';
import { WeekView } from './WeekView';

export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const anchor = useMemo(() => {
    const raw = params.get('date');
    const parsed = raw ? parseISO(raw) : new Date();
    return isValid(parsed) ? parsed : new Date();
  }, [params]);

  const view: CalendarView = useMemo(
    () => parseView(params.get('view')) ?? defaultView(window.innerWidth),
    [params],
  );

  const { data: posts = [], isLoading, isError, refetch } = usePosts();
  const { data: channels = [] } = useChannels();
  const role = useSession((s) => s.role);
  const openComposer = useUI((s) => s.openComposer);
  const loadSample = useSetSampleContent();
  const channelFilter = useUI((s) => s.channelFilter);
  const toggleChannel = useUI((s) => s.toggleChannel);
  const clearChannelFilter = useUI((s) => s.clearChannelFilter);

  const channelsById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const days = useMemo(() => (view === 'day' ? [anchor] : weekDays(anchor)), [anchor, view]);

  const visiblePosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          p.scheduledAt &&
          (channelFilter.length === 0 || p.channelIds.some((id) => channelFilter.includes(id))),
      ),
    [posts, channelFilter],
  );

  function goTo(date: Date) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('date', format(date, 'yyyy-MM-dd'));
        return next;
      },
      { replace: true },
    );
  }

  /** Switch view, and optionally land on a particular date (tapping a day in the month). */
  function showView(next: CalendarView, date?: Date) {
    setParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('view', next);
        if (date) params.set('date', format(date, 'yyyy-MM-dd'));
        return params;
      },
      { replace: true },
    );
  }

  const unit = unitLabel(view);
  const step = (direction: -1 | 1) => goTo(shiftAnchor(view, anchor, direction));

  const hotkeys = useMemo(
    () => ({
      t: () => goTo(new Date()),
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      m: () => showView('month'),
      w: () => showView('week'),
      d: () => showView('day'),
      l: () => showView('list'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [anchor, view],
  );
  useHotkeys(hotkeys);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <h1 className="mr-2 text-lg font-semibold tracking-tight">{viewTitle(view, anchor)}</h1>

        <div className="flex items-center gap-1">
          <Button variant="secondary" size="sm" onClick={() => goTo(new Date())}>
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={`Previous ${unit}`}
            onClick={() => step(-1)}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={`Next ${unit}`}
            onClick={() => step(1)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div
          role="group"
          aria-label="Calendar view"
          className="ml-auto flex rounded-ctl border border-line bg-surface p-0.5 text-sm"
        >
          {VIEWS.map((option) => {
            const active = option.id === view;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                aria-keyshortcuts={option.key.toUpperCase()}
                title={`${option.label} view (${option.key.toUpperCase()})`}
                onClick={() => showView(option.id)}
                className={cn(
                  'h-7 rounded-md px-3 font-medium text-muted hover:text-ink',
                  active && 'bg-accent-soft text-accent hover:text-accent',
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="flex w-full flex-wrap items-center gap-1.5" role="group" aria-label="Filter by channel">
          {channels.map((channel) => {
            const pressed = channelFilter.includes(channel.id);
            return (
              <button
                key={channel.id}
                type="button"
                aria-pressed={pressed}
                onClick={() => toggleChannel(channel.id)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface py-0 pr-3 pl-1.5 text-xs font-medium transition-colors hover:bg-surface-2',
                  pressed && 'border-accent bg-accent-soft text-accent',
                )}
              >
                <PlatformGlyph platform={channel.platform} size="sm" />
                {channel.handle}
              </button>
            );
          })}
          {channelFilter.length > 0 && (
            <Button variant="ghost" size="sm" onClick={clearChannelFilter}>
              Clear
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid flex-1 grid-cols-7 gap-px p-4" aria-busy="true" aria-label="Loading calendar">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-full min-h-48" />
          ))}
        </div>
      ) : isError ? (
        <EmptyState
          Icon={CalendarX2}
          title="Couldn't load your calendar"
          description="Something went wrong while fetching posts."
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          Icon={CalendarPlus}
          title={channels.length === 0 ? 'Connect a channel to get started' : 'Your calendar is empty'}
          description={
            channels.length === 0
              ? 'Connect a social account, then schedule your first post.'
              : 'Schedule your first post and it will show up here. Or load sample content to look around.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {channels.length === 0 ? (
                can(role, 'manage') && (
                  <Link to="/onboarding" className="inline-flex h-10 items-center rounded-ctl bg-accent px-4 text-sm font-medium text-accent-ink">
                    Connect a channel
                  </Link>
                )
              ) : (
                can(role, 'create') && (
                  <Button variant="primary" onClick={() => openComposer()}>
                    Create your first post
                  </Button>
                )
              )}
              {can(role, 'manage') && (
                <Button onClick={() => loadSample.mutate(true)} disabled={loadSample.isPending}>
                  {loadSample.isPending ? 'Loading…' : 'Load sample content'}
                </Button>
              )}
            </div>
          }
        />
      ) : view === 'list' ? (
        <ListView anchor={anchor} posts={visiblePosts} channelsById={channelsById} />
      ) : (
        <CalendarDnd channelsById={channelsById}>
          {view === 'month' ? (
            <MonthView
              anchor={anchor}
              posts={visiblePosts}
              channelsById={channelsById}
              onOpenDay={(day) => showView('day', day)}
            />
          ) : (
            <WeekView days={days} posts={visiblePosts} channelsById={channelsById} />
          )}
        </CalendarDnd>
      )}
    </div>
  );
}
