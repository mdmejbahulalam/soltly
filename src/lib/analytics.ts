import { addDays, differenceInCalendarDays, format, getDay, isValid, parseISO } from 'date-fns';
import type { Channel, DailyStat, HeatCell, Platform, PostPerformance } from '@/types/domain';

// Everything here is pure, so the mock server and the screen share one set of rules.

/** An inclusive run of local calendar days, as yyyy-MM-dd. */
export interface DateRange {
  from: string;
  to: string;
}

export type RangePreset = '7d' | '30d' | '90d';
export const PRESETS: { id: RangePreset; label: string; days: number }[] = [
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
];

const KEY = 'yyyy-MM-dd';
export const dayKey = (d: Date): string => format(d, KEY);
const MAX_DAYS = 366;

/** Presets end yesterday: today's numbers aren't final yet. */
export function presetRange(preset: RangePreset, now: Date = new Date()): DateRange {
  const days = PRESETS.find((p) => p.id === preset)?.days ?? 30;
  const to = addDays(now, -1);
  return { from: dayKey(addDays(to, -(days - 1))), to: dayKey(to) };
}

export function rangeDays(range: DateRange): number {
  return differenceInCalendarDays(parseISO(range.to), parseISO(range.from)) + 1;
}

export function isValidRange(range: DateRange): boolean {
  const from = parseISO(range.from);
  const to = parseISO(range.to);
  return isValid(from) && isValid(to) && from <= to && rangeDays(range) <= MAX_DAYS;
}

/** The period of the same length immediately before. */
export function previousRange(range: DateRange): DateRange {
  const length = rangeDays(range);
  const to = addDays(parseISO(range.from), -1);
  return { from: dayKey(addDays(to, -(length - 1))), to: dayKey(to) };
}

export function daysIn(range: DateRange): string[] {
  const start = parseISO(range.from);
  return Array.from({ length: rangeDays(range) }, (_, i) => dayKey(addDays(start, i)));
}

export const inRange = (date: string, range: DateRange): boolean => date >= range.from && date <= range.to;

// ---- Totals and deltas ------------------------------------------------------

export interface Totals {
  reach: number;
  impressions: number;
  engagements: number;
  clicks: number;
  /** Followers across the channels at the end of the period. */
  followers: number;
}

export const EMPTY_TOTALS: Totals = { reach: 0, impressions: 0, engagements: 0, clicks: 0, followers: 0 };

export function totalsFor(rows: DailyStat[]): Totals {
  const totals = { ...EMPTY_TOTALS };
  const latest = new Map<string, DailyStat>();
  for (const row of rows) {
    totals.reach += row.reach;
    totals.impressions += row.impressions;
    totals.engagements += row.engagements;
    totals.clicks += row.clicks;
    const seen = latest.get(row.channelId);
    if (!seen || row.date > seen.date) latest.set(row.channelId, row);
  }
  for (const row of latest.values()) totals.followers += row.followers;
  return totals;
}

/** Engagements per impression, 0–1. */
export const engagementRate = (t: Pick<Totals, 'engagements' | 'impressions'>): number =>
  t.impressions > 0 ? t.engagements / t.impressions : 0;

/** Relative change, or null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return (current - previous) / previous;
}

export type TileId = 'reach' | 'engagementRate' | 'clicks' | 'followers';

export interface Tile {
  id: TileId;
  label: string;
  value: number;
  /** Relative change (0.12 = +12%), or points for the rate. Null = no earlier data. */
  delta: number | null;
  deltaUnit: 'percent' | 'points';
}

export function buildTiles(current: Totals, previous: Totals): Tile[] {
  const rate = engagementRate(current);
  const earlier = engagementRate(previous);
  return [
    { id: 'reach', label: 'Reach', value: current.reach, delta: percentChange(current.reach, previous.reach), deltaUnit: 'percent' },
    {
      id: 'engagementRate',
      label: 'Engagement rate',
      value: rate,
      delta: previous.impressions > 0 ? (rate - earlier) * 100 : null,
      deltaUnit: 'points',
    },
    { id: 'clicks', label: 'Clicks', value: current.clicks, delta: percentChange(current.clicks, previous.clicks), deltaUnit: 'percent' },
    {
      id: 'followers',
      label: 'Followers',
      value: current.followers,
      // Growth since the previous period ended.
      delta: percentChange(current.followers, previous.followers),
      deltaUnit: 'percent',
    },
  ];
}

// ---- Series -----------------------------------------------------------------

export type SeriesMetric = 'reach' | 'impressions' | 'engagements' | 'clicks' | 'engagementRate' | 'followers';

export interface SeriesPoint {
  date: string;
  value: number;
}

