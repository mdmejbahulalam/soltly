import { addDays } from 'date-fns';
import { BarChart3, Download, TriangleAlert } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAnalyticsPosts, useAnalyticsSummary, useChannels, useHeatmap } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  buildTiles,
  dailyCsv,
  dailySeries,
  dayKey,
  isValidRange,
  PRESETS,
  platformTotals,
  presetRange,
  previousRange,
  rangeDays,
  topPosts,
  totalsFor,
  type DateRange,
  type PostSort,
  type RangePreset,
  type SeriesMetric,
  type TileId,
} from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { toast } from '@/store/toasts';
import { useUI } from '@/store/ui';
import { BestTimeHeatmap } from './BestTimeHeatmap';
import { PlatformBars } from './PlatformBars';
import { StatTile } from './StatTile';
import { TopPostsTable } from './TopPostsTable';
import { TrendChart, type TrendPoint } from './TrendChart';

const TILE_SERIES: Record<TileId, SeriesMetric> = {
  reach: 'reach',
  engagementRate: 'engagementRate',
  clicks: 'clicks',
  followers: 'followers',
};

const CHART_METRICS: { id: SeriesMetric; label: string }[] = [
  { id: 'reach', label: 'Reach' },
  { id: 'impressions', label: 'Impressions' },
  { id: 'engagements', label: 'Engagements' },
  { id: 'clicks', label: 'Clicks' },
];

const TOP_POSTS = 8;

