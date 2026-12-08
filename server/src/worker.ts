import { copyFile, mkdir, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { composio, linkedinProfile, ownedAccount } from './composio.js';
import { config } from './config.js';
import { UPLOAD_DIR, db, getMedia, getPost, savePost, type PostRow } from './db.js';
import { splitChannelId } from './facebookPages.js';
import { platformForToolkit } from './platforms.js';
import { archivePosted, localPath } from './localMedia.js';
import { readFileSync } from 'node:fs';

const TICK_MS = 15_000;
const TMP_DIR = join(UPLOAD_DIR, '..', 'tmp');

const EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'video/x-msvideo': 'avi' };

interface Delivery {
  state: 'sending' | 'done' | 'failed';
  remote_id: string | null;
  remote_url: string | null;
  error: string | null;
}

const getDelivery = (postId: string, channelId: string): Delivery | undefined =>
  db.prepare('SELECT state, remote_id, remote_url, error FROM deliveries WHERE post_id = ? AND channel_id = ?').get(postId, channelId) as unknown as Delivery | undefined;

function setDelivery(postId: string, channelId: string, state: Delivery['state'], extra: { remoteId?: string; remoteUrl?: string; error?: string } = {}) {
  db.prepare(
    `INSERT INTO deliveries (post_id, channel_id, state, remote_id, remote_url, error, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(post_id, channel_id) DO UPDATE SET state = excluded.state, remote_id = excluded.remote_id,
       remote_url = excluded.remote_url, error = excluded.error, updated_at = excluded.updated_at`,
  ).run(postId, channelId, state, extra.remoteId ?? null, extra.remoteUrl ?? null, extra.error ?? null, new Date().toISOString());
}

/** Moves a due post from scheduled to publishing. Only one caller can win, so a post is never sent twice. */
function claim(id: string): PostRow | null {
  db.exec('BEGIN IMMEDIATE');
  try {
    const post = getPost(id);
    if (!post || post.status !== 'scheduled') {
      db.exec('ROLLBACK');
      return null;
    }
    const claimed = { ...post, status: 'publishing', updatedAt: new Date().toISOString() };
    savePost(claimed);
    db.exec('COMMIT');
    return claimed;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function finish(post: PostRow, status: 'published' | 'failed', failureReason?: string) {
  const latest = getPost(post.id) ?? post;
  savePost({ ...latest, status, failureReason, scheduledAt: latest.scheduledAt, updatedAt: new Date().toISOString() });
}

/** Platforms often answer with a JSON blob. Show the sentence inside it. */
function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const inner = (JSON.parse(raw) as { error?: { message?: unknown } }).error?.message;
    if (typeof inner === 'string') return inner.split('\n')[0].slice(0, 300);
  } catch {
    /* not JSON */
  }
  return raw.slice(0, 300);
}

function captionFor(post: PostRow, channelId: string): string {
  return post.variants.find((v) => v.channelId === channelId)?.caption ?? post.caption;
}
function mediaIdsFor(post: PostRow, channelId: string): string[] {
  return post.variants.find((v) => v.channelId === channelId)?.mediaIds ?? post.mediaIds;
}

