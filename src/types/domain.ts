import { z } from 'zod';

export const platformSchema = z.enum([
  'instagram',
  'facebook',
  'linkedin',
  'x',
  'tiktok',
  'threads',
  'pinterest',
  'youtube',
  'bluesky',
]);
export type Platform = z.infer<typeof platformSchema>;

export const postStatusSchema = z.enum([
  'draft',
  'needs_approval',
  'approved',
  'scheduled',
  'publishing',
  'published',
  'failed',
]);
export type PostStatus = z.infer<typeof postStatusSchema>;

export const roleSchema = z.enum(['owner', 'admin', 'editor', 'approver', 'viewer']);
export type Role = z.infer<typeof roleSchema>;

export const channelSchema = z.object({
  id: z.string(),
  platform: platformSchema,
  name: z.string(),
  handle: z.string(),
  health: z.enum(['connected', 'needs_reconnect']),
  timezone: z.string(),
  avatarUrl: z.string().optional(),
});
export type Channel = z.infer<typeof channelSchema>;

export const mediaAssetSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  /** A still to show in grids. Videos without one show their first frame. */
  thumbnailUrl: z.string().optional(),
  type: z.enum(['image', 'video']),
  width: z.number(),
  height: z.number(),
  altText: z.string().optional(),
  /** A single folder, like a drive; tags cover the cross-cutting cases. */
  folder: z.string(),
  tags: z.array(z.string()),
  /** How many posts use it. The server works this out; clients never set it. */
  usageCount: z.number(),
  createdAt: z.string(),
});
export type MediaAsset = z.infer<typeof mediaAssetSchema>;

/** Per-platform override of the shared caption/media. */
export const postVariantSchema = z.object({
  channelId: z.string(),
  caption: z.string().optional(),
  mediaIds: z.array(z.string()).optional(),
  firstComment: z.string().optional(),
});
export type PostVariant = z.infer<typeof postVariantSchema>;

export const postSchema = z.object({
  id: z.string(),
  caption: z.string(),
  mediaIds: z.array(z.string()),
  channelIds: z.array(z.string()),
  variants: z.array(postVariantSchema),
  status: postStatusSchema,
  /** ISO 8601, always UTC. Render in the user's selected timezone. */
  scheduledAt: z.string().optional(),
  queueSlotId: z.string().optional(),
  authorId: z.string(),
  /** Who approved it (set when the status becomes `approved`). */
  approverId: z.string().optional(),
  /** When review was requested; drives the "waiting for N days" label. */
  submittedAt: z.string().optional(),
  failureReason: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Post = z.infer<typeof postSchema>;

export const queueSlotSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  weekday: z.number().int().min(0).max(6),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  paused: z.boolean(),
});
export type QueueSlot = z.infer<typeof queueSlotSchema>;

export const commentKindSchema = z.enum(['comment', 'changes_requested', 'approved']);
export type CommentKind = z.infer<typeof commentKindSchema>;

/** A thread entry. Review decisions are logged in the same thread as plain comments. */
export const commentSchema = z.object({
  id: z.string(),
  postId: z.string(),
  authorId: z.string(),
  body: z.string(),
  kind: commentKindSchema,
  createdAt: z.string(),
});
export type Comment = z.infer<typeof commentSchema>;

export const metricSchema = z.object({
  postId: z.string(),
  channelId: z.string(),
  reach: z.number(),
  impressions: z.number(),
  likes: z.number(),
  comments: z.number(),
  shares: z.number(),
  clicks: z.number(),
  date: z.string(),
});
export type Metric = z.infer<typeof metricSchema>;

/** One channel's account-level numbers for one day. `followers` is the running total at day's end. */
export const dailyStatSchema = z.object({
  /** Local calendar day, yyyy-MM-dd. */
  date: z.string(),
  channelId: z.string(),
  reach: z.number(),
  impressions: z.number(),
  /** Likes, comments and shares. Clicks are counted separately. */
  engagements: z.number(),
  clicks: z.number(),
  followers: z.number(),
});
export type DailyStat = z.infer<typeof dailyStatSchema>;

export const analyticsSummarySchema = z.object({
  rows: z.array(dailyStatSchema),
  /** The same-length period just before, for "vs previous period". */
  previousRows: z.array(dailyStatSchema),
});
export type AnalyticsSummary = z.infer<typeof analyticsSummarySchema>;

