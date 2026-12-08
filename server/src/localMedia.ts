import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { addFolder, db, deleteMedia, getMedia, saveMedia, type MediaRow } from './db.js';
import { config } from './config.js';

db.exec(`CREATE TABLE IF NOT EXISTS local_files (
  id TEXT PRIMARY KEY, path TEXT NOT NULL, ignored INTEGER NOT NULL DEFAULT 0
)`);

const TYPES: Record<string, 'image' | 'video'> = {
  '.jpg': 'image', '.jpeg': 'image', '.png': 'image', '.gif': 'image', '.webp': 'image',
  '.mp4': 'video', '.mov': 'video', '.webm': 'video', '.mkv': 'video',
};
const MAX_FILES = 5000;
const MIN_GAP_MS = 10_000;

let lastScan = 0;
export const localRoot = config.mediaFolder ? resolve(config.mediaFolder) : undefined;

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (out.length >= MAX_FILES) return;
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && TYPES[extname(entry.name).toLowerCase()]) out.push(full);
  }
}

/** Brings the library in line with the folder. New files are added, vanished ones dropped; edits to names and tags are kept. */
export function scanLocalMedia(force = false): void {
  if (!localRoot || (!force && Date.now() - lastScan < MIN_GAP_MS)) return;
  lastScan = Date.now();
  const files: string[] = [];
  try {
    walk(localRoot, files);
  } catch (error) {
    console.error('Could not read the media folder:', error instanceof Error ? error.message : error);
    return;
  }
  const seen = new Set<string>();
  const known = new Map(
    (db.prepare('SELECT id, ignored FROM local_files').all() as unknown as { id: string; ignored: number }[]).map((r) => [r.id, r.ignored === 1]),
  );
  const byPath = new Map(
    (db.prepare('SELECT id, path FROM local_files').all() as unknown as { id: string; path: string }[]).map((r) => [resolve(r.path).toLowerCase(), r.id]),
  );
  for (const file of files) {
    const rel = relative(localRoot, file);
    // A file moved by archivePosted keeps the id it already had.
    const id = byPath.get(resolve(file).toLowerCase()) ?? `local_${createHash('sha1').update(rel.toLowerCase()).digest('hex').slice(0, 16)}`;
    seen.add(id);
    if (known.get(id) === true) continue;
    db.prepare('INSERT INTO local_files (id, path) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET path = excluded.path').run(id, file);
    if (getMedia(id)) continue;
    const dir = relative(localRoot, join(file, '..'));
    const folder = dir ? dir.split(sep).join(' / ') : 'Unsorted';
    addFolder(folder);
    const created = statSync(file).mtime.toISOString();
    const media: MediaRow = {
      id,
      name: basename(file, extname(file)),
      url: `/api/local/${id}`,
      type: TYPES[extname(file).toLowerCase()],
      width: 0,
      height: 0,
      folder,
      tags: [],
      usageCount: 0,
      createdAt: created,
    };
    saveMedia(media);
  }
  // Files that left the folder leave the library, unless a post still uses them.
  for (const id of known.keys()) {
    if (seen.has(id)) continue;
    const row = getMedia(id);
    if (row && row.usageCount === 0) {
      deleteMedia(id);
      db.prepare('DELETE FROM local_files WHERE id = ?').run(id);
    }
  }
}

export function localPath(id: string): string | undefined {
  const row = db.prepare('SELECT path, ignored FROM local_files WHERE id = ?').get(id) as unknown as { path: string; ignored: number } | undefined;
  if (!row || !localRoot) return undefined;
  // Never serve anything outside the chosen folder.
  const full = resolve(row.path);
  return full.startsWith(localRoot + sep) ? full : undefined;
}

export function ignoreLocal(id: string): void {
  db.prepare('UPDATE local_files SET ignored = 1 WHERE id = ?').run(id);
}

/** Every library file with its path inside the media folder (forward slashes, with extension), for matching CSV rows. */
export function localIndex(): { id: string; rel: string }[] {
  if (!localRoot) return [];
  const rows = db.prepare('SELECT id, path FROM local_files WHERE ignored = 0').all() as unknown as { id: string; path: string }[];
  return rows.map((r) => ({ id: r.id, rel: relative(localRoot, r.path).split(sep).join('/') }));
}

const POSTED_DIR = 'posted';

/** After a post goes live, moves each of its local files into a "posted" folder next to it (created on first use). */
export function archivePosted(mediaIds: string[]): void {
  if (!localRoot) return;
  for (const id of new Set(mediaIds)) {
    try {
      const row = db.prepare('SELECT path FROM local_files WHERE id = ? AND ignored = 0').get(id) as unknown as { path: string } | undefined;
      const from = row && resolve(row.path);
      if (!from || !from.startsWith(localRoot + sep) || !existsSync(from)) continue;
      if (basename(dirname(from)).toLowerCase() === POSTED_DIR) continue;
      const dir = join(dirname(from), POSTED_DIR);
      mkdirSync(dir, { recursive: true });
      let to = join(dir, basename(from));
      for (let n = 2; existsSync(to); n++) to = join(dir, `${basename(from, extname(from))} (${n})${extname(from)}`);
      renameSync(from, to);
      db.prepare('UPDATE local_files SET path = ? WHERE id = ?').run(to, id);
      const media = getMedia(id);
      if (media) {
        const folder = relative(localRoot, dirname(to)).split(sep).join(' / ');
        addFolder(folder);
        saveMedia({ ...media, folder });
      }
      // Its companion .txt (title/description) moves too.
      const note = join(dirname(from), `${basename(from, extname(from))}.txt`);
      if (existsSync(note) && !existsSync(join(dir, basename(note)))) renameSync(note, join(dir, basename(note)));
    } catch (error) {
      console.error('Could not move a posted file:', error instanceof Error ? error.message : error);
    }
  }
}