async function publishToYouTube(post: PostRow, channelId: string): Promise<{ remoteId: string; remoteUrl: string }> {
  const media = mediaIdsFor(post, channelId)
    .map((id) => getMedia(id))
    .find((m) => m?.type === 'video');
  if (!media) throw new Error('YouTube needs a video. Add one to this post.');
  const local = media.id.startsWith('local_') ? localPath(media.id) : undefined;
  if (!local && !media.url.startsWith('/api/uploads/')) throw new Error('That video was not uploaded to Slotly, so it cannot be sent.');

  const fileId = local ? media.id : media.url.slice('/api/uploads/'.length);
  const mime = local ? (({ '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska' } as Record<string, string>)[extname(local).toLowerCase()] ?? 'video/mp4') : (() => {
    try {
      return readFileSync(join(UPLOAD_DIR, `${fileId}.type`), 'utf8');
    } catch {
      return 'video/mp4';
    }
  })();
  // Composio uploads from a path, and wants an extension to work out the type.
  await mkdir(TMP_DIR, { recursive: true });
  const tmp = join(TMP_DIR, `${fileId}.${EXT[mime] ?? 'mp4'}`);
  await copyFile(local ?? join(UPLOAD_DIR, fileId), tmp);

  const text = captionFor(post, channelId).trim();
  const title = (text.split('\n')[0] || media.name).slice(0, 100);
  try {
    // Stage the file with Composio first: its tool wants a { name, mimetype, s3key } descriptor, not a path.
    const staged = await composio.files.upload({ file: tmp, toolSlug: 'YOUTUBE_MULTIPART_UPLOAD_VIDEO', toolkitSlug: 'youtube' });
    const result = (await composio.tools.execute('YOUTUBE_MULTIPART_UPLOAD_VIDEO', {
      userId: config.workspaceUserId,
      connectedAccountId: channelId,
      dangerouslySkipVersionCheck: true,
      arguments: {
        title,
        description: text,
        categoryId: '22',
        privacyStatus: config.youtubePrivacy,
        videoFile: staged,
      },
    })) as { successful?: boolean; error?: string | null; data?: Record<string, unknown> };

    if (!result.successful) throw new Error(result.error || 'YouTube refused the upload.');
    const data = result.data ?? {};
    const body = (data.response_data ?? data) as Record<string, unknown>;
    const remoteId = String(body.id ?? (body.video as Record<string, unknown> | undefined)?.id ?? '');
    if (!remoteId) throw new Error('YouTube accepted the upload but did not say which video it is.');
    return { remoteId, remoteUrl: `https://www.youtube.com/watch?v=${remoteId}` };
  } finally {
    await rm(tmp, { force: true });
  }
}