/** One value per day in the range, summed over the channels in `rows`. Quiet days are zero. */
export function dailySeries(rows: DailyStat[], range: DateRange, metric: SeriesMetric): SeriesPoint[] {
  const days = daysIn(range);
  const byDay = new Map<string, DailyStat[]>();
  for (const row of rows) {
    const list = byDay.get(row.date);
    if (list) list.push(row);
    else byDay.set(row.date, [row]);
  }

  // A channel that stopped reporting (disconnected) keeps its last follower count.
  const lastFollowers = new Map<string, number>();
  return days.map((date) => {
    const list = byDay.get(date) ?? [];
    if (metric === 'followers') {
      for (const row of list) lastFollowers.set(row.channelId, row.followers);
      let sum = 0;
      for (const n of lastFollowers.values()) sum += n;
      return { date, value: sum };
    }
    const t = totalsFor(list);
    return { date, value: metric === 'engagementRate' ? engagementRate(t) : t[metric] };
  });
}

// ---- Platforms ----------------------------------------------------------------

export interface PlatformTotals extends Totals {
  platform: Platform;
  rate: number;
}

export function platformTotals(rows: DailyStat[], channels: Channel[]): PlatformTotals[] {
  const platformOf = new Map(channels.map((c) => [c.id, c.platform]));
  const grouped = new Map<Platform, DailyStat[]>();
  for (const row of rows) {
    const platform = platformOf.get(row.channelId);
    if (!platform) continue;
    const list = grouped.get(platform);
    if (list) list.push(row);
    else grouped.set(platform, [row]);
  }
  return [...grouped.entries()]
    .map(([platform, list]) => {
      const totals = totalsFor(list);
      return { platform, ...totals, rate: engagementRate(totals) };
    })
    .sort((a, b) => b.reach - a.reach);
}

// ---- Posts ----------------------------------------------------------------------

export type PostSort = 'reach' | 'rate' | 'clicks';

export const postEngagements = (p: PostPerformance): number => p.likes + p.comments + p.shares;
export const postRate = (p: PostPerformance): number => (p.impressions > 0 ? postEngagements(p) / p.impressions : 0);

const sortValue: Record<PostSort, (p: PostPerformance) => number> = {
  reach: (p) => p.reach,
  rate: postRate,
  clicks: (p) => p.clicks,
};

/** Best first. An empty `channelIds` means every channel. */
export function topPosts(
  posts: PostPerformance[],
  channelIds: string[],
  sort: PostSort,
  limit: number,
): PostPerformance[] {
  const value = sortValue[sort];
  return posts
    .filter((p) => channelIds.length === 0 || channelIds.includes(p.channelId))
    .sort((a, b) => value(b) - value(a) || a.postId.localeCompare(b.postId))
    .slice(0, limit);
}

// ---- Best time to post -----------------------------------------------------------

/** Monday is 0. */
export const weekdayIndex = (date: Date): number => (getDay(date) + 6) % 7;

/** Engagement rate by weekday and hour of publishing. Slots with no posts are left out. */
export function buildHeatmap(posts: PostPerformance[]): HeatCell[] {
  const slots = new Map<string, { day: number; hour: number; posts: number; impressions: number; engagements: number }>();
  for (const post of posts) {
    const when = new Date(post.publishedAt);
    const day = weekdayIndex(when);
    const hour = when.getHours();
    const key = `${day}-${hour}`;
    const slot = slots.get(key) ?? { day, hour, posts: 0, impressions: 0, engagements: 0 };
    slot.posts += 1;
    slot.impressions += post.impressions;
    slot.engagements += postEngagements(post);
    slots.set(key, slot);
  }
  return [...slots.values()]
    .map((s) => ({ day: s.day, hour: s.hour, posts: s.posts, rate: s.impressions > 0 ? s.engagements / s.impressions : 0 }))
    .sort((a, b) => a.day - b.day || a.hour - b.hour);
}

/** The strongest slots with enough posts behind them to mean something. */
export function bestTimes(cells: HeatCell[], minPosts = 3, count = 3): HeatCell[] {
  return cells
    .filter((c) => c.posts >= minPosts)
    .sort((a, b) => b.rate - a.rate || b.posts - a.posts || a.day - b.day || a.hour - b.hour)
    .slice(0, count);
}

// ---- Export -----------------------------------------------------------------------

/** Spreadsheet apps run text that starts with these as a formula, so it is defused. */
function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function dailyCsv(rows: DailyStat[], channels: Channel[]): string {
  const names = new Map(channels.map((c) => [c.id, `${c.platform} ${c.handle}`]));
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.channelId.localeCompare(b.channelId));
  return toCsv(
    ['Date', 'Channel', 'Reach', 'Impressions', 'Engagements', 'Clicks', 'Followers'],
    sorted.map((r) => [r.date, names.get(r.channelId) ?? r.channelId, r.reach, r.impressions, r.engagements, r.clicks, r.followers]),
  );
}
