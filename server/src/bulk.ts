import { randomUUID } from 'node:crypto';
import { listChannels } from './composio.js';
import { savePost, type PostRow } from './db.js';
import { localIndex, scanLocalMedia } from './localMedia.js';

/** Small RFC 4180 reader: quoted fields, doubled quotes, commas or semicolons or tabs, CRLF. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

export interface BulkRow {
  line: number;
  caption: string;
  channels: string[];
  media: string[];
  scheduledAt?: string;
  status: 'scheduled' | 'draft';
  errors: string[];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\\/g, '/').replace(/^\/+/, '');
const list = (s: string) => s.split(/[;|]/).map((x) => x.trim()).filter(Boolean);

/** "2026-11-21 10:00" counts as this computer's time; anything with a Z or offset is taken as written. */
function parseWhen(value: string): Date | null {
  const v = value.trim();
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function planBulk(csv: string): Promise<{ rows: BulkRow[]; problems: string[] }> {
  const table = parseCsv(csv);
  if (table.length < 2) return { rows: [], problems: ['The file needs a header row and at least one post.'] };
  const header = table[0].map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const iCaption = col('caption', 'text', 'description', 'body');
  const iChannels = col('channels', 'channel', 'accounts');
  const iMedia = col('media', 'media_path', 'file', 'video', 'image');
  const iWhen = col('scheduled_at', 'schedule', 'date', 'publish_at', 'time');
  if (iCaption < 0 || iChannels < 0) return { rows: [], problems: ['The header row needs at least "caption" and "channels" columns.'] };

  scanLocalMedia(true);
  const files = localIndex().map((f) => ({ id: f.id, rel: norm(f.rel) }));
  const isVideo = (rel: string) => /\.(mp4|mov|webm|mkv)$/.test(rel);
  const noExt = (s: string) => s.replace(/\.[a-z0-9]{2,4}$/, '');
  /** Exact path (with or without extension), else a unique file name. A video wins over its thumbnail. */
  const find = (ref: string): { id?: string; error?: string } => {
    const key = norm(ref);
    const stripped = noExt(key);
    const tiers = [
      files.filter((f) => f.rel === key),
      files.filter((f) => noExt(f.rel) === stripped),
      files.filter((f) => noExt(f.rel.split('/').pop() ?? '') === stripped.split('/').pop()),
    ];
    for (const hits of tiers) {
      if (hits.length === 0) continue;
      const videos = hits.filter((h) => isVideo(h.rel));
      const pick = videos.length ? videos : hits;
      if (pick.length === 1) return { id: pick[0].id };
      return { error: `"${ref}" matches several files. Include the folder, like "Folder/${ref}".` };
    }
    return { error: `File "${ref}" was not found in the media folder.` };
  };
  const channels = await listChannels();
  const connected = channels.filter((c) => c.health === 'connected');

  const rows: BulkRow[] = [];
  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    const errors: string[] = [];
    const caption = (cells[iCaption] ?? '').trim();

    const channelIds: string[] = [];
    for (const name of list(cells[iChannels] ?? '')) {
      const lower = name.toLowerCase();
      const hits = connected.filter((c) => c.id.toLowerCase() === lower || `${c.platform}:${c.handle}`.toLowerCase() === lower || c.handle.toLowerCase() === lower);
      const exact = hits.filter((c) => c.id.toLowerCase() === lower || `${c.platform}:${c.handle}`.toLowerCase() === lower);
      if (exact.length === 1) {
        channelIds.push(exact[0].id);
        continue;
      }
      const byPlatform = hits.length ? hits : connected.filter((c) => c.platform === name.toLowerCase());
      if (byPlatform.length === 0) errors.push(`Channel "${name}" is not connected.`);
      else if (byPlatform.length > 1) errors.push(`"${name}" matches ${byPlatform.length} channels. Use the channel name.`);
      else channelIds.push(byPlatform[0].id);
    }
    if (channelIds.length === 0 && errors.length === 0) errors.push('Choose at least one channel.');

    const mediaIds: string[] = [];
    for (const ref of iMedia >= 0 ? list(cells[iMedia] ?? '') : []) {
      const hit = find(ref);
      if (hit.id) mediaIds.push(hit.id);
      else errors.push(hit.error!);
    }

    if (!caption && mediaIds.length === 0) errors.push('Add a caption or a file.');

    let scheduledAt: string | undefined;
    const rawWhen = iWhen >= 0 ? (cells[iWhen] ?? '').trim() : '';
    if (rawWhen) {
      const when = parseWhen(rawWhen);
      if (!when) errors.push(`"${rawWhen}" is not a date. Use 2026-11-21 10:00.`);
      else if (when.getTime() < Date.now() + 60_000) errors.push('That time has already passed.');
      else scheduledAt = when.toISOString();
    }
    rows.push({ line: r + 1, caption, channels: channelIds, media: mediaIds, scheduledAt, status: scheduledAt ? 'scheduled' : 'draft', errors });
  }
  return { rows, problems: [] };
}

export function createBulk(rows: BulkRow[], authorId: string): number {
  let made = 0;
  const now = new Date().toISOString();
  for (const row of rows) {
    if (row.errors.length) continue;
    const post: PostRow = {
      id: `post_${randomUUID()}`,
      caption: row.caption,
      mediaIds: row.media,
      channelIds: row.channels,
      variants: [],
      status: row.status,
      scheduledAt: row.scheduledAt,
      authorId,
      createdAt: now,
      updatedAt: now,
    };
    savePost(post);
    made++;
  }
  return made;
}
