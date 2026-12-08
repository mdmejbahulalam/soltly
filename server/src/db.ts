import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The desktop app keeps its data in the user's AppData folder; in development it lives next to the source. */
export const DATA_DIR = process.env.SLOTLY_DATA_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
export const UPLOAD_DIR = join(DATA_DIR, 'uploads');
mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, 'slotly.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    scheduled_at TEXT,
    body TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS posts_due ON posts (status, scheduled_at);
  CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY,
    body TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS folders (name TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    body TEXT NOT NULL
  );
  -- One row per (post, channel) attempt. The primary key is what makes publishing idempotent.
  CREATE TABLE IF NOT EXISTS deliveries (
    post_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    state TEXT NOT NULL,
    remote_id TEXT,
    remote_url TEXT,
    error TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (post_id, channel_id)
  );
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    pw_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS email_verifications (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  -- Only a hash of each session token is stored, so a copy of the database can't be used to sign in.
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
  CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
`);
// Databases made before email verification existed: add the column and treat the people already in as verified.
try {
  db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
  db.exec('UPDATE users SET email_verified = 1');
} catch {
  /* the column is already there */
}
db.prepare(`INSERT OR IGNORE INTO folders (name) VALUES ('Unsorted')`).run();

export interface PostRow {
  id: string;
  caption: string;
  mediaIds: string[];
  channelIds: string[];
  variants: { channelId: string; caption?: string; mediaIds?: string[]; firstComment?: string }[];
  status: string;
  scheduledAt?: string;
  queueSlotId?: string;
  authorId: string;
  approverId?: string;
  submittedAt?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MediaRow {
  id: string;
  name: string;
  url: string;
  thumbnailUrl?: string;
  type: 'image' | 'video';
  width: number;
  height: number;
  altText?: string;
  folder: string;
  tags: string[];
  usageCount: number;
  createdAt: string;
}

export function allPosts(): PostRow[] {
  return db
    .prepare('SELECT body FROM posts')
    .all()
    .map((r) => JSON.parse(String(r.body)) as PostRow);
}

export function getPost(id: string): PostRow | undefined {
  const row = db.prepare('SELECT body FROM posts WHERE id = ?').get(id);
  return row ? (JSON.parse(String(row.body)) as PostRow) : undefined;
}

export function savePost(post: PostRow): void {
  db.prepare(
    `INSERT INTO posts (id, status, scheduled_at, body) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET status = excluded.status, scheduled_at = excluded.scheduled_at, body = excluded.body`,
  ).run(post.id, post.status, post.scheduledAt ?? null, JSON.stringify(post));
}

export function deletePost(id: string): void {
  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  db.prepare('DELETE FROM comments WHERE post_id = ?').run(id);
}

export function allMedia(): MediaRow[] {
  const used = new Map<string, number>();
  for (const p of allPosts()) {
    const ids = new Set([...p.mediaIds, ...p.variants.flatMap((v) => v.mediaIds ?? [])]);
    for (const id of ids) used.set(id, (used.get(id) ?? 0) + 1);
  }
  return db
    .prepare('SELECT body FROM media')
    .all()
    .map((r) => {
      const m = JSON.parse(String(r.body)) as MediaRow;
      return { ...m, usageCount: used.get(m.id) ?? 0 };
    });
}

export function getMedia(id: string): MediaRow | undefined {
  return allMedia().find((m) => m.id === id);
}

export function saveMedia(m: MediaRow): void {
  db.prepare(`INSERT INTO media (id, body) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body`).run(
    m.id,
    JSON.stringify(m),
  );
}

export function deleteMedia(id: string): void {
  db.prepare('DELETE FROM media WHERE id = ?').run(id);
}

export function folders(): string[] {
  return db
    .prepare('SELECT name FROM folders ORDER BY rowid')
    .all()
    .map((r) => String(r.name));
}

export function addFolder(name: string): void {
  db.prepare('INSERT OR IGNORE INTO folders (name) VALUES (?)').run(name);
}