function Card({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface p-4 md:p-5">
      <div className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="mr-auto">
          <h2 className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function SectionError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2 text-sm" role="alert">
      <p className="inline-flex items-center gap-2">
        <TriangleAlert className="size-4 text-st-failed" aria-hidden="true" />
        Couldn't load {what}.
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export default function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const { data: channels = [] } = useChannels();
  const channelFilter = useUI((s) => s.channelFilter);
  const toggleChannel = useUI((s) => s.toggleChannel);
  const clearChannelFilter = useUI((s) => s.clearChannelFilter);
  const [chartMetric, setChartMetric] = useState<SeriesMetric>('reach');
  const [sort, setSort] = useState<PostSort>('reach');
  const fromId = useId();
  const toId = useId();

  // The range lives in the address so a view can be shared: ?range=30d or ?from=…&to=…
  const yesterday = useMemo(() => dayKey(addDays(new Date(), -1)), []);
  const preset = PRESETS.find((p) => p.id === params.get('range'))?.id ?? null;
  const custom: DateRange | null = useMemo(() => {
    const candidate = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
    return !preset && isValidRange(candidate) ? candidate : null;
  }, [params, preset]);
  const range = useMemo(() => custom ?? presetRange(preset ?? '30d'), [custom, preset]);
  const isCustom = custom !== null;

  const [draft, setDraft] = useState<DateRange>(range);
  const [showCustom, setShowCustom] = useState(isCustom);
  const activePreset: RangePreset | null = isCustom || showCustom ? null : (preset ?? '30d');
  const draftOk = isValidRange(draft) && draft.to <= yesterday;

  function choosePreset(id: RangePreset) {
    setShowCustom(false);
    setParams({ range: id }, { replace: true });
  }
  function applyCustom(next: DateRange) {
    setDraft(next);
    if (isValidRange(next) && next.to <= yesterday) setParams({ from: next.from, to: next.to }, { replace: true });
  }

  const summary = useAnalyticsSummary(range);
  const postsQuery = useAnalyticsPosts(range);
  const heatmap = useHeatmap(channelFilter);

  const filtering = channelFilter.length > 0;
  const rows = useMemo(
    () => (summary.data?.rows ?? []).filter((r) => !filtering || channelFilter.includes(r.channelId)),
    [summary.data, channelFilter, filtering],
  );
  const previousRows = useMemo(
    () => (summary.data?.previousRows ?? []).filter((r) => !filtering || channelFilter.includes(r.channelId)),
    [summary.data, channelFilter, filtering],
  );
  const before = useMemo(() => previousRange(range), [range]);

  const tiles = useMemo(() => buildTiles(totalsFor(rows), totalsFor(previousRows)), [rows, previousRows]);
  const platforms = useMemo(() => platformTotals(rows, channels), [rows, channels]);
  const trend: TrendPoint[] = useMemo(() => {
    const now = dailySeries(rows, range, chartMetric);
    const then = dailySeries(previousRows, before, chartMetric);
    return now.map((p, i) => ({ date: p.date, value: p.value, previous: then[i]?.value, previousDate: then[i]?.date }));
  }, [rows, previousRows, range, before, chartMetric]);
  const best = useMemo(
    () => topPosts(postsQuery.data ?? [], channelFilter, sort, TOP_POSTS),
    [postsQuery.data, channelFilter, sort],
  );

  const paused = channels.filter((c) => c.health === 'needs_reconnect' && (!filtering || channelFilter.includes(c.id)));
  const loading = summary.isLoading;
  const stale = summary.isPlaceholderData;
  const noData = !loading && !summary.isError && rows.length === 0;
  const chartLabel = CHART_METRICS.find((m) => m.id === chartMetric)?.label ?? 'Reach';

  function exportCsv() {
    const blob = new Blob([dailyCsv(rows, channels)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `slotly-analytics-${range.from}-to-${range.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ title: 'Exported', description: `${rows.length} daily rows as CSV.` });
  }

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="mr-auto">
            <h1 className="text-xl font-semibold tracking-tight">Analytics</h1>
            <p className="text-sm text-muted">
              {range.from} to {range.to} · {rangeDays(range)} days, compared with the {rangeDays(range)} before.
            </p>
          </div>

          <div role="group" aria-label="Date range" className="flex rounded-ctl border border-line bg-surface p-0.5 text-sm">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={activePreset === p.id}
                onClick={() => choosePreset(p.id)}
                className={cn(
                  'h-8 rounded-[6px] px-3 font-medium transition-colors',
                  activePreset === p.id ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink',
                )}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={isCustom || showCustom}
              onClick={() => setShowCustom(true)}
              className={cn('h-8 rounded-[6px] px-3 font-medium transition-colors', isCustom || showCustom ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink')}
            >
              Custom
            </button>
          </div>

          <Button variant="secondary" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="size-4" aria-hidden="true" />
            Export CSV
          </Button>
        </div>

        {showCustom && (
          <div className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-surface p-3">
            <div>
              <label htmlFor={fromId} className="block text-xs font-medium text-muted">
                From
              </label>
              <input
                id={fromId}
                type="date"
                value={draft.from}
                max={yesterday}
                onChange={(e) => applyCustom({ ...draft, from: e.target.value })}
                className="mt-1 h-9 rounded-ctl border border-line bg-canvas px-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor={toId} className="block text-xs font-medium text-muted">
                To
              </label>
              <input
                id={toId}
                type="date"
                value={draft.to}
                max={yesterday}
                onChange={(e) => applyCustom({ ...draft, to: e.target.value })}
                className="mt-1 h-9 rounded-ctl border border-line bg-canvas px-2 text-sm"
              />
            </div>
            {!draftOk && (
              <p className="pb-2 text-xs text-st-failed" role="alert">
                Pick a start on or before the end, no later than yesterday, within a year.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by channel">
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
          {filtering && (
            <Button variant="ghost" size="sm" onClick={clearChannelFilter}>
              Clear
            </Button>
          )}
        </div>

        {paused.length > 0 && (
          <p className="flex items-start gap-2 rounded-card border border-line bg-surface p-3 text-sm" role="status">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-st-approval" aria-hidden="true" />
            <span>
              {paused.map((c) => c.handle).join(', ')} {paused.length === 1 ? 'needs' : 'need'} to be reconnected, so recent numbers for{' '}
              {paused.length === 1 ? 'it are' : 'them are'} missing.
            </span>
          </p>
        )}

        {summary.isError && !summary.data ? (
          <Card title="Performance">
            <SectionError what="analytics" onRetry={() => void summary.refetch()} />
          </Card>
        ) : noData ? (
          <Card title="Performance">
            <EmptyState
              Icon={BarChart3}
              title="No numbers for this selection"
              description="The channels you picked reported nothing in this period. Try a longer range or other channels."
              action={
                filtering ? (
                  <Button onClick={clearChannelFilter}>Show all channels</Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <div className={cn('space-y-5 transition-opacity', stale && 'opacity-60')} aria-busy={loading || stale}>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {loading
                ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-36" />)
                : tiles.map((tile) => (
                    <StatTile key={tile.id} tile={tile} series={dailySeries(rows, range, TILE_SERIES[tile.id])} />
                  ))}
            </div>

            <Card
              title={`${chartLabel} over time`}
              actions={
                <div role="group" aria-label="Measure" className="flex flex-wrap rounded-ctl border border-line p-0.5 text-sm">
                  {CHART_METRICS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={chartMetric === m.id}
                      onClick={() => setChartMetric(m.id)}
                      className={cn('h-7 rounded-[6px] px-2.5 font-medium transition-colors', chartMetric === m.id ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink')}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              }
            >
              {loading ? <Skeleton className="h-64" /> : <TrendChart data={trend} label={chartLabel} />}
            </Card>

            <div className="grid items-start gap-5 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <Card title="By platform" subtitle="Reach in this period">
                  {loading ? <Skeleton className="h-48" /> : <PlatformBars platforms={platforms} />}
                </Card>
              </div>
              <div className="lg:col-span-3">
                <Card title="Top posts" subtitle={`Best ${TOP_POSTS} in this period`}>
                  {postsQuery.isError && !postsQuery.data ? (
                    <SectionError what="top posts" onRetry={() => void postsQuery.refetch()} />
                  ) : postsQuery.isLoading ? (
                    <Skeleton className="h-64" />
                  ) : best.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted">No posts were published in this period.</p>
                  ) : (
                    <TopPostsTable posts={best} channels={channels} sort={sort} onSort={setSort} />
                  )}
                </Card>
              </div>
            </div>

            <Card title="Best time to post" subtitle="Engagement rate by when posts went out, over the last six months">
              {heatmap.isError && !heatmap.data ? (
                <SectionError what="the best-time chart" onRetry={() => void heatmap.refetch()} />
              ) : heatmap.isLoading || !heatmap.data ? (
                <Skeleton className="h-52" />
              ) : (
                <BestTimeHeatmap cells={heatmap.data.cells} posts={heatmap.data.posts} />
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
