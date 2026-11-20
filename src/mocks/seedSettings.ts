import { sentimentOf } from '@/lib/inbox';
import type { BrandKit, Billing, InboxItem, Invite, NotificationPrefs, Post } from '@/types/domain';

export function makeInvites(now = new Date()): Invite[] {
  return [
    {
      id: 'inv_1',
      email: 'priya@agency.example',
      role: 'editor',
      invitedAt: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
      invitedBy: 'u_ava',
    },
  ];
}

export function makeNotificationPrefs(): NotificationPrefs {
  return {
    rules: {
      post_published: { inApp: true, email: false },
      post_failed: { inApp: true, email: true },
      approval_requested: { inApp: true, email: true },
      changes_requested: { inApp: true, email: false },
      mention: { inApp: true, email: false },
    },
    digest: 'weekly',
  };
}

export function makeBrandKit(): BrandKit {
  return { colors: ['#5B5BD6', '#111827', '#F59E0B'], hashtags: ['#Slotly', '#SocialMediaTips', '#ContentCalendar'] };
}

export function makeBilling(now = new Date()): Omit<Billing, 'usage'> {
  const month = (back: number) => new Date(now.getFullYear(), now.getMonth() - back, 1).toISOString();
  return {
    plan: 'pro',
    invoices: [
      { id: 'in_3', date: month(0), amount: 2900, status: 'open' },
      { id: 'in_2', date: month(1), amount: 2900, status: 'paid' },
      { id: 'in_1', date: month(2), amount: 2900, status: 'paid' },
    ],
    paymentMethod: { brand: 'Visa', last4: '4242', expires: '08/28' },
  };
}

const INBOX_SEED: { channelId: string; kind: 'comment' | 'mention'; name: string; handle: string; body: string; hoursAgo: number; read: boolean }[] = [
  { channelId: 'ch_ig', kind: 'comment', name: 'Maya Lin', handle: '@maya.makes', body: 'Love this! Where can I get the template?', hoursAgo: 1, read: false },
  { channelId: 'ch_x', kind: 'mention', name: 'Tom Hale', handle: '@tomhale', body: 'Just tried @slotlyhq and the scheduling is brilliant, thanks for the great tool.', hoursAgo: 3, read: false },
  { channelId: 'ch_li', kind: 'comment', name: 'Jordan Wells', handle: 'jordan-wells', body: 'The export seems broken for me, it never finishes. Is anyone looking at this?', hoursAgo: 5, read: false },
  { channelId: 'ch_ig', kind: 'comment', name: 'Sam Ortiz', handle: '@samortiz', body: 'Do you support carousels with video?', hoursAgo: 9, read: true },
  { channelId: 'ch_fb', kind: 'comment', name: 'Priya Nair', handle: 'priya.nair', body: 'Great post. Sharing with my team.', hoursAgo: 14, read: true },
  { channelId: 'ch_x', kind: 'mention', name: 'Dev Patel', handle: '@devpatel', body: 'Anyone compared @slotlyhq with other schedulers? The pricing is confusing.', hoursAgo: 20, read: false },
  { channelId: 'ch_li', kind: 'mention', name: 'Elena Rossi', handle: 'elena-rossi', body: 'Slotly is on our shortlist this quarter.', hoursAgo: 30, read: true },
  { channelId: 'ch_fb', kind: 'comment', name: 'Chris Bell', handle: 'chris.bell', body: 'Why was my post not published? It said failed.', hoursAgo: 50, read: false },
];

/** Comments are tied to the nth published post so the thread has something to point at. */
export function makeInbox(posts: Post[], now = new Date()): InboxItem[] {
  const published = posts.filter((p) => p.status === 'published' && p.caption);
  return INBOX_SEED.map((s, i) => {
    const post = s.kind === 'comment' ? published.find((p) => p.channelIds.includes(s.channelId)) ?? published[i] : undefined;
    return {
      id: `in_${i + 1}`,
      channelId: s.channelId,
      kind: s.kind,
      authorName: s.name,
      authorHandle: s.handle,
      body: s.body,
      postId: post?.id,
      postCaption: post?.caption.slice(0, 120),
      createdAt: new Date(now.getTime() - s.hoursAgo * 3_600_000).toISOString(),
      sentiment: sentimentOf(s.body),
      read: s.read,
      resolved: false,
      replies: [],
    };
  });
}
