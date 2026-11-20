import { describe, expect, it } from 'vitest';
import type { Channel, DailyStat, PostPerformance } from '@/types/domain';
import {
  bestTimes,
  buildHeatmap,
  buildTiles,
  dailyCsv,
  dailySeries,
  daysIn,
  engagementRate,
  isValidRange,
  percentChange,
  platformTotals,
  presetRange,
  previousRange,
  rangeDays,
  toCsv,
  topPosts,
  totalsFor,
  weekdayIndex,
} from './analytics';

function stat(date: string, channelId: string, o: Partial<DailyStat> = {}): DailyStat {
  return { date, channelId, reach: 100, impressions: 200, engagements: 10, clicks: 5, followers: 1000, ...o };
}

function post(id: string, o: Partial<PostPerformance> = {}): PostPerformance {
  return {
    postId: id,
    channelId: 'a',
    caption: id,
    publishedAt: '2026-11-02T09:00:00',
    reach: 100,
    impressions: 200,
    likes: 8,
    comments: 1,
    shares: 1,
    clicks: 5,
    ...o,
  };
}

describe('ranges', () => {
  it('counts days inclusively and lists them', () => {
    const r = { from: '2026-11-01', to: '2026-11-07' };
    expect(rangeDays(r)).toBe(7);
    expect(daysIn(r)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
  });
  it('previous range has the same length and ends the day before', () => {
    expect(previousRange({ from: '2026-11-08', to: '2026-11-14' })).toEqual({ from: '2026-11-01', to: '2026-11-07' });
    expect(previousRange({ from: '2026-03-01', to: '2026-03-01' })).toEqual({ from: '2026-02-28', to: '2026-02-28' });
  });
  it('presets end yesterday', () => {
    const r = presetRange('7d', new Date(2026, 10, 20, 15, 0));
    expect(r).toEqual({ from: '2026-11-13', to: '2026-11-19' });
    expect(rangeDays(presetRange('90d', new Date(2026, 10, 20)))).toBe(90);
  });
  it('rejects backwards, garbage and huge ranges', () => {
    expect(isValidRange({ from: '2026-11-07', to: '2026-11-01' })).toBe(false);
    expect(isValidRange({ from: 'nope', to: '2026-11-01' })).toBe(false);
    expect(isValidRange({ from: '2024-01-01', to: '2026-01-01' })).toBe(false);
    expect(isValidRange({ from: '2026-11-01', to: '2026-11-01' })).toBe(true);
  });
});

describe('totals and tiles', () => {
  it('sums the flow numbers and takes the latest follower count per channel', () => {
    const rows = [
      stat('2026-11-01', 'a', { followers: 100 }),
      stat('2026-11-02', 'a', { followers: 110 }),
      stat('2026-11-01', 'b', { followers: 50 }),
    ];
    const t = totalsFor(rows);
    expect(t.reach).toBe(300);
    expect(t.clicks).toBe(15);
    expect(t.followers).toBe(160);
  });
  it('engagement rate is engagements per impression and safe at zero', () => {
    expect(engagementRate({ engagements: 10, impressions: 200 })).toBe(0.05);
    expect(engagementRate({ engagements: 0, impressions: 0 })).toBe(0);
  });
  it('percent change is null without an earlier number', () => {
    expect(percentChange(150, 100)).toBe(0.5);
    expect(percentChange(50, 100)).toBe(-0.5);
    expect(percentChange(5, 0)).toBeNull();
  });
  it('builds four tiles with the rate delta in points', () => {
    const current = { reach: 1200, impressions: 2000, engagements: 120, clicks: 30, followers: 1100 };
    const previous = { reach: 1000, impressions: 2000, engagements: 80, clicks: 0, followers: 1000 };
    const tiles = buildTiles(current, previous);
    expect(tiles.map((t) => t.id)).toEqual(['reach', 'engagementRate', 'clicks', 'followers']);
    expect(tiles[0]?.delta).toBeCloseTo(0.2);
    expect(tiles[1]?.value).toBeCloseTo(0.06);
    expect(tiles[1]?.delta).toBeCloseTo(2);
    expect(tiles[1]?.deltaUnit).toBe('points');
    expect(tiles[2]?.delta).toBeNull();
    expect(tiles[3]?.delta).toBeCloseTo(0.1);
  });
  it('has no rate delta when the earlier period had no impressions', () => {
    const none = { reach: 0, impressions: 0, engagements: 0, clicks: 0, followers: 0 };
    expect(buildTiles({ ...none, impressions: 10, engagements: 1 }, none)[1]?.delta).toBeNull();
  });
});

describe('dailySeries', () => {
  const range = { from: '2026-11-01', to: '2026-11-04' };
  it('gives one point per day, zero on quiet days, summing channels', () => {
    const rows = [stat('2026-11-01', 'a'), stat('2026-11-01', 'b'), stat('2026-11-03', 'a', { reach: 50 })];
    expect(dailySeries(rows, range, 'reach')).toEqual([
      { date: '2026-11-01', value: 200 },
      { date: '2026-11-02', value: 0 },
      { date: '2026-11-03', value: 50 },
      { date: '2026-11-04', value: 0 },
    ]);
  });
  it('carries follower counts forward, including for a channel that stopped reporting', () => {
    const rows = [
      stat('2026-11-01', 'a', { followers: 100 }),
      stat('2026-11-01', 'b', { followers: 40 }),
      stat('2026-11-02', 'a', { followers: 110 }),
      stat('2026-11-03', 'a', { followers: 120 }),
    ];
    expect(dailySeries(rows, range, 'followers').map((p) => p.value)).toEqual([140, 150, 160, 160]);
  });
  it('computes a daily engagement rate', () => {
    const rows = [stat('2026-11-01', 'a', { engagements: 20, impressions: 200 })];
    expect(dailySeries(rows, range, 'engagementRate')[0]?.value).toBe(0.1);
    expect(dailySeries(rows, range, 'engagementRate')[1]?.value).toBe(0);
  });
});

describe('platformTotals', () => {
  const channels: Channel[] = [
    { id: 'a', platform: 'instagram', name: 'A', handle: '@a', health: 'connected', timezone: 'UTC' },
    { id: 'b', platform: 'instagram', name: 'B', handle: '@b', health: 'connected', timezone: 'UTC' },
    { id: 'c', platform: 'x', name: 'C', handle: '@c', health: 'connected', timezone: 'UTC' },
  ];
  it('groups channels by platform, biggest reach first', () => {
    const rows = [stat('2026-11-01', 'a'), stat('2026-11-01', 'b'), stat('2026-11-01', 'c', { reach: 500 })];
    const out = platformTotals(rows, channels);
    expect(out.map((p) => p.platform)).toEqual(['x', 'instagram']);
    expect(out[1]?.reach).toBe(200);
    expect(out[1]?.rate).toBe(0.05);
  });
  it('skips rows for unknown channels', () => {
    expect(platformTotals([stat('2026-11-01', 'zzz')], channels)).toEqual([]);
  });
});

describe('topPosts', () => {
  const posts = [
    post('p1', { reach: 300, clicks: 1 }),
    post('p2', { reach: 100, clicks: 50 }),
    post('p3', { reach: 200, likes: 100, comments: 0, shares: 0, impressions: 200, channelId: 'b' }),
  ];
  it('sorts by the chosen measure', () => {
    expect(topPosts(posts, [], 'reach', 10).map((p) => p.postId)).toEqual(['p1', 'p3', 'p2']);
    expect(topPosts(posts, [], 'clicks', 10).map((p) => p.postId)).toEqual(['p2', 'p3', 'p1']);
    expect(topPosts(posts, [], 'rate', 10)[0]?.postId).toBe('p3');
  });
  it('filters by channel, limits, and does not reorder the input', () => {
    expect(topPosts(posts, ['b'], 'reach', 10).map((p) => p.postId)).toEqual(['p3']);
    expect(topPosts(posts, [], 'reach', 1)).toHaveLength(1);
    expect(posts.map((p) => p.postId)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('heatmap', () => {
  it('numbers weekdays from Monday', () => {
    expect(weekdayIndex(new Date(2026, 10, 2))).toBe(0); // Mon 2 Nov 2026
    expect(weekdayIndex(new Date(2026, 10, 8))).toBe(6); // Sun
  });
  it('averages engagement per slot and leaves empty slots out', () => {
    const cells = buildHeatmap([
      post('a', { publishedAt: '2026-11-02T09:10:00', impressions: 100, likes: 10, comments: 0, shares: 0 }),
      post('b', { publishedAt: '2026-11-09T09:40:00', impressions: 300, likes: 10, comments: 0, shares: 0 }),
      post('c', { publishedAt: '2026-11-03T18:00:00', impressions: 100, likes: 2, comments: 0, shares: 0 }),
    ]);
    expect(cells).toHaveLength(2);
    expect(cells[0]).toEqual({ day: 0, hour: 9, posts: 2, rate: 20 / 400 });
    expect(cells[1]).toMatchObject({ day: 1, hour: 18, posts: 1 });
  });
  it('picks best times only from slots with enough posts', () => {
    const cells = [
      { day: 0, hour: 9, posts: 5, rate: 0.05 },
      { day: 1, hour: 9, posts: 1, rate: 0.5 },
      { day: 2, hour: 9, posts: 4, rate: 0.07 },
      { day: 3, hour: 9, posts: 3, rate: 0.07 },
    ];
    expect(bestTimes(cells, 3, 2)).toEqual([cells[2], cells[3]]);
  });
});

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], ['one\ntwo', 3]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n"one\ntwo",3\r\n');
  });
  it('defuses cells a spreadsheet would run as formulas, but not numbers', () => {
    expect(toCsv(['a'], [['=SUM(A1)'], ['-5 off'], [-5]])).toBe("a\r\n'=SUM(A1)\r\n'-5 off\r\n-5\r\n");
  });
  it('exports daily rows with channel names, oldest first', () => {
    const channels: Channel[] = [{ id: 'a', platform: 'x', name: 'A', handle: '@a', health: 'connected', timezone: 'UTC' }];
    const csv = dailyCsv([stat('2026-11-02', 'a'), stat('2026-11-01', 'a')], channels);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('Date,Channel,Reach,Impressions,Engagements,Clicks,Followers');
    expect(lines[1]).toBe('2026-11-01,x @a,100,200,10,5,1000');
    expect(lines).toHaveLength(3);
  });
});
