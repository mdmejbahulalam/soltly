import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import express, { type Request, type Response } from 'express';
import {
  UPLOAD_DIR,
  addFolder,
  allMedia,
  allPosts,
  db,
  deleteMedia,
  deletePost,
  folders,
  getMedia,
  getPost,
  saveMedia,
  savePost,
  type MediaRow,
  type PostRow,
} from './db.js';
import { ignoreLocal, localPath, scanLocalMedia } from './localMedia.js';
import { createBulk, planBulk } from './bulk.js';

type Role = 'owner' | 'admin' | 'editor' | 'approver' | 'viewer';
type Action = 'create' | 'schedule' | 'review' | 'comment' | 'manage';

// The same table as src/lib/permissions.ts. There is no sign-in yet, so the role arrives in a
// header; that is fine while the server only listens on localhost, and must change before it doesn't.
const ALLOWED: Record<Action, Role[]> = {
  create: ['owner', 'admin', 'editor'],
  schedule: ['owner', 'admin', 'editor'],
  review: ['owner', 'admin', 'approver'],
  comment: ['owner', 'admin', 'editor', 'approver'],
  manage: ['owner', 'admin'],
};
const ROLES: Role[] = ['owner', 'admin', 'editor', 'approver', 'viewer'];

function who(req: Request): { id: string; role: Role } {
  const header = String(req.header('X-User-Role') ?? '');
  const role = (ROLES as string[]).includes(header) ? (header as Role) : 'viewer';
  return { id: String(req.header('X-User-Id') ?? 'unknown'), role };
}
const can = (role: Role, action: Action) => ALLOWED[action].includes(role);
const fail = (res: Response, status: number, message: string) => void res.status(status).json({ message });

const nowIso = () => new Date().toISOString();
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

function applyPatch(post: PostRow, patch: Record<string, unknown>): PostRow {
  const next: PostRow = { ...post, updatedAt: nowIso() };
  if (typeof patch.caption === 'string') next.caption = patch.caption;
  if (Array.isArray(patch.channelIds)) next.channelIds = patch.channelIds as string[];
  if (Array.isArray(patch.mediaIds)) next.mediaIds = patch.mediaIds as string[];
  if (Array.isArray(patch.variants)) next.variants = patch.variants as PostRow['variants'];
  if (typeof patch.status === 'string') {
    next.status = patch.status;
    if (patch.status !== 'needs_approval') next.submittedAt = undefined;
    else if (post.status !== 'needs_approval') next.submittedAt = nowIso();
  }
  if (patch.scheduledAt !== undefined) next.scheduledAt = (patch.scheduledAt as string | null) ?? undefined;
  if (patch.queueSlotId !== undefined) next.queueSlotId = (patch.queueSlotId as string | null) ?? undefined;
  if (patch.approverId !== undefined) next.approverId = (patch.approverId as string | null) ?? undefined;
  if (patch.submittedAt !== undefined) next.submittedAt = (patch.submittedAt as string | null) ?? undefined;
  // Putting a post back in the schedule clears an old failure.
  if (next.status !== 'failed' && next.status !== 'publishing') next.failureReason = undefined;
  return next;
}

const locked = (status: string) => status === 'publishing' || status === 'published';

