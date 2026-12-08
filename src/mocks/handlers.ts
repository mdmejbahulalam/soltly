import { delay, http, HttpResponse, passthrough } from 'msw';
import { REAL_ANALYTICS, REAL_CHANNELS, REAL_POSTS } from '@/lib/realChannels';
import { can, canChangePosts, reviewDecision } from '@/lib/permissions';
import { buildHeatmap, dayKey, inRange, isValidRange, previousRange, type DateRange } from '@/lib/analytics';
import { applyMediaPatch, type MediaPatch } from '@/lib/media';
import { applyPatch, type PostPatch } from '@/lib/posts';
import type { QueueAssignment } from '@/lib/queue';
import { canReschedule, statusAfterReschedule } from '@/lib/reschedule';
import { applyInboxPatch, type InboxPatch } from '@/lib/inbox';
import { isEmail, removeDecision, roleChangeDecision } from '@/lib/team';
import { PLANS, downgradeBlockers, hasRoom } from '@/lib/billing';
import { normalizeHex, normalizeHashtag } from '@/lib/brand';
import { platformSchema, roleSchema } from '@/types/domain';
import type {
  BrandKit,
  Channel,
  Comment,
  CommentKind,
  InboxItem,
  Invite,
  MediaAsset,
  NotificationPrefs,
  PlanId,
  Post,
  PostPerformance,
  PostStatus,
  QueueSlot,
  User,
} from '@/types/domain';
import { makeBilling, makeBrandKit, makeInbox, makeInvites, makeNotificationPrefs } from './seedSettings';
import {
  attachMedia,
  makeChannels,
  makeAnalytics,
  makeComments,
  makeMedia,
  makePosts,
  makeQueueSlots,
  makeUsers,
  MEDIA_FOLDERS,
} from './seed';

// In-memory "database". Resets on page reload.
const posts = makePosts();
const media = makeMedia();
attachMedia(posts, media);
// Adds older published posts to `posts`, so it runs before anything reads them.
const analytics = makeAnalytics(posts, media);
const db = {
  analytics,
  posts,
  channels: makeChannels(),
  users: makeUsers(),
  queueSlots: makeQueueSlots(),
  comments: makeComments(posts),
  media,
  folders: [...MEDIA_FOLDERS],
  inbox: [] as InboxItem[],
  invites: makeInvites(),
  prefs: makeNotificationPrefs(),
  brand: makeBrandKit(),
  billing: makeBilling(),
  workspace: { sampleContent: true },
};
db.inbox = makeInbox(db.posts);

/** What "sample content off" hides is parked here, so turning it back on restores it. */
let stash: { posts: Post[]; comments: Comment[]; media: MediaAsset[]; inbox: InboxItem[]; queueSlots: QueueSlot[] } | null = null;

function setSampleContent(on: boolean) {
  if (on === db.workspace.sampleContent) return;
  if (!on) {
    stash = { posts: db.posts, comments: db.comments, media: db.media, inbox: db.inbox, queueSlots: db.queueSlots };
    db.posts = [];
    db.comments = [];
    db.media = [];
    db.inbox = [];
    db.queueSlots = [];
  } else if (stash) {
    db.posts = [...stash.posts, ...db.posts];
    db.comments = [...stash.comments, ...db.comments];
    db.media = [...stash.media, ...db.media];
    db.inbox = [...stash.inbox, ...db.inbox];
    db.queueSlots = [...stash.queueSlots, ...db.queueSlots];
    stash = null;
  }
  db.workspace.sampleContent = on;
}

function usage() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return {
    channels: db.channels.length,
    seats: db.users.length + db.invites.length,
    posts: db.posts.filter(
      (p) => p.status !== 'draft' && p.scheduledAt && new Date(p.scheduledAt).getTime() >= monthStart,
    ).length,
  };
}

