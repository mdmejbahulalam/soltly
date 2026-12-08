import { addDays, format } from 'date-fns';
import type { Channel, Comment, DailyStat, MediaAsset, Metric, Post, PostStatus, QueueSlot, User } from '@/types/domain';

/** Small deterministic PRNG so the seed looks the same on every load. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CAPTIONS = [
  'New feature drop: drag any post to reschedule it. Small thing, big time saver.',
  'Behind the scenes at the studio this week. Coffee count: unmeasurable.',
  '5 posting habits that actually moved our engagement rate (thread).',
  'We just hit 10k followers. Thank you for being here.',
  'Case study: how a two-person team plans a month of content in one afternoon.',
  'Monday motivation, but make it practical: batch your captions first.',
  'Poll: what is your best performing format right now?',
  'Quick tip: reply to comments within the first hour. Reach follows.',
  'Our brand kit is live. Colours, logos and default hashtags in one place.',
  'Hiring: we are looking for a community manager. Details in the link.',
  'Friday recap: what shipped, what we learned, what is next.',
  'Customer love: this message made our whole week.',
  'Webinar next Thursday on planning a quarter of content. Save your seat.',
  'Template Tuesday: our carousel structure for product launches.',
  'Did you know? Posts with alt text get more saves and shares.',
  'Throwback to our first ever scheduled post. We have come a long way.',
];

const FAILURE_REASONS = [
  'Instagram: image aspect ratio unsupported (use 4:5, 1:1 or 1.91:1).',
  'TikTok: channel needs to be reconnected before publishing.',
];

export function makeChannels(): Channel[] {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return [
    { id: 'ch_ig', platform: 'instagram', name: 'Slotly Studio', handle: '@slotly.studio', health: 'connected', timezone },
    { id: 'ch_li', platform: 'linkedin', name: 'Slotly', handle: 'slotly', health: 'connected', timezone },
    { id: 'ch_x', platform: 'x', name: 'Slotly', handle: '@slotlyhq', health: 'connected', timezone },
    { id: 'ch_tt', platform: 'tiktok', name: 'Slotly', handle: '@slotly', health: 'needs_reconnect', timezone },
    { id: 'ch_fb', platform: 'facebook', name: 'Slotly', handle: 'slotly', health: 'connected', timezone },
  ];
}

export function makeUsers(): User[] {
  return [
    { id: 'u_ava', name: 'Ava Morgan', email: 'mdmejbahulalam@gmail.com', role: 'owner' },
    { id: 'u_ben', name: 'Ben Okafor', email: 'ben@slotly.example', role: 'editor' },
    { id: 'u_cam', name: 'Cam Reyes', email: 'cam@slotly.example', role: 'approver' },
    { id: 'u_dee', name: 'Dee Park', email: 'dee@slotly.example', role: 'viewer' },
  ];
}

export function makeQueueSlots(): QueueSlot[] {
  const slots: QueueSlot[] = [];
  for (const [channelId, weekdays, time] of [
    ['ch_ig', [1, 3, 5], '09:00'],
    ['ch_li', [2, 4], '08:30'],
    ['ch_x', [1, 2, 3, 4, 5], '12:00'],
  ] as const) {
    for (const weekday of weekdays) {
      slots.push({ id: `slot_${channelId}_${weekday}`, channelId, weekday, time, paused: false });
    }
  }
  return slots;
}

export function makePosts(now = new Date()): Post[] {
  const rand = mulberry32(42);
  const channelIds = makeChannels().map((c) => c.id);
  // Viewers can't write posts.
  const authors = makeUsers().filter((u) => u.role !== 'viewer');
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T;
  const hours = [8, 9, 11, 13, 15, 17, 19] as const;
  const minutes = [0, 15, 30, 45] as const;

  const posts: Post[] = [];

  for (let i = 0; i < 60; i++) {
    const when = addDays(today, Math.floor(rand() * 31) - 10);
    when.setHours(pick(hours), pick(minutes), 0, 0);
    const isPast = when < now;

    const roll = rand();
    let status: PostStatus;
    if (isPast) status = 'published';
    else status = roll < 0.6 ? 'scheduled' : roll < 0.8 ? 'needs_approval' : 'approved';

    const first = pick(channelIds);
    const ids = rand() < 0.35 ? [first, pick(channelIds)] : [first];

    posts.push({
      id: `post_${i + 1}`,
      caption: pick(CAPTIONS),
      mediaIds: [],
      channelIds: [...new Set(ids)],
      variants: [],
      status,
      scheduledAt: when.toISOString(),
      authorId: pick(authors).id,
      approverId: status === 'approved' ? 'u_cam' : undefined,
      createdAt: addDays(when, -3).toISOString(),
      updatedAt: addDays(when, -1).toISOString(),
    });
  }

  // Posts in review have been waiting for between a couple of hours and about three days.
  // A separate generator keeps the rest of the seed unchanged.
  const waitRand = mulberry32(7);
  for (const post of posts) {
    if (post.status === 'needs_approval') {
      post.submittedAt = new Date(now.getTime() - (2 + waitRand() * 70) * 3_600_000).toISOString();
    }
  }

  // Guarantee a couple of realistic failures in the past.
  posts
    .filter((p) => p.scheduledAt && new Date(p.scheduledAt) < now)
    .slice(0, FAILURE_REASONS.length)
    .forEach((p, idx) => {
      p.status = 'failed';
      p.failureReason = FAILURE_REASONS[idx];
      // Keep the failure reason consistent with the channel it mentions.
      p.channelIds = [idx === 0 ? 'ch_ig' : 'ch_tt'];
    });

  // Fill about two thirds of the upcoming queue slots so the Queue page has posts and gaps.
  for (const slot of makeQueueSlots()) {
    for (let offset = 0; offset <= 21; offset++) {
      const day = addDays(today, offset);
      if (day.getDay() !== slot.weekday) continue;
      const [hours, minutes] = slot.time.split(':').map(Number);
      day.setHours(hours ?? 0, minutes ?? 0, 0, 0);
      if (day <= now || rand() > 0.65) continue;
      posts.push({
        id: `post_q_${slot.id}_${offset}`,
        caption: pick(CAPTIONS),
        mediaIds: [],
        channelIds: [slot.channelId],
        variants: [],
        status: 'scheduled',
        scheduledAt: day.toISOString(),
        queueSlotId: slot.id,
        authorId: pick(authors).id,
        createdAt: addDays(day, -5).toISOString(),
        updatedAt: addDays(day, -2).toISOString(),
      });
    }
  }

  // Unscheduled drafts feed the Drafts page and the "fill slot" menu on the Queue page.
  const draftChannels = ['ch_ig', 'ch_li', 'ch_x', 'ch_ig', 'ch_li', 'ch_x', 'ch_fb'];
  for (let d = 0; d < draftChannels.length; d++) {
    posts.push({
      id: `post_draft_${d + 1}`,
      caption: pick(CAPTIONS),
      mediaIds: [],
      channelIds: [draftChannels[d] as string],
      variants: [],
      status: 'draft',
      authorId: pick(authors).id,
      createdAt: addDays(today, -d).toISOString(),
      updatedAt: addDays(today, -d).toISOString(),
    });
  }

  return posts;
}

export const MEDIA_FOLDERS = ['Brand', 'Events', 'Product launches', 'Team', 'Unsorted'];

type MediaSpec = [name: string, w: number, h: number, folder: string, tags: string[], alt: string, video?: true];

const MEDIA_SPECS: MediaSpec[] = [
  ['logo-dark', 1080, 1080, 'Brand', ['logo', 'brand'], 'Slotly logo on a dark background'],
  ['logo-light', 1080, 1080, 'Brand', ['logo', 'brand'], 'Slotly logo on a light background'],
  ['brand-pattern', 1200, 628, 'Brand', ['brand', 'pattern'], ''],
  ['colour-palette', 1080, 1350, 'Brand', ['brand', 'carousel'], 'Our five brand colours as swatches'],
  ['feature-drop-hero', 1920, 1080, 'Product launches', ['hero', 'launch'], 'Calendar with a post being dragged'],
  ['scheduler-screenshot', 1200, 628, 'Product launches', ['launch', 'screenshot'], 'The week view of the scheduler'],
  ['calendar-view', 1080, 1350, 'Product launches', ['screenshot'], ''],
  ['launch-teaser', 1080, 1920, 'Product launches', ['launch', 'reel'], '', true],
  ['demo-reel', 1920, 1080, 'Product launches', ['demo', 'reel'], '', true],
  ['team-offsite', 1080, 1350, 'Team', ['people', 'behind-the-scenes'], 'The team on a hillside at the offsite'],
  ['ben-portrait', 1080, 1080, 'Team', ['people', 'portrait'], 'Portrait of Ben'],
  ['cam-portrait', 1080, 1080, 'Team', ['people', 'portrait'], ''],
  ['studio-desk', 1920, 1080, 'Team', ['behind-the-scenes'], ''],
  ['coffee-corner', 1080, 1080, 'Team', ['behind-the-scenes'], 'A coffee machine and a row of mugs'],
  ['webinar-cover', 1200, 628, 'Events', ['webinar', 'launch'], 'Title card for the planning webinar'],
  ['webinar-speaker', 1080, 1350, 'Events', ['webinar', 'people'], 'Speaker presenting to the camera'],
  ['conference-booth', 1920, 1080, 'Events', ['events'], ''],
  ['conference-clip', 1080, 1920, 'Events', ['events', 'reel'], '', true],
  ['quote-card-1', 1080, 1080, 'Unsorted', ['quote'], 'Quote: consistency beats intensity'],
  ['quote-card-2', 1080, 1080, 'Unsorted', ['quote'], ''],
  ['carousel-slide-1', 1080, 1350, 'Unsorted', ['carousel'], 'Slide one: the problem'],
  ['carousel-slide-2', 1080, 1350, 'Unsorted', ['carousel'], 'Slide two: the fix'],
  ['carousel-slide-3', 1080, 1350, 'Unsorted', ['carousel'], ''],
];

/** A coloured placeholder, so the demo needs no image files or network. */
function placeholder(name: string, w: number, h: number, hue: number, video: boolean): string {
  const size = Math.round(Math.min(w, h) / 14);
  const play = video
    ? `<circle cx='${w / 2}' cy='${h / 2}' r='${Math.min(w, h) / 9}' fill='rgba(255,255,255,.9)'/><path d='M${w / 2 - size} ${h / 2 - size * 1.2}L${w / 2 + size * 1.4} ${h / 2}L${w / 2 - size} ${h / 2 + size * 1.2}Z' fill='hsl(${hue} 55% 30%)'/>`
    : '';
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' width='${w}' height='${h}'>` +
    `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${hue} 60% 38%)'/>` +
    `<stop offset='1' stop-color='hsl(${(hue + 40) % 360} 65% 22%)'/></linearGradient></defs>` +
    `<rect width='${w}' height='${h}' fill='url(#g)'/>${play}` +
    `<text x='50%' y='${h - size * 1.6}' text-anchor='middle' font-family='Inter,Arial,sans-serif' font-size='${size}' fill='white' opacity='.92'>${name}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function makeMedia(now = new Date()): MediaAsset[] {
  return MEDIA_SPECS.map(([name, width, height, folder, tags, alt, video], i) => {
    const poster = placeholder(name, width, height, (i * 47) % 360, video === true);
    return {
      id: `media_${i + 1}`,
      name,
      url: poster,
      thumbnailUrl: video ? poster : undefined,
      type: video ? 'video' : 'image',
      width,
      height,
      altText: alt || undefined,
      folder,
      tags,
      usageCount: 0,
      createdAt: new Date(now.getTime() - (i * 31 + 5) * 3_600_000).toISOString(),
    };
  });
}

/** Gives some of the seeded posts a picture, so usage counts mean something. */
export function attachMedia(posts: Post[], media: MediaAsset[]): void {
  if (media.length === 0) return;
  posts.forEach((post, i) => {
    if (i % 3 !== 0) return;
    const first = media[(i * 5) % media.length] as MediaAsset;
    post.mediaIds = [first.id];
    if (i % 9 === 0) {
      const second = media[(i * 5 + 7) % media.length] as MediaAsset;
      if (second.id !== first.id) post.mediaIds.push(second.id);
    }
  });
}

const REVIEW_NOTES = [
  'Can we soften the opening line? It reads a bit salesy.',
  'Love it. Please double-check the link before this goes out.',
  'Is the hashtag set final? We agreed on three max.',
  'Can we add alt text to the image first?',
];
const REPLIES = ['Good catch, updating now.', 'Done, take another look when you can.', 'Will fix after lunch.'];

/** A few review conversations so the comment thread isn't empty on first load. */
export function makeComments(posts: Post[], now = new Date()): Comment[] {
  const rand = mulberry32(99);
  const comments: Comment[] = [];
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();

  for (const post of posts) {
    if (post.status === 'needs_approval' && rand() < 0.6) {
      comments.push({
        id: `c_${post.id}_1`,
        postId: post.id,
        authorId: 'u_cam',
        body: REVIEW_NOTES[Math.floor(rand() * REVIEW_NOTES.length)] as string,
        kind: 'comment',
        createdAt: ago(1 + rand() * 20),
      });
      if (rand() < 0.5) {
        comments.push({
          id: `c_${post.id}_2`,
          postId: post.id,
          authorId: post.authorId,
          body: REPLIES[Math.floor(rand() * REPLIES.length)] as string,
          kind: 'comment',
          createdAt: ago(rand() * 1),
        });
      }
    }
    if (post.status === 'approved' && post.approverId) {
      comments.push({
        id: `c_${post.id}_ok`,
        postId: post.id,
        authorId: post.approverId,
        body: '',
        kind: 'approved',
        createdAt: ago(2 + rand() * 40),
      });
    }
  }
  return comments;
}

// ---- Analytics ---------------------------------------------------------------

interface ChannelProfile {
  /** Typical daily reach at the start of the history. */
  reach: number;
  followers: number;
  /** Followers gained per day, on average. */
  gain: number;
  /** Engagements per impression. */
  rate: number;
  /** Clicks per impression. */
  ctr: number;
}

const PROFILES: Record<string, ChannelProfile> = {
  ch_ig: { reach: 2400, followers: 8200, gain: 14, rate: 0.058, ctr: 0.006 },
  ch_li: { reach: 1100, followers: 3100, gain: 7, rate: 0.041, ctr: 0.014 },
  ch_x: { reach: 1500, followers: 5400, gain: 4, rate: 0.026, ctr: 0.009 },
  ch_tt: { reach: 2000, followers: 2600, gain: 9, rate: 0.07, ctr: 0.003 },
  ch_fb: { reach: 600, followers: 4100, gain: 1, rate: 0.019, ctr: 0.007 },
};

/** Weekday (Monday = 0) and hour make some slots better than others. */
function slotFactor(weekday: number, hour: number): number {
  const weekdayMorning = weekday < 5 && (hour === 8 || hour === 9);
  const lunch = weekday < 5 && (hour === 12 || hour === 13);
  const evening = hour === 18 || hour === 19;
  const weekendMorning = weekday >= 5 && hour >= 9 && hour <= 11;
  if (weekdayMorning) return 1.35;
  if (evening) return 1.25;
  if (lunch) return 1.1;
  if (weekendMorning) return 1.05;
  return hour < 7 || hour > 21 ? 0.6 : 0.85;
}

const WEEKDAY_REACH = [1.0, 1.1, 1.1, 1.05, 0.95, 0.75, 0.8]; // Monday first

/**
 * About six months of account numbers and post results. Older published posts are added to
 * `posts` (so the top-posts table has real captions and pictures to show); the returned
 * rows are what the analytics endpoints serve.
 */
export function makeAnalytics(
  posts: Post[],
  media: MediaAsset[],
  now = new Date(),
): { daily: DailyStat[]; metrics: Metric[] } {
  const rand = mulberry32(2024);
  const channels = makeChannels();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const authors = makeUsers().filter((u) => u.role !== 'viewer');
  const HISTORY_DAYS = 180;

  // Account-level days. TikTok stopped reporting when it needed reconnecting.
  const daily: DailyStat[] = [];
  for (const channel of channels) {
    const profile = PROFILES[channel.id] as ChannelProfile;
    const quietFrom = channel.health === 'needs_reconnect' ? 12 : 0;
    let followers = profile.followers;
    for (let ago = HISTORY_DAYS; ago >= 1; ago--) {
      followers += Math.round(profile.gain * (0.4 + rand() * 1.2));
      if (ago <= quietFrom) continue;
      const day = addDays(today, -ago);
      const weekday = (day.getDay() + 6) % 7;
      const trend = 1 + 0.003 * (HISTORY_DAYS - ago);
      const spike = channel.id === 'ch_ig' && ago >= 38 && ago <= 41 ? 1.7 : 1;
      const reach = Math.round(profile.reach * trend * (WEEKDAY_REACH[weekday] as number) * spike * (0.8 + rand() * 0.4));
      const impressions = Math.round(reach * (1.25 + rand() * 0.2));
      daily.push({
        date: format(day, 'yyyy-MM-dd'),
        channelId: channel.id,
        reach,
        impressions,
        engagements: Math.round(impressions * profile.rate * (0.8 + rand() * 0.4)),
        clicks: Math.round(impressions * profile.ctr * (0.7 + rand() * 0.6)),
        followers,
      });
    }
  }

  // Older published posts, so there is something to rank and a pattern by hour.
  const hours = [7, 8, 8, 9, 9, 10, 11, 12, 12, 13, 14, 15, 17, 18, 18, 19, 19, 20, 21];
  const channelPool = ['ch_ig', 'ch_ig', 'ch_li', 'ch_li', 'ch_x', 'ch_x', 'ch_x', 'ch_fb', 'ch_tt'];
  const stills = media.filter((m) => m.type === 'image').slice(0, 10);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T;
  for (let i = 0; i < 320; i++) {
    const when = addDays(today, -(11 + Math.floor(rand() * (HISTORY_DAYS - 10))));
    when.setHours(pick(hours), pick([0, 10, 20, 30, 45]), 0, 0);
    const first = pick(channelPool);
    const second = rand() < 0.3 ? pick(channelPool) : first;
    posts.push({
      id: `post_h_${i + 1}`,
      caption: pick(CAPTIONS),
      mediaIds: rand() < 0.5 && stills.length > 0 ? [(pick(stills) as MediaAsset).id] : [],
      channelIds: [...new Set([first, second])],
      variants: [],
      status: 'published',
      scheduledAt: when.toISOString(),
      authorId: pick(authors).id,
      createdAt: addDays(when, -3).toISOString(),
      updatedAt: addDays(when, -1).toISOString(),
    });
  }

  // Results for every published post, old and recent.
  const metrics: Metric[] = [];
  for (const post of posts) {
    if (post.status !== 'published' || !post.scheduledAt) continue;
    const when = new Date(post.scheduledAt);
    const factor = slotFactor((when.getDay() + 6) % 7, when.getHours());
    for (const channelId of post.channelIds) {
      const profile = PROFILES[channelId];
      if (!profile) continue;
      const impressions = Math.round(profile.reach * (0.35 + rand() * 1.1) * (rand() < 0.04 ? 3.5 : 1) * (0.7 + factor * 0.3));
      const engagements = impressions * profile.rate * factor * (0.6 + rand() * 0.8);
      metrics.push({
        postId: post.id,
        channelId,
        impressions,
        reach: Math.round(impressions / (1.2 + rand() * 0.2)),
        likes: Math.round(engagements * 0.74),
        comments: Math.round(engagements * 0.1),
        shares: Math.round(engagements * 0.16),
        clicks: Math.round(impressions * profile.ctr * (0.5 + rand())),
        date: when.toISOString(),
      });
    }
  }
  return { daily, metrics };
}
