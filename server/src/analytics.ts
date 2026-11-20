import express from 'express';
import { composio, listChannels, type ChannelDto } from './composio.js';
import { config } from './config.js';
import { splitChannelId } from './facebookPages.js';

/**
 * Real analytics for the Analytics screen, read from the connected accounts through Composio.
 *  - Facebook Pages: daily Page insights and per-post results.
 *  - YouTube: the Data API only (subscribers, views, likes, comments). The YouTube Analytics API is
 *    switched off in Composio's shared Google project, so there is no per-day history for YouTube.
 *  - LinkedIn personal profiles have no analytics API, so they report nothing.
 * Nothing here writes to any account.
 */

interface DailyStat {
  date: string;
  channelId: string;
  reach: number;
  impressions: number;
  engagements: number;
  clicks: number;
  followers: number;
}

interface PostPerformance {
  postId: string;
  channelId: string;
  caption: string;
  publishedAt: string;
  thumbnailUrl?: string;
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
}

const TTL_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
const FB_CHUNK_DAYS = 80;
const MAX_POST_INSIGHTS = 60;

// ---- Small helpers ---------------------------------------------------------------

const cache = new Map<string, { at: number; value: Promise<unknown> }>();

/** One request per key per ten minutes, shared by everyone asking at the same time. */
function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as Promise<T>;
  const value = fn().catch((error: unknown) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function exec(slug: string, accountId: string, args: Record<string, unknown>): Promise<Record<string, any>> {
  const result = (await composio.tools.execute(slug, {
    userId: config.workspaceUserId,
    connectedAccountId: accountId,
    dangerouslySkipVersionCheck: true,
    arguments: args,
  })) as { successful?: boolean; error?: string | null; data?: Record<string, any> };
  if (!result.successful) throw new Error(`${slug}: ${String(result.error ?? 'failed').slice(0, 300)}`);
  return result.data ?? {};
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayKey = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const dayMs = (key: string): number => Date.parse(`${key}T00:00:00Z`);

interface Range {
  from: string;
  to: string;
}

function previousOf(range: Range): Range {
  const length = Math.round((dayMs(range.to) - dayMs(range.from)) / DAY_MS) + 1;
  const to = dayMs(range.from) - DAY_MS;
  return { from: dayKey(to - (length - 1) * DAY_MS), to: dayKey(to) };
}

function readRange(query: express.Request['query']): Range | null {
  const from = String(query.from ?? '');
  const to = String(query.to ?? '');
  if (!DAY_RE.test(from) || !DAY_RE.test(to) || from > to) return null;
  return (dayMs(to) - dayMs(from)) / DAY_MS > 366 ? null : { from, to };
}

async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// ---- Facebook --------------------------------------------------------------------

const FB_METRICS = 'page_media_view,page_total_media_view_unique,page_post_engagements,page_total_actions,page_follows';

/** One chunk of daily Page insights, as {date -> stats}. */
async function fbChunk(channel: ChannelDto, from: string, to: string): Promise<Map<string, DailyStat>> {
  const { accountId, pageId } = splitChannelId(channel.id);
  return cached(`fb:insights:${channel.id}:${from}:${to}`, async () => {
    const data = await exec('FACEBOOK_GET_PAGE_INSIGHTS', accountId, {
      page_id: pageId,
      metrics: FB_METRICS,
      period: 'day',
      since: from,
      until: dayKey(dayMs(to) + 2 * DAY_MS),
    });
    const days = new Map<string, DailyStat>();
    const blank = (date: string): DailyStat => ({ date, channelId: channel.id, reach: 0, impressions: 0, engagements: 0, clicks: 0, followers: 0 });
    for (const metric of (data.data ?? []) as { name: string; values: { end_time: string; value: unknown }[] }[]) {
      for (const point of metric.values ?? []) {
        // A "day" ends at 08:00 UTC (midnight Pacific); the value belongs to the day before that.
        const date = dayKey(Date.parse(point.end_time) - 8 * 3_600_000 - 1);
        if (date < from || date > to) continue;
        const row = days.get(date) ?? blank(date);
        const value = num(point.value);
        if (metric.name === 'page_media_view') row.impressions = value;
        else if (metric.name === 'page_total_media_view_unique') row.reach = value;
        else if (metric.name === 'page_post_engagements') row.engagements = value;
        else if (metric.name === 'page_total_actions') row.clicks = value;
        else if (metric.name === 'page_follows') row.followers = value;
        days.set(date, row);
      }
    }
    return days;
  });
}

async function fbDaily(channel: ChannelDto, from: string, to: string): Promise<DailyStat[]> {
  const rows: DailyStat[] = [];
  for (let start = dayMs(from); start <= dayMs(to); start += FB_CHUNK_DAYS * DAY_MS) {
    const end = Math.min(start + (FB_CHUNK_DAYS - 1) * DAY_MS, dayMs(to));
    rows.push(...(await fbChunk(channel, dayKey(start), dayKey(end))).values());
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

interface FbPost {
  id: string;
  message?: string;
  created_time: string;
  full_picture?: string;
  reactions?: { summary?: { total_count?: number } };
  comments?: { summary?: { total_count?: number } };
  shares?: { count?: number };
}

const FB_POST_FIELDS = 'id,message,created_time,full_picture,reactions.summary(true).limit(0),comments.summary(true).limit(0),shares';

/** The Page's recent published posts, newest first (two pages of 100 at most). */
function fbPosts(channel: ChannelDto): Promise<FbPost[]> {
  const { accountId, pageId } = splitChannelId(channel.id);
  return cached(`fb:posts:${channel.id}`, async () => {
    const posts: FbPost[] = [];
    let after: string | undefined;
    for (let page = 0; page < 2; page += 1) {
      const data = await exec('FACEBOOK_LIST_PUBLISHED_PAGE_POSTS', accountId, {
        page_id: pageId,
        limit: 100,
        fields: FB_POST_FIELDS,
        ...(after ? { after } : {}),
      });
      posts.push(...((data.data ?? []) as FbPost[]));
      after = data.paging?.next ? data.paging?.cursors?.after : undefined;
      if (!after) break;
    }
    return posts;
  });
}

function fbPostInsights(channel: ChannelDto, postId: string): Promise<{ reach: number; impressions: number }> {
  const { accountId } = splitChannelId(channel.id);
  return cached(`fb:post:${postId}`, async () => {
    try {
      const data = await exec('FACEBOOK_GET_POST_INSIGHTS', accountId, {
        post_id: postId,
        metrics: 'post_media_view,post_total_media_view_unique',
        period: 'lifetime',
      });
      const read = (name: string): number =>
        num(((data.data ?? []) as { name: string; values?: { value: unknown }[] }[]).find((m) => m.name === name)?.values?.[0]?.value);
      return { reach: read('post_total_media_view_unique'), impressions: read('post_media_view') };
    } catch (error) {
      console.error('Post insights unavailable:', error instanceof Error ? error.message : error);
      return { reach: 0, impressions: 0 };
    }
  });
}

async function fbPerformance(channel: ChannelDto, keep: (iso: string) => boolean): Promise<PostPerformance[]> {
  const wanted = (await fbPosts(channel)).filter((p) => keep(p.created_time)).slice(0, MAX_POST_INSIGHTS);
  const insights = await inBatches(wanted, 4, (p) => fbPostInsights(channel, p.id));
  return wanted.map((p, i) => ({
    postId: p.id,
    channelId: channel.id,
    caption: p.message ?? '',
    publishedAt: new Date(p.created_time).toISOString(),
    thumbnailUrl: p.full_picture,
    reach: insights[i].reach,
    impressions: insights[i].impressions,
    likes: num(p.reactions?.summary?.total_count),
    comments: num(p.comments?.summary?.total_count),
    shares: num(p.shares?.count),
    clicks: 0,
  }));
}

// ---- YouTube (Data API only) -------------------------------------------------------

function ytChannel(channel: ChannelDto): Promise<{ id: string; subscribers: number }> {
  const { accountId } = splitChannelId(channel.id);
  return cached(`yt:channel:${accountId}`, async () => {
    const data = await exec('YOUTUBE_GET_CHANNEL_STATISTICS', accountId, { part: 'snippet,statistics', mine: true });
    const item = (data.channels ?? data.items ?? [])[0];
    return { id: String(item?.id ?? ''), subscribers: num(item?.statistics?.subscriberCount) };
  });
}

function ytVideos(channel: ChannelDto): Promise<PostPerformance[]> {
  const { accountId } = splitChannelId(channel.id);
  return cached(`yt:videos:${accountId}`, async () => {
    const { id } = await ytChannel(channel);
    const list = await exec('YOUTUBE_LIST_CHANNEL_VIDEOS', accountId, { channelId: id, maxResults: 50 });
    const items = ((list.items ?? []) as any[]).filter((i) => i?.snippet?.resourceId?.videoId);
    if (items.length === 0) return [];
    const ids = items.map((i) => String(i.snippet.resourceId.videoId));
    const details = await exec('YOUTUBE_GET_VIDEO_DETAILS_BATCH', accountId, { id: ids, parts: ['statistics'] });
    const stats = new Map<string, any>(((details.items ?? details.videos ?? []) as any[]).map((v) => [String(v.id), v.statistics ?? {}]));
    return items.map((i): PostPerformance => {
      const s = stats.get(String(i.snippet.resourceId.videoId)) ?? {};
      const views = num(s.viewCount);
      const thumbs = i.snippet.thumbnails ?? {};
      return {
        postId: String(i.snippet.resourceId.videoId),
        channelId: channel.id,
        caption: String(i.snippet.title ?? i.snippet.description ?? ''),
        publishedAt: new Date(i.snippet.publishedAt).toISOString(),
        thumbnailUrl: thumbs.medium?.url ?? thumbs.high?.url ?? thumbs.default?.url,
        reach: views,
        impressions: views,
        likes: num(s.likeCount),
        comments: num(s.commentCount),
        shares: 0,
        clicks: 0,
      };
    });
  });
}

// ---- Putting it together --------------------------------------------------------------

/** Reads each channel on its own, so one failing account never blanks the whole screen. */
async function perChannel<T>(label: string, channels: ChannelDto[], fn: (c: ChannelDto) => Promise<T[]>): Promise<{ items: T[]; failed: number }> {
  let failed = 0;
  const lists = await Promise.all(
    channels.map((c) =>
      fn(c).catch((error: unknown) => {
        failed += 1;
        console.error(`${label} failed for ${c.platform} ${c.handle}:`, error instanceof Error ? error.message : error);
        return [] as T[];
      }),
    ),
  );
  return { items: lists.flat(), failed };
}

async function summary(range: Range) {
  const before = previousOf(range);
  const channels = await listChannels();
  const { items, failed } = await perChannel('Summary', channels, async (channel) => {
    if (channel.platform === 'facebook') return fbDaily(channel, before.from, range.to);
    if (channel.platform === 'youtube') {
      // No per-day history exists for YouTube here, so report today's subscriber count and nothing invented.
      const { subscribers } = await ytChannel(channel);
      return [{ date: range.to, channelId: channel.id, reach: 0, impressions: 0, engagements: 0, clicks: 0, followers: subscribers }];
    }
    return [];
  });
  const supported = channels.filter((c) => c.platform === 'facebook' || c.platform === 'youtube').length;
  if (supported > 0 && failed === supported) throw new Error('Every channel failed to report.');
  return {
    rows: items.filter((r) => r.date >= range.from && r.date <= range.to),
    previousRows: items.filter((r) => r.date >= before.from && r.date <= before.to),
  };
}

async function performance(keep: (iso: string) => boolean, channelIds: string[] = []): Promise<PostPerformance[]> {
  const channels = (await listChannels()).filter((c) => channelIds.length === 0 || channelIds.includes(c.id));
  const { items } = await perChannel('Posts', channels, async (channel) => {
    if (channel.platform === 'facebook') return fbPerformance(channel, keep);
    if (channel.platform === 'youtube') return (await ytVideos(channel)).filter((v) => keep(v.publishedAt));
    return [];
  });
  return items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** Monday is 0, like the screen. */
function heatmap(posts: PostPerformance[]) {
  const slots = new Map<string, { day: number; hour: number; posts: number; impressions: number; engagements: number }>();
  for (const post of posts) {
    const when = new Date(post.publishedAt);
    const day = (when.getDay() + 6) % 7;
    const hour = when.getHours();
    const key = `${day}-${hour}`;
    const slot = slots.get(key) ?? { day, hour, posts: 0, impressions: 0, engagements: 0 };
    slot.posts += 1;
    slot.impressions += post.impressions;
    slot.engagements += post.likes + post.comments + post.shares;
    slots.set(key, slot);
  }
  return [...slots.values()]
    .map((s) => ({ day: s.day, hour: s.hour, posts: s.posts, rate: s.impressions > 0 ? s.engagements / s.impressions : 0 }))
    .sort((a, b) => a.day - b.day || a.hour - b.hour);
}

export function analyticsRoutes(): express.Router {
  const r = express.Router();
  const safe =
    (fn: (req: express.Request, res: express.Response) => Promise<void>): express.RequestHandler =>
    (req, res) => {
      fn(req, res).catch((error: unknown) => {
        console.error(`GET ${req.originalUrl} failed:`, error instanceof Error ? error.message : error);
        res.status(502).json({ message: "Couldn't load analytics from your accounts right now." });
      });
    };
  const badRange = (res: express.Response) => void res.status(400).json({ message: 'Choose a valid date range of up to a year.' });

  r.get('/summary', safe(async (req, res) => {
    const range = readRange(req.query);
    if (!range) return badRange(res);
    res.json(await summary(range));
  }));

  r.get('/posts', safe(async (req, res) => {
    const range = readRange(req.query);
    if (!range) return badRange(res);
    const start = dayMs(range.from);
    const end = dayMs(range.to) + DAY_MS;
    res.json(await performance((iso) => Date.parse(iso) >= start - 12 * 3_600_000 && Date.parse(iso) < end));
  }));

  r.get('/heatmap', safe(async (req, res) => {
    const ids = String(req.query.channels ?? '').split(',').filter(Boolean);
    const posts = await performance(() => true, ids);
    res.json({ cells: heatmap(posts), posts: posts.length });
  }));

  return r;
}