/** Dev switch for testing error states on reads: `window.__slotlyFailNextRead = true`. */
function failRead(): Response | null {
  const flags = globalThis as { __slotlyFailNextRead?: boolean };
  if (!flags.__slotlyFailNextRead) return null;
  flags.__slotlyFailNextRead = false;
  return HttpResponse.json({ message: "Couldn't load this right now." }, { status: 500 });
}

/** Usage is worked out from the posts, so it can never drift from what they actually contain. */
const withUsage = (asset: MediaAsset): MediaAsset => ({
  ...asset,
  usageCount: db.posts.filter((p) => p.mediaIds.includes(asset.id)).length,
});

const LATENCY_MS = 300;

/** Each result joined to its post, with a picture to show when the post had one. */
function performanceRows(): PostPerformance[] {
  const byId = new Map(db.posts.map((p) => [p.id, p]));
  const assets = new Map(db.media.map((m) => [m.id, m]));
  return db.analytics.metrics.flatMap((m) => {
    const post = byId.get(m.postId);
    if (!post) return [];
    const still = post.mediaIds
      .map((id) => assets.get(id))
      .find((a) => a !== undefined && (a.type === 'image' || a.thumbnailUrl));
    return [
      {
        postId: m.postId,
        channelId: m.channelId,
        caption: post.caption,
        publishedAt: m.date,
        thumbnailUrl: still ? (still.thumbnailUrl ?? still.url) : undefined,
        reach: m.reach,
        impressions: m.impressions,
        likes: m.likes,
        comments: m.comments,
        shares: m.shares,
        clicks: m.clicks,
      },
    ];
  });
}

function rangeFrom(request: Request): DateRange | null {
  const params = new URL(request.url).searchParams;
  const range = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
  return isValidRange(range) ? range : null;
}

const badRange = () => HttpResponse.json({ message: 'Pick a valid date range of up to a year.' }, { status: 400 });

/** Dev switch for testing rollback: run `window.__slotlyFailNext = true` in the console. */
function simulatedFailure(): Response | null {
  const flags = globalThis as { __slotlyFailNext?: boolean };
  if (!flags.__slotlyFailNext) return null;
  flags.__slotlyFailNext = false;
  return HttpResponse.json({ message: 'Simulated server error' }, { status: 500 });
}

const notFound = (what: string) => HttpResponse.json({ message: `${what} not found` }, { status: 404 });
const forbidden = (message: string) => HttpResponse.json({ message }, { status: 403 });

/** Who is asking. The client sends `X-User-Id`; with no sign-in yet, anything unknown is the first user. */
function currentUser(request: Request): User {
  const id = request.headers.get('X-User-Id');
  return db.users.find((u) => u.id === id) ?? (db.users[0] as User);
}

function logComment(postId: string, authorId: string, kind: CommentKind, body: string): Comment {
  const comment: Comment = {
    id: `c_${crypto.randomUUID()}`,
    postId,
    authorId,
    body,
    kind,
    createdAt: new Date().toISOString(),
  };
  db.comments.push(comment);
  return comment;
}