const IMG_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };
const LOCAL_MIME: Record<string, string> = { '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };

/** Facebook Pages: text, photo or video, depending on what the post carries. */
async function publishToFacebook(post: PostRow, channelId: string): Promise<{ remoteId: string; remoteUrl: string }> {
  const { accountId, pageId } = splitChannelId(channelId);
  if (!pageId) throw new Error('Choose a Facebook Page for this account in Settings, then use that Page as the channel.');
  const text = captionFor(post, channelId).trim();
  const items = mediaIdsFor(post, channelId).map((id) => getMedia(id)).filter((m) => m !== undefined);
  const media = items.find((m) => m.type === 'video') ?? items.find((m) => m.type === 'image');
  if (!media && !text) throw new Error('Add some text or a photo or video to this post.');

  let tmp: string | undefined;
  try {
    let slug = 'FACEBOOK_CREATE_POST';
    let args: Record<string, unknown> = { page_id: pageId, message: text };
    if (media) {
      const local = media.id.startsWith('local_') ? localPath(media.id) : undefined;
      if (!local && !media.url.startsWith('/api/uploads/')) throw new Error('That file was not uploaded to Slotly, so it cannot be sent.');
      const fileId = local ? media.id : media.url.slice('/api/uploads/'.length);
      let mime = local ? (LOCAL_MIME[extname(local).toLowerCase()] ?? 'application/octet-stream') : 'application/octet-stream';
      if (!local) {
        try {
          mime = readFileSync(join(UPLOAD_DIR, `${fileId}.type`), 'utf8');
        } catch {
          mime = media.type === 'video' ? 'video/mp4' : 'image/jpeg';
        }
      }
      await mkdir(TMP_DIR, { recursive: true });
      tmp = join(TMP_DIR, `fb_${fileId}.${EXT[mime] ?? IMG_EXT[mime] ?? 'bin'}`);
      await copyFile(local ?? join(UPLOAD_DIR, fileId), tmp);
      const staged = await composio.files.upload({ file: tmp, toolSlug: media.type === 'video' ? 'FACEBOOK_CREATE_VIDEO_POST' : 'FACEBOOK_CREATE_PHOTO_POST', toolkitSlug: 'facebook' });
      if (media.type === 'video') {
        slug = 'FACEBOOK_CREATE_VIDEO_POST';
        args = { page_id: pageId, video: staged, title: (text.split('\n')[0] || media.name).slice(0, 100), description: text, published: true };
      } else {
        slug = 'FACEBOOK_CREATE_PHOTO_POST';
        args = { page_id: pageId, photo: staged, message: text, published: true };
      }
    }
    const result = (await composio.tools.execute(slug, {
      userId: config.workspaceUserId,
      connectedAccountId: accountId,
      dangerouslySkipVersionCheck: true,
      arguments: args,
    })) as { successful?: boolean; error?: string | null; data?: Record<string, unknown> };
    if (!result.successful) throw new Error(result.error || 'Facebook refused the post.');
    const data = result.data ?? {};
    const body = (data.response_data ?? data) as Record<string, unknown>;
    const remoteId = String(body.post_id ?? body.id ?? (body.video as Record<string, unknown> | undefined)?.id ?? '');
    if (!remoteId) throw new Error('Facebook accepted the post but did not say which one it is.');
    return { remoteId, remoteUrl: `https://www.facebook.com/${remoteId}` };
  } finally {
    if (tmp) await rm(tmp, { force: true });
  }
}

/** LinkedIn: a personal post with text and, optionally, one image. Video is not built yet. */
async function publishToLinkedIn(post: PostRow, channelId: string): Promise<{ remoteId: string; remoteUrl: string }> {
  const text = captionFor(post, channelId).trim();
  const items = mediaIdsFor(post, channelId).map((id) => getMedia(id)).filter((m) => m !== undefined);
  if (items.some((m) => m.type === 'video')) throw new Error('LinkedIn video posts are not built yet. Remove the video or post text and images only.');
  const image = items.find((m) => m.type === 'image');
  if (!image && !text) throw new Error('Add some text or an image to this post.');
  const me = await linkedinProfile(channelId);
  if (!me?.personId) throw new Error('Could not read the LinkedIn profile. Reconnect the account.');

  let tmp: string | undefined;
  try {
    const args: Record<string, unknown> = { author: `urn:li:person:${me.personId}`, commentary: text, visibility: 'PUBLIC' };
    if (image) {
      const local = image.id.startsWith('local_') ? localPath(image.id) : undefined;
      if (!local && !image.url.startsWith('/api/uploads/')) throw new Error('That image was not uploaded to Slotly, so it cannot be sent.');
      const fileId = local ? image.id : image.url.slice('/api/uploads/'.length);
      let mime = local ? (LOCAL_MIME[extname(local).toLowerCase()] ?? 'image/jpeg') : 'image/jpeg';
      if (!local) {
        try {
          mime = readFileSync(join(UPLOAD_DIR, `${fileId}.type`), 'utf8');
        } catch {
          /* default */
        }
      }
      await mkdir(TMP_DIR, { recursive: true });
      tmp = join(TMP_DIR, `li_${fileId}.${IMG_EXT[mime] ?? 'jpg'}`);
      await copyFile(local ?? join(UPLOAD_DIR, fileId), tmp);
      args.images = [await composio.files.upload({ file: tmp, toolSlug: 'LINKEDIN_CREATE_LINKED_IN_POST', toolkitSlug: 'linkedin' })];
    }
    const result = (await composio.tools.execute('LINKEDIN_CREATE_LINKED_IN_POST', {
      userId: config.workspaceUserId,
      connectedAccountId: channelId,
      dangerouslySkipVersionCheck: true,
      arguments: args,
    })) as { successful?: boolean; error?: string | null; data?: Record<string, unknown> };
    if (!result.successful) throw new Error(result.error || 'LinkedIn refused the post.');
    const data = result.data ?? {};
    const body = (data.response_data ?? data) as Record<string, unknown>;
    const remoteId = String(body.id ?? body.post_id ?? body.share_urn ?? body.x_restli_id ?? '');
    if (!remoteId) throw new Error('LinkedIn accepted the post but did not say which one it is.');
    return { remoteId, remoteUrl: `https://www.linkedin.com/feed/update/${remoteId}/` };
  } finally {
    if (tmp) await rm(tmp, { force: true });
  }
}

async function publishPost(post: PostRow): Promise<void> {
  const problems: string[] = [];
  const accounts = new Map<string, string | undefined>();
  for (const channelId of post.channelIds) {
    const existing = getDelivery(post.id, channelId);
    if (existing?.state === 'done') continue; // already live: never send it again
    try {
      if (!accounts.has(channelId)) {
        const account = await ownedAccount(splitChannelId(channelId).accountId);
        accounts.set(channelId, account ? (platformForToolkit(account.toolkit?.slug ?? '') ?? undefined) : undefined);
      }
      const platform = accounts.get(channelId);
      if (!platform) throw new Error('This channel is no longer connected.');
      if (platform !== 'youtube' && platform !== 'facebook' && platform !== 'linkedin') throw new Error(`Publishing to ${platform} is not built yet.`);
      setDelivery(post.id, channelId, 'sending');
      const sent =
        platform === 'youtube' ? await publishToYouTube(post, channelId) : platform === 'facebook' ? await publishToFacebook(post, channelId) : await publishToLinkedIn(post, channelId);
      setDelivery(post.id, channelId, 'done', sent);
      console.log(`Published ${post.id} to ${platform}: ${sent.remoteUrl}`);
    } catch (error) {
      const message = errorText(error);
      setDelivery(post.id, channelId, 'failed', { error: message });
      problems.push(message);
    }
  }
  if (problems.length === 0) {
    finish(post, 'published');
    archiveIfUnused(post);
  } else finish(post, 'failed', problems.join(' '));
}

/** Files go to "posted" only once no other unpublished post still needs them. */
function archiveIfUnused(post: PostRow): void {
  const mine = new Set([...post.mediaIds, ...post.variants.flatMap((v) => v.mediaIds ?? [])]);
  const needed = new Set<string>();
  for (const row of db.prepare('SELECT body FROM posts WHERE id != ?').all(post.id)) {
    const other = JSON.parse(String(row.body)) as PostRow;
    if (other.status === 'published') continue;
    for (const id of [...other.mediaIds, ...other.variants.flatMap((v) => v.mediaIds ?? [])]) needed.add(id);
  }
  archivePosted([...mine].filter((id) => !needed.has(id)));
}

let busy = false;
export async function tick(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const due = db
      .prepare(`SELECT id FROM posts WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND datetime(scheduled_at) <= datetime(?) ORDER BY datetime(scheduled_at) LIMIT 5`)
      .all(new Date().toISOString());
    for (const row of due) {
      const post = claim(String(row.id));
      if (post) await publishPost(post).catch((error) => finish(post, 'failed', errorText(error)));
    }
  } catch (error) {
    console.error('Publisher tick failed:', errorText(error));
  } finally {
    busy = false;
  }
}

/**
 * A post left in "publishing" means the server stopped mid-upload. Whether YouTube got the video is
 * unknown, so it is marked failed for a person to check. Resending automatically could post it twice.
 */
function recoverInterrupted(): void {
  const rows = db.prepare(`SELECT id FROM posts WHERE status = 'publishing'`).all();
  for (const row of rows) {
    const post = getPost(String(row.id));
    if (!post) continue;
    db.prepare(`UPDATE deliveries SET state = 'failed', error = 'Interrupted. Check the channel before retrying.' WHERE post_id = ? AND state = 'sending'`).run(post.id);
    finish(post, 'failed', 'The server stopped while this was publishing. Check the channel, then reschedule it if it is not there.');
  }
}

export function startWorker(): void {
  recoverInterrupted();
  setInterval(() => void tick(), TICK_MS).unref();
  void tick();
  console.log(`Publisher running every ${TICK_MS / 1000}s. YouTube uploads are ${config.youtubePrivacy}.`);
}