/** How one published post did on one channel, with enough of the post to show it. */
export const postPerformanceSchema = z.object({
  postId: z.string(),
  channelId: z.string(),
  caption: z.string(),
  publishedAt: z.string(),
  thumbnailUrl: z.string().optional(),
  reach: z.number(),
  impressions: z.number(),
  likes: z.number(),
  comments: z.number(),
  shares: z.number(),
  clicks: z.number(),
});
export type PostPerformance = z.infer<typeof postPerformanceSchema>;

/** Engagement rate for posts published in one weekday + hour slot. `day` 0 is Monday. */
export const heatCellSchema = z.object({
  day: z.number().int().min(0).max(6),
  hour: z.number().int().min(0).max(23),
  posts: z.number(),
  rate: z.number(),
});
export type HeatCell = z.infer<typeof heatCellSchema>;

export const heatmapSchema = z.object({ cells: z.array(heatCellSchema), posts: z.number() });
export type Heatmap = z.infer<typeof heatmapSchema>;

export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().optional(),
  role: roleSchema,
});
export type User = z.infer<typeof userSchema>;

/** Someone asked to join who hasn't accepted yet. They take a seat from the moment they're invited. */
export const inviteSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: roleSchema,
  invitedAt: z.string(),
  invitedBy: z.string(),
});
export type Invite = z.infer<typeof inviteSchema>;

// ---- Notifications --------------------------------------------------------------

export const notificationEventSchema = z.enum([
  'post_published',
  'post_failed',
  'approval_requested',
  'changes_requested',
  'mention',
]);
export type NotificationEvent = z.infer<typeof notificationEventSchema>;

export const notificationRuleSchema = z.object({ inApp: z.boolean(), email: z.boolean() });
export type NotificationRule = z.infer<typeof notificationRuleSchema>;

export const notificationPrefsSchema = z.object({
  rules: z.record(notificationEventSchema, notificationRuleSchema),
  digest: z.enum(['off', 'daily', 'weekly']),
});
export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;

// ---- Brand kit --------------------------------------------------------------------

export const brandKitSchema = z.object({
  /** `#RRGGBB`. The first is the primary colour. */
  colors: z.array(z.string()),
  /** A picture as a data URL, so it needs no file storage. */
  logoUrl: z.string().optional(),
  /** With the leading `#`. */
  hashtags: z.array(z.string()),
});
export type BrandKit = z.infer<typeof brandKitSchema>;

// ---- Billing ------------------------------------------------------------------------

export const planIdSchema = z.enum(['free', 'pro', 'business']);
export type PlanId = z.infer<typeof planIdSchema>;

export const billingSchema = z.object({
  plan: planIdSchema,
  usage: z.object({
    channels: z.number(),
    /** People plus pending invites. */
    seats: z.number(),
    /** Posts scheduled or published this calendar month. */
    posts: z.number(),
  }),
  invoices: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      /** Whole cents. */
      amount: z.number(),
      status: z.enum(['paid', 'open']),
    }),
  ),
  /** Only what is safe to show. The prototype never handles card numbers. */
  paymentMethod: z.object({ brand: z.string(), last4: z.string(), expires: z.string() }),
});
export type Billing = z.infer<typeof billingSchema>;

// ---- Inbox ----------------------------------------------------------------------------

export const sentimentSchema = z.enum(['positive', 'neutral', 'negative']);
export type Sentiment = z.infer<typeof sentimentSchema>;

export const inboxReplySchema = z.object({
  id: z.string(),
  authorId: z.string(),
  body: z.string(),
  createdAt: z.string(),
});
export type InboxReply = z.infer<typeof inboxReplySchema>;

/** A comment on one of our posts, or a mention of us elsewhere, with our replies to it. */
export const inboxItemSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  kind: z.enum(['comment', 'mention']),
  authorName: z.string(),
  authorHandle: z.string(),
  body: z.string(),
  /** The post a comment is on, with a snippet so the thread makes sense by itself. */
  postId: z.string().optional(),
  postCaption: z.string().optional(),
  createdAt: z.string(),
  sentiment: sentimentSchema,
  read: z.boolean(),
  resolved: z.boolean(),
  replies: z.array(inboxReplySchema),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;

// ---- Workspace -------------------------------------------------------------------------

export const workspaceSchema = z.object({
  /** Off shows the app as a brand-new account would see it. */
  sampleContent: z.boolean(),
});
export type Workspace = z.infer<typeof workspaceSchema>;
