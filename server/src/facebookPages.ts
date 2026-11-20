import { composio } from './composio.js';
import { config } from './config.js';
import { db } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS fb_pages (
  account_id TEXT NOT NULL, page_id TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (account_id, page_id)
)`);

export interface PageInfo {
  id: string;
  name: string;
  /** A person can only post to Pages where they may create content. */
  canPost: boolean;
  selected: boolean;
}

/** A Page becomes its own channel. Its id is the Facebook login plus the Page: "ca_abc:123". */
export const pageChannelId = (accountId: string, pageId: string) => `${accountId}:${pageId}`;
export const splitChannelId = (id: string): { accountId: string; pageId?: string } => {
  const [accountId, pageId] = id.split(':');
  return { accountId, pageId };
};

export function selectedPages(accountId: string): { id: string; name: string }[] {
  return db.prepare('SELECT page_id AS id, name FROM fb_pages WHERE account_id = ? ORDER BY name').all(accountId) as unknown as { id: string; name: string }[];
}

/** The Pages this login manages, as Facebook reports them now. */
export async function availablePages(accountId: string): Promise<PageInfo[]> {
  const r = (await composio.tools.execute('FACEBOOK_GET_USER_PAGES', {
    userId: config.workspaceUserId,
    connectedAccountId: accountId,
    dangerouslySkipVersionCheck: true,
    arguments: {},
  })) as { successful?: boolean; error?: string | null; data?: { data?: { id: string; name: string; tasks?: string[] }[]; response_data?: { data?: { id: string; name: string; tasks?: string[] }[] } } };
  if (!r.successful) throw new Error(r.error || 'Facebook did not return your Pages.');
  const pages = r.data?.data ?? r.data?.response_data?.data ?? [];
  const chosen = new Set(selectedPages(accountId).map((p) => p.id));
  return pages.map((p) => ({
    id: String(p.id),
    name: p.name,
    canPost: (p.tasks ?? []).includes('CREATE_CONTENT'),
    selected: chosen.has(String(p.id)),
  }));
}

/** Replaces the chosen Pages. Only Pages Facebook actually listed for this login are accepted. */
export async function choosePages(accountId: string, pageIds: string[]): Promise<void> {
  const known = new Map((await availablePages(accountId)).map((p) => [p.id, p]));
  const keep = [...new Set(pageIds)].filter((id) => known.get(id)?.canPost);
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM fb_pages WHERE account_id = ?').run(accountId);
    for (const id of keep) db.prepare('INSERT INTO fb_pages (account_id, page_id, name) VALUES (?, ?, ?)').run(accountId, id, known.get(id)!.name);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function deselectPage(accountId: string, pageId: string): void {
  db.prepare('DELETE FROM fb_pages WHERE account_id = ? AND page_id = ?').run(accountId, pageId);
}