const mockHandlers = [
  // ---- Posts ----
  http.get('/api/posts', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.posts);
  }),

  http.post('/api/posts', async ({ request }) => {
    await delay(LATENCY_MS);
    const user = currentUser(request);
    if (!can(user.role, 'create')) return forbidden("Your role can't create posts.");
    const body = (await request.json()) as Partial<Post>;
    const now = new Date().toISOString();
    const status = body.status ?? 'draft';
    const post: Post = {
      id: body.id ?? `post_${crypto.randomUUID()}`,
      caption: body.caption ?? '',
      mediaIds: body.mediaIds ?? [],
      channelIds: body.channelIds ?? [],
      variants: body.variants ?? [],
      status,
      scheduledAt: body.scheduledAt,
      queueSlotId: body.queueSlotId,
      approverId: body.approverId,
      submittedAt: body.submittedAt ?? (status === 'needs_approval' ? now : undefined),
      failureReason: body.failureReason,
      authorId: body.authorId ?? user.id,
      createdAt: body.createdAt ?? now,
      updatedAt: now,
    };
    db.posts.push(post);
    return HttpResponse.json(post, { status: 201 });
  }),

  http.patch('/api/posts/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const user = currentUser(request);
    if (!canChangePosts(user.role)) return forbidden('View-only access: you can\'t change posts.');
    const patch = (await request.json()) as PostPatch;
    const index = db.posts.findIndex((p) => p.id === params.id);
    const existing = db.posts[index];
    if (!existing) return notFound('Post');
    // Approval can't be reached by a side door: PATCH may only set it for reviewers.
    if (patch.status === 'approved' && existing.status !== 'approved' && !can(user.role, 'review')) {
      return forbidden('Only approvers and admins can approve posts.');
    }
    const updated = applyPatch(existing, patch);
    db.posts[index] = updated;
    return HttpResponse.json(updated);
  }),

  http.delete('/api/posts/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'create')) return forbidden("Your role can't delete posts.");
    const before = db.posts.length;
    db.posts = db.posts.filter((p) => p.id !== params.id);
    if (db.posts.length === before) return notFound('Post');
    return HttpResponse.json({ ok: true });
  }),

  http.patch('/api/posts/:id/schedule', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const { scheduledAt, status, queueSlotId } = (await request.json()) as {
      scheduledAt: string;
      status?: PostStatus;
      queueSlotId?: string | null;
    };

    const failure = simulatedFailure();
    if (failure) return failure;

    const post = db.posts.find((p) => p.id === params.id);
    if (!post) return notFound('Post');
    if (!canReschedule(post.status)) {
      return HttpResponse.json({ message: "Published posts can't be rescheduled" }, { status: 409 });
    }
    post.scheduledAt = scheduledAt;
    post.status = status ?? statusAfterReschedule(post.status);
    // Moving a post by hand takes it out of its queue slot unless a slot is given.
    post.queueSlotId = queueSlotId ?? undefined;
    post.updatedAt = new Date().toISOString();
    return HttpResponse.json(post);
  }),

  // ---- Review ----
  http.post('/api/posts/:id/approve', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const user = currentUser(request);
    const index = db.posts.findIndex((p) => p.id === params.id);
    const post = db.posts[index];
    if (!post) return notFound('Post');
    const decision = reviewDecision(user.role, user.id, post);
    if (!decision.allowed) return forbidden(decision.reason);
    if (post.status !== 'needs_approval') {
      return HttpResponse.json({ message: "This post isn't waiting for approval." }, { status: 409 });
    }
    const updated = applyPatch(post, { status: 'approved', approverId: user.id });
    db.posts[index] = updated;
    logComment(post.id, user.id, 'approved', '');
    return HttpResponse.json(updated);
  }),

  http.post('/api/posts/:id/request-changes', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const user = currentUser(request);
    const index = db.posts.findIndex((p) => p.id === params.id);
    const post = db.posts[index];
    if (!post) return notFound('Post');
    const decision = reviewDecision(user.role, user.id, post);
    if (!decision.allowed) return forbidden(decision.reason);
    if (post.status !== 'needs_approval') {
      return HttpResponse.json({ message: "This post isn't waiting for approval." }, { status: 409 });
    }
    const { note } = (await request.json()) as { note?: string };
    if (!note?.trim()) return HttpResponse.json({ message: 'Say what needs to change.' }, { status: 400 });
    const updated = applyPatch(post, { status: 'draft' });
    db.posts[index] = updated;
    logComment(post.id, user.id, 'changes_requested', note.trim());
    return HttpResponse.json(updated);
  }),

  http.get('/api/comments', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.comments);
  }),

  http.post('/api/posts/:id/comments', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const user = currentUser(request);
    if (!can(user.role, 'comment')) return forbidden("View-only access: you can't comment.");
    if (!db.posts.some((p) => p.id === params.id)) return notFound('Post');
    const { body } = (await request.json()) as { body?: string };
    if (!body?.trim()) return HttpResponse.json({ message: 'Write something first.' }, { status: 400 });
    return HttpResponse.json(logComment(String(params.id), user.id, 'comment', body.trim()), { status: 201 });
  }),

  // ---- Analytics ----
  http.get('/api/analytics/summary', async ({ request }) => {
    await delay(LATENCY_MS);
    const range = rangeFrom(request);
    if (!range) return badRange();
    const before = previousRange(range);
    const daily = db.workspace.sampleContent ? db.analytics.daily : [];
    return HttpResponse.json({
      rows: daily.filter((r) => inRange(r.date, range)),
      previousRows: daily.filter((r) => inRange(r.date, before)),
    });
  }),

  http.get('/api/analytics/posts', async ({ request }) => {
    await delay(LATENCY_MS);
    const range = rangeFrom(request);
    if (!range) return badRange();
    return HttpResponse.json(performanceRows().filter((p) => inRange(dayKey(new Date(p.publishedAt)), range)));
  }),

  http.get('/api/analytics/heatmap', async ({ request }) => {
    await delay(LATENCY_MS);
    const ids = new URL(request.url).searchParams.get('channels')?.split(',').filter(Boolean) ?? [];
    const rows = performanceRows().filter((p) => ids.length === 0 || ids.includes(p.channelId));
    return HttpResponse.json({ cells: buildHeatmap(rows), posts: rows.length });
  }),

  // ---- Media ----
  http.get('/api/media', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.media.map(withUsage));
  }),

  http.get('/api/media-folders', async () => {
    await delay(LATENCY_MS);
    return HttpResponse.json(db.folders);
  }),

  http.post('/api/media-folders', async ({ request }) => {
    await delay(LATENCY_MS);
    if (!can(currentUser(request).role, 'create')) return forbidden("Your role can't create folders.");
    const { name } = (await request.json()) as { name?: string };
    const clean = name?.trim();
    if (!clean) return HttpResponse.json({ message: 'Give the folder a name.' }, { status: 400 });
    if (db.folders.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      return HttpResponse.json({ message: 'A folder with that name already exists.' }, { status: 409 });
    }
    db.folders.push(clean);
    return HttpResponse.json(clean, { status: 201 });
  }),

  http.post('/api/media', async ({ request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'create')) return forbidden("Your role can't upload media.");
    const body = (await request.json()) as Partial<MediaAsset>;
    if (!body.url || !body.name || !body.type) {
      return HttpResponse.json({ message: 'A name, type and file are required.' }, { status: 400 });
    }
    // Saving the same id twice returns what is already there, so retries and Undo are safe.
    const existing = db.media.find((m) => m.id === body.id);
    if (existing) return HttpResponse.json(withUsage(existing));
    const folder = body.folder?.trim() || 'Unsorted';
    if (!db.folders.includes(folder)) db.folders.push(folder);
    const asset: MediaAsset = {
      id: body.id ?? `media_${crypto.randomUUID()}`,
      name: body.name,
      url: body.url,
      thumbnailUrl: body.thumbnailUrl,
      type: body.type,
      width: body.width ?? 0,
      height: body.height ?? 0,
      altText: body.altText || undefined,
      folder,
      tags: body.tags ?? [],
      usageCount: 0,
      createdAt: body.createdAt ?? new Date().toISOString(),
    };
    db.media.push(asset);
    return HttpResponse.json(withUsage(asset), { status: 201 });
  }),

  http.patch('/api/media/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'create')) return forbidden("Your role can't edit media.");
    const asset = db.media.find((m) => m.id === params.id);
    if (!asset) return notFound('Media');
    const patch = (await request.json()) as MediaPatch;
    Object.assign(asset, applyMediaPatch(asset, patch));
    if (!db.folders.includes(asset.folder)) db.folders.push(asset.folder);
    return HttpResponse.json(withUsage(asset));
  }),

  http.delete('/api/media/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'create')) return forbidden("Your role can't delete media.");
    const asset = db.media.find((m) => m.id === params.id);
    if (!asset) return notFound('Media');
    const uses = withUsage(asset).usageCount;
    if (uses > 0) {
      return HttpResponse.json(
        { message: `Used in ${uses} ${uses === 1 ? 'post' : 'posts'}. Remove it from them first.` },
        { status: 409 },
      );
    }
    db.media = db.media.filter((m) => m.id !== params.id);
    return HttpResponse.json({ ok: true });
  }),

  // ---- Queue ----
  http.post('/api/queue/reorder', async ({ request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const { assignments } = (await request.json()) as { assignments: QueueAssignment[] };
    const updated: Post[] = [];
    for (const a of assignments) {
      const post = db.posts.find((p) => p.id === a.id);
      if (!post || !canReschedule(post.status)) continue;
      post.scheduledAt = a.scheduledAt;
      post.queueSlotId = a.queueSlotId;
      post.updatedAt = new Date().toISOString();
      updated.push(post);
    }
    return HttpResponse.json(updated);
  }),

  http.get('/api/queue-slots', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.queueSlots);
  }),

  http.post('/api/queue-slots', async ({ request }) => {
    await delay(LATENCY_MS);
    const body = (await request.json()) as Pick<QueueSlot, 'channelId' | 'weekday' | 'time'>;
    const duplicate = db.queueSlots.some(
      (s) => s.channelId === body.channelId && s.weekday === body.weekday && s.time === body.time,
    );
    if (duplicate) return HttpResponse.json({ message: 'That slot already exists' }, { status: 409 });
    const slot: QueueSlot = {
      id: `slot_${crypto.randomUUID()}`,
      channelId: body.channelId,
      weekday: body.weekday,
      time: body.time,
      paused: false,
    };
    db.queueSlots.push(slot);
    return HttpResponse.json(slot, { status: 201 });
  }),

  http.delete('/api/queue-slots/:id', async ({ params }) => {
    await delay(LATENCY_MS);
    db.queueSlots = db.queueSlots.filter((s) => s.id !== params.id);
    for (const post of db.posts) {
      if (post.queueSlotId === params.id) post.queueSlotId = undefined;
    }
    return HttpResponse.json({ ok: true });
  }),

  http.patch('/api/channels/:id/queue', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const { paused } = (await request.json()) as { paused: boolean };
    for (const slot of db.queueSlots) {
      if (slot.channelId === params.id) slot.paused = paused;
    }
    return HttpResponse.json(db.queueSlots.filter((s) => s.channelId === params.id));
  }),

  // ---- Reference data ----
  // With VITE_REAL_CHANNELS=true these three go to the real server (see server/) instead.
  http.get('/api/channels', async () => {
    if (REAL_CHANNELS) return passthrough();
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.channels);
  }),

  http.post('/api/channels', async ({ request }) => {
    if (REAL_CHANNELS) return passthrough();
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'manage')) return forbidden('Only admins and the owner can connect channels.');
    const body = (await request.json()) as { platform?: string; handle?: string };
    const platform = platformSchema.safeParse(body.platform);
    if (!platform.success) return HttpResponse.json({ message: 'Pick a platform to connect.' }, { status: 400 });
    if (!hasRoom(db.channels.length, PLANS[db.billing.plan].limits.channels)) {
      return HttpResponse.json(
        { message: `Your ${PLANS[db.billing.plan].label} plan allows ${PLANS[db.billing.plan].limits.channels} channels. Upgrade to connect more.` },
        { status: 402 },
      );
    }
    const handle = body.handle?.trim() || `@slotly_${platform.data}`;
    const channel: Channel = {
      id: `ch_${crypto.randomUUID().slice(0, 8)}`,
      platform: platform.data,
      name: 'Slotly',
      handle,
      health: 'connected',
      timezone: db.channels[0]?.timezone ?? 'UTC',
    };
    db.channels.push(channel);
    return HttpResponse.json(channel, { status: 201 });
  }),

  http.patch('/api/channels/:id', async ({ params, request }) => {
    if (REAL_CHANNELS) return passthrough();
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'manage')) return forbidden('Only admins and the owner can change channels.');
    const channel = db.channels.find((c) => c.id === params.id);
    if (!channel) return notFound('Channel');
    const { health } = (await request.json()) as { health?: Channel['health'] };
    if (health !== 'connected' && health !== 'needs_reconnect') {
      return HttpResponse.json({ message: 'Unknown channel state.' }, { status: 400 });
    }
    channel.health = health;
    return HttpResponse.json(channel);
  }),

  http.get('/api/users', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.users);
  }),

  // ---- Team ----
  http.get('/api/invites', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.invites);
  }),

  http.post('/api/invites', async ({ request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const user = currentUser(request);
    if (!can(user.role, 'manage')) return forbidden('Only admins and the owner can invite people.');
    const body = (await request.json()) as { email?: string; role?: string };
    const email = body.email?.trim().toLowerCase() ?? '';
    const role = roleSchema.safeParse(body.role);
    if (!isEmail(email)) return HttpResponse.json({ message: 'Enter a valid email address.' }, { status: 400 });
    if (!role.success || role.data === 'owner') return HttpResponse.json({ message: 'Pick a role.' }, { status: 400 });
    if (role.data === 'admin' && user.role !== 'owner') return forbidden('Only the owner can invite admins.');
    if (db.users.some((u) => u.email === email) || db.invites.some((i) => i.email === email)) {
      return HttpResponse.json({ message: 'That person is already on the team or invited.' }, { status: 409 });
    }
    if (!hasRoom(usage().seats, PLANS[db.billing.plan].limits.seats)) {
      return HttpResponse.json(
        { message: `Your ${PLANS[db.billing.plan].label} plan has no free seats. Upgrade to invite more people.` },
        { status: 402 },
      );
    }
    const invite: Invite = {
      id: `inv_${crypto.randomUUID().slice(0, 8)}`,
      email,
      role: role.data,
      invitedAt: new Date().toISOString(),
      invitedBy: user.id,
    };
    db.invites.push(invite);
    return HttpResponse.json(invite, { status: 201 });
  }),

  http.delete('/api/invites/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'manage')) return forbidden('Only admins and the owner can cancel invites.');
    const before = db.invites.length;
    db.invites = db.invites.filter((i) => i.id !== params.id);
    if (db.invites.length === before) return notFound('Invite');
    return HttpResponse.json({ ok: true });
  }),

  http.patch('/api/users/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const actor = currentUser(request);
    const target = db.users.find((u) => u.id === params.id);
    if (!target) return notFound('Person');
    const { role } = (await request.json()) as { role?: string };
    const next = roleSchema.safeParse(role);
    if (!next.success) return HttpResponse.json({ message: 'Pick a role.' }, { status: 400 });
    const decision = roleChangeDecision(actor, target, next.data);
    if (!decision.allowed) return forbidden(decision.reason);
    target.role = next.data;
    return HttpResponse.json(target);
  }),

  http.delete('/api/users/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const target = db.users.find((u) => u.id === params.id);
    if (!target) return notFound('Person');
    const decision = removeDecision(currentUser(request), target);
    if (!decision.allowed) return forbidden(decision.reason);
    db.users = db.users.filter((u) => u.id !== target.id);
    return HttpResponse.json({ ok: true });
  }),

  // ---- Notifications ----
  http.get('/api/notification-prefs', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.prefs);
  }),

  http.put('/api/notification-prefs', async ({ request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    db.prefs = (await request.json()) as NotificationPrefs;
    return HttpResponse.json(db.prefs);
  }),

  // ---- Brand kit ----
  http.get('/api/brand-kit', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.brand);
  }),

  http.put('/api/brand-kit', async ({ request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'manage')) return forbidden('Only admins and the owner can change the brand kit.');
    const body = (await request.json()) as BrandKit;
    const colors = body.colors.map(normalizeHex);
    if (colors.some((c) => c === null) || colors.length > 8) {
      return HttpResponse.json({ message: 'Colours must be valid hex codes (up to 8).' }, { status: 400 });
    }
    if (body.logoUrl && !body.logoUrl.startsWith('data:image/')) {
      return HttpResponse.json({ message: 'The logo must be an image.' }, { status: 400 });
    }
    db.brand = {
      colors: colors as string[],
      logoUrl: body.logoUrl || undefined,
      hashtags: body.hashtags.map(normalizeHashtag).filter(Boolean),
    };
    return HttpResponse.json(db.brand);
  }),

  // ---- Billing ----
  http.get('/api/billing', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json({ ...db.billing, usage: usage() });
  }),

  http.put('/api/billing/plan', async ({ request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    if (!can(currentUser(request).role, 'billing')) return forbidden('Only the owner can change the plan.');
    const { plan } = (await request.json()) as { plan?: PlanId };
    if (!plan || !(plan in PLANS)) return HttpResponse.json({ message: 'Unknown plan.' }, { status: 400 });
    const blockers = downgradeBlockers(usage(), plan);
    if (blockers.length > 0) {
      return HttpResponse.json({ message: `Can't move to ${PLANS[plan].label}: ${blockers.join('; ')}.` }, { status: 409 });
    }
    db.billing.plan = plan;
    return HttpResponse.json({ ...db.billing, usage: usage() });
  }),

  // ---- Inbox ----
  http.get('/api/inbox', async () => {
    await delay(LATENCY_MS);
    const failed = failRead();
    if (failed) return failed;
    return HttpResponse.json(db.inbox);
  }),

  http.patch('/api/inbox/:id', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const index = db.inbox.findIndex((i) => i.id === params.id);
    const item = db.inbox[index];
    if (!item) return notFound('Message');
    const patch = (await request.json()) as InboxPatch;
    if (patch.resolved !== undefined && !can(currentUser(request).role, 'comment')) {
      return forbidden("View-only access: you can't resolve messages.");
    }
    const updated = applyInboxPatch(item, patch);
    db.inbox[index] = updated;
    return HttpResponse.json(updated);
  }),

  http.post('/api/inbox/:id/replies', async ({ params, request }) => {
    await delay(LATENCY_MS);
    const failure = simulatedFailure();
    if (failure) return failure;
    const user = currentUser(request);
    if (!can(user.role, 'comment')) return forbidden("View-only access: you can't reply.");
    const index = db.inbox.findIndex((i) => i.id === params.id);
    const item = db.inbox[index];
    if (!item) return notFound('Message');
    const { body } = (await request.json()) as { body?: string };
    if (!body?.trim()) return HttpResponse.json({ message: 'Write something first.' }, { status: 400 });
    const reply = { id: `r_${crypto.randomUUID()}`, authorId: user.id, body: body.trim(), createdAt: new Date().toISOString() };
    db.inbox[index] = applyInboxPatch({ ...item, replies: [...item.replies, reply] }, { read: true });
    return HttpResponse.json(db.inbox[index]);
  }),

  // ---- Workspace ----
  http.get('/api/workspace', async () => {
    await delay(LATENCY_MS);
    return HttpResponse.json(db.workspace);
  }),

  http.put('/api/workspace', async ({ request }) => {
    await delay(LATENCY_MS);
    const { sampleContent } = (await request.json()) as { sampleContent?: boolean };
    setSampleContent(Boolean(sampleContent));
    return HttpResponse.json(db.workspace);
  }),
];

/** With VITE_REAL_POSTS=true these routes belong to the real server, so the mock steps aside. */
const realPostRoutes = /\/api\/(posts|comments|media|media-folders|uploads)(\/|\?|$)/;
const realAnalyticsRoutes = /\/api\/analytics\//;
export const handlers = [
  http.all(/\/api\/claude$/, () => passthrough()),
  ...(REAL_POSTS ? [http.all(realPostRoutes, () => passthrough())] : []),
  ...(REAL_ANALYTICS ? [http.all(realAnalyticsRoutes, () => passthrough())] : []),
  ...mockHandlers,
];