export function apiRoutes(): express.Router {
  const r = express.Router();
  const json = express.json({ limit: '1mb' });

  // ---- Bulk import from a CSV file ----
  const csvBody = express.text({ type: '*/*', limit: '2mb' });
  r.get('/bulk/template', (_req, res) => {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="slotly-bulk-template.csv"');
    res.send('caption,channels,media,scheduled_at\r\n"Example caption with #hashtags","The Calm Chapter","The Calm Chapter/example-video","2026-12-01 09:00"\r\n"Text only post to two channels","Eleven Tube;Md Mejbahul Alam","",""\r\n');
  });
  r.post('/bulk/posts', csvBody, async (req, res) => {
    const user = who(req);
    if (!can(user.role, 'create')) return fail(res, 403, "Your role can't create posts.");
    try {
      const plan = await planBulk(typeof req.body === 'string' ? req.body : '');
      if (plan.problems.length) return fail(res, 400, plan.problems[0]);
      if (plan.rows.length > 500) return fail(res, 400, 'Import up to 500 posts at a time.');
      const created = req.query.dryRun === '1' ? 0 : createBulk(plan.rows, user.id);
      res.json({ created, rows: plan.rows });
    } catch (error) {
      console.error('Bulk import failed:', error instanceof Error ? error.message : error);
      fail(res, 502, 'Could not read the channels. Try again.');
    }
  });

  // ---- Posts ----
  r.get('/posts',(_req, res) => void res.json(allPosts()));

  r.post('/posts', json, (req, res) => {
    const user = who(req);
    if (!can(user.role, 'create')) return fail(res, 403, "Your role can't create posts.");
    const b = (req.body ?? {}) as Partial<PostRow>;
    const id = b.id && SAFE_ID.test(b.id) ? b.id : `post_${randomUUID()}`;
    const existing = getPost(id);
    if (existing) return void res.json(existing);
    const now = nowIso();
    const status = b.status ?? 'draft';
    const post: PostRow = {
      id,
      caption: b.caption ?? '',
      mediaIds: b.mediaIds ?? [],
      channelIds: b.channelIds ?? [],
      variants: b.variants ?? [],
      status,
      scheduledAt: b.scheduledAt,
      queueSlotId: b.queueSlotId,
      approverId: b.approverId,
      submittedAt: b.submittedAt ?? (status === 'needs_approval' ? now : undefined),
      authorId: b.authorId ?? user.id,
      createdAt: b.createdAt ?? now,
      updatedAt: now,
    };
    savePost(post);
    res.status(201).json(post);
  });

  r.patch('/posts/:id', json, (req, res) => {
    const user = who(req);
    if (!can(user.role, 'create') && !can(user.role, 'review')) return fail(res, 403, "View-only access: you can't change posts.");
    const existing = getPost(String(req.params.id));
    if (!existing) return fail(res, 404, 'Post not found.');
    const patch = (req.body ?? {}) as Record<string, unknown>;
    if (patch.status === 'approved' && existing.status !== 'approved' && !can(user.role, 'review')) {
      return fail(res, 403, 'Only approvers and admins can approve posts.');
    }
    // The worker owns these two states. Nothing else may move a post in or out of them.
    if (locked(existing.status)) return fail(res, 409, existing.status === 'published' ? 'This post is already published.' : 'This post is publishing right now.');
    if (patch.status === 'publishing' || patch.status === 'published') return fail(res, 403, 'Only the publisher sets that status.');
    if (patch.status === 'scheduled' && !can(user.role, 'schedule')) return fail(res, 403, "Your role can't schedule posts.");
    const updated = applyPatch(existing, patch);
    savePost(updated);
    res.json(updated);
  });

  r.delete('/posts/:id', (req, res) => {
    if (!can(who(req).role, 'create')) return fail(res, 403, "Your role can't delete posts.");
    const existing = getPost(String(req.params.id));
    if (!existing) return fail(res, 404, 'Post not found.');
    if (existing.status === 'publishing') return fail(res, 409, 'This post is publishing right now.');
    deletePost(existing.id);
    res.json({ ok: true });
  });

  r.patch('/posts/:id/schedule', json, (req, res) => {
    const user = who(req);
    if (!can(user.role, 'schedule')) return fail(res, 403, "Your role can't schedule posts.");
    const post = getPost(String(req.params.id));
    if (!post) return fail(res, 404, 'Post not found.');
    if (locked(post.status)) return fail(res, 409, "Published posts can't be rescheduled");
    const { scheduledAt, status, queueSlotId } = (req.body ?? {}) as { scheduledAt?: string; status?: string; queueSlotId?: string | null };
    if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) return fail(res, 400, 'Choose a valid time.');
    post.scheduledAt = scheduledAt;
    post.status = status ?? (post.status === 'draft' || post.status === 'failed' ? 'scheduled' : post.status);
    if (post.status === 'publishing' || post.status === 'published') return fail(res, 403, 'Only the publisher sets that status.');
    post.queueSlotId = queueSlotId ?? undefined;
    post.failureReason = undefined;
    post.updatedAt = nowIso();
    savePost(post);
    res.json(post);
  });

  // ---- Review ----
  const review = (req: Request, res: Response): { post: PostRow; userId: string } | null => {
    const user = who(req);
    const post = getPost(String(req.params.id));
    if (!post) {
      fail(res, 404, 'Post not found.');
      return null;
    }
    if (!can(user.role, 'review')) {
      fail(res, 403, 'Only approvers and admins can approve or request changes.');
      return null;
    }
    if (post.authorId === user.id && user.role !== 'owner') {
      fail(res, 403, 'You wrote this post, so someone else needs to review it.');
      return null;
    }
    if (post.status !== 'needs_approval') {
      fail(res, 409, "This post isn't waiting for approval.");
      return null;
    }
    return { post, userId: user.id };
  };
  const log = (postId: string, authorId: string, kind: string, body: string) => {
    const comment = { id: `comment_${randomUUID()}`, postId, authorId, body, kind, createdAt: nowIso() };
    db.prepare('INSERT INTO comments (id, post_id, body) VALUES (?, ?, ?)').run(comment.id, postId, JSON.stringify(comment));
    return comment;
  };

  r.post('/posts/:id/approve', (req, res) => {
    const found = review(req, res);
    if (!found) return;
    const updated = applyPatch(found.post, { status: 'approved', approverId: found.userId });
    savePost(updated);
    log(updated.id, found.userId, 'approved', '');
    res.json(updated);
  });

  r.post('/posts/:id/request-changes', json, (req, res) => {
    const found = review(req, res);
    if (!found) return;
    const note = String((req.body as { note?: unknown } | undefined)?.note ?? '').trim();
    if (!note) return fail(res, 400, 'Say what needs to change.');
    const updated = applyPatch(found.post, { status: 'draft' });
    savePost(updated);
    log(updated.id, found.userId, 'changes_requested', note);
    res.json(updated);
  });

  r.get('/comments', (_req, res) => {
    res.json(db.prepare('SELECT body FROM comments').all().map((row) => JSON.parse(String(row.body))));
  });

  r.post('/posts/:id/comments', json, (req, res) => {
    const user = who(req);
    if (!can(user.role, 'comment')) return fail(res, 403, "View-only access: you can't comment.");
    if (!getPost(String(req.params.id))) return fail(res, 404, 'Post not found.');
    const body = String((req.body as { body?: unknown } | undefined)?.body ?? '').trim();
    if (!body) return fail(res, 400, 'Write something first.');
    res.status(201).json(log(String(req.params.id), user.id, 'comment', body));
  });

  // ---- Uploads: the raw file goes in, a URL comes out. Media records are separate (below). ----
  r.post('/uploads', express.raw({ type: () => true, limit: '512mb' }), async (req, res) => {
    if (!can(who(req).role, 'create')) return fail(res, 403, "Your role can't upload media.");
    const body = req.body as Buffer | undefined;
    if (!Buffer.isBuffer(body) || body.length === 0) return fail(res, 400, 'No file was sent.');
    const mime = String(req.header('Content-Type') ?? '');
    if ((!mime.startsWith('image/') && !mime.startsWith('video/')) || mime.includes('svg')) return fail(res, 400, 'Only photos and videos can be uploaded.');
    const id = randomUUID();
    await writeFile(join(UPLOAD_DIR, id), body);
    await writeFile(join(UPLOAD_DIR, `${id}.type`), mime);
    res.status(201).json({ url: `/api/uploads/${id}` });
  });

  r.get('/uploads/:id', (req, res) => {
    const id = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/.test(id) || !existsSync(join(UPLOAD_DIR, id))) return fail(res, 404, 'File not found.');
    res.setHeader("X-Content-Type-Options", "nosniff");
    // sendFile handles Range requests, which video playback needs.
    res.sendFile(join(UPLOAD_DIR, id), { headers: { 'Content-Type': uploadType(id) } });
  });

  // ---- Media ----
  r.get('/media', (_req, res) => {
    scanLocalMedia();
    res.json(allMedia());
  });

  r.get('/local/:id', (req, res) => {
    const file = localPath(String(req.params.id));
    if (!file) return fail(res, 404, 'File not found.');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(file);
  });
  r.get('/media-folders', (_req, res) => void res.json(folders()));

  r.post('/media-folders', json, (req, res) => {
    if (!can(who(req).role, 'create')) return fail(res, 403, "Your role can't create folders.");
    const clean = String((req.body as { name?: unknown } | undefined)?.name ?? '').trim();
    if (!clean) return fail(res, 400, 'Give the folder a name.');
    if (folders().some((f) => f.toLowerCase() === clean.toLowerCase())) return fail(res, 409, 'A folder with that name already exists.');
    addFolder(clean);
    res.status(201).json(clean);
  });

  r.post('/media', json, (req, res) => {
    if (!can(who(req).role, 'create')) return fail(res, 403, "Your role can't upload media.");
    const b = (req.body ?? {}) as Partial<MediaRow>;
    if (!b.url || !b.name || !b.type) return fail(res, 400, 'A name, type and file are required.');
    if (b.id && getMedia(b.id)) return void res.json(getMedia(b.id));
    // Only files this server stored may be published. A blob: or external URL can't be.
    if (!b.url.startsWith('/api/uploads/') && !/^https?:\/\//.test(b.url)) return fail(res, 400, 'Upload the file first.');
    const folder = b.folder?.trim() || 'Unsorted';
    addFolder(folder);
    const asset: MediaRow = {
      id: b.id && SAFE_ID.test(b.id) ? b.id : `media_${randomUUID()}`,
      name: b.name,
      url: b.url,
      thumbnailUrl: b.thumbnailUrl,
      type: b.type,
      width: b.width ?? 0,
      height: b.height ?? 0,
      altText: b.altText || undefined,
      folder,
      tags: b.tags ?? [],
      usageCount: 0,
      createdAt: b.createdAt ?? nowIso(),
    };
    saveMedia(asset);
    res.status(201).json(getMedia(asset.id));
  });

  r.patch('/media/:id', json, (req, res) => {
    if (!can(who(req).role, 'create')) return fail(res, 403, "Your role can't edit media.");
    const asset = getMedia(String(req.params.id));
    if (!asset) return fail(res, 404, 'Media not found.');
    const p = (req.body ?? {}) as { name?: string; altText?: string | null; folder?: string; tags?: string[] };
    if (p.name !== undefined) asset.name = p.name.trim() || asset.name;
    if (p.altText !== undefined) asset.altText = p.altText?.trim() || undefined;
    if (p.folder !== undefined) asset.folder = p.folder;
    if (p.tags !== undefined) asset.tags = p.tags;
    addFolder(asset.folder);
    saveMedia(asset);
    res.json(getMedia(asset.id));
  });

  r.delete('/media/:id', async (req, res) => {
    if (!can(who(req).role, 'create')) return fail(res, 403, "Your role can't delete media.");
    const asset = getMedia(String(req.params.id));
    if (!asset) return fail(res, 404, 'Media not found.');
    if (asset.usageCount > 0) {
      return fail(res, 409, `Used in ${asset.usageCount} ${asset.usageCount === 1 ? 'post' : 'posts'}. Remove it from them first.`);
    }
    deleteMedia(asset.id);
    // Removing a PC file from the library never touches the file itself.
    if (asset.id.startsWith('local_')) ignoreLocal(asset.id);
    const file = asset.url.startsWith('/api/uploads/') ? asset.url.slice('/api/uploads/'.length) : '';
    if (/^[0-9a-f-]{36}$/.test(file)) {
      await unlink(join(UPLOAD_DIR, file)).catch(() => undefined);
      await unlink(join(UPLOAD_DIR, `${file}.type`)).catch(() => undefined);
    }
    res.json({ ok: true });
  });

  return r;
}

function uploadType(id: string): string {
  try {
    return readFileSync(join(UPLOAD_DIR, `${id}.type`), 'utf8');
  } catch {
    return 'application/octet-stream';
  }
}
