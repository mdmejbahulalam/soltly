import { Composio } from '@composio/core';
import { config } from './config.js';
import { pageChannelId, selectedPages } from './facebookPages.js';
import { PLATFORM_LABELS, PLATFORM_TOOLKITS, platformForToolkit, type SupportedPlatform } from './platforms.js';

export const composio = new Composio({ apiKey: config.composioApiKey });

/** The shape the web app already uses for a channel (see src/types/domain.ts). */
export interface ChannelDto {
  id: string;
  platform: SupportedPlatform;
  name: string;
  handle: string;
  health: 'connected' | 'needs_reconnect';
  timezone: string;
  /** The account's own picture, when the platform gave one. */
  avatarUrl?: string;
}

// Statuses that mean the person is still in the middle of connecting.
const PENDING = new Set(['INITIALIZING', 'INITIATED']);

export interface AccountLike {
  id: string;
  status?: string;
  alias?: string | null;
  toolkit?: { slug?: string } | null;
  [key: string]: unknown;
}

function toChannel(account: AccountLike): ChannelDto | null {
  const platform = platformForToolkit(account.toolkit?.slug ?? '');
  if (!platform) return null;
  const status = String(account.status ?? '').toUpperCase();
  if (PENDING.has(status)) return null;
  const handle =
    (account.alias as string | null | undefined) || (account.wordId as string | undefined) || account.id.slice(0, 8);
  return {
    id: account.id,
    platform,
    name: PLATFORM_LABELS[platform],
    handle,
    health: status === 'ACTIVE' ? 'connected' : 'needs_reconnect',
    timezone: 'UTC',
  };
}

interface Profile { title: string; avatarUrl?: string }
const profiles = new Map<string, { at: number; value: Profile | null }>();

/** The real channel name and picture. Cached; a failure is remembered for 5 minutes so it is not hammered. */
async function youtubeProfile(accountId: string): Promise<Profile | null> {
  const hit = profiles.get(accountId);
  if (hit && (hit.value || Date.now() - hit.at < 300_000)) return hit.value;
  let value: Profile | null = null;
  try {
    const r = (await composio.tools.execute('YOUTUBE_LIST_CHANNELS', {
      userId: config.workspaceUserId,
      connectedAccountId: accountId,
      dangerouslySkipVersionCheck: true,
      arguments: { part: 'snippet', mine: true },
    })) as { successful?: boolean; data?: Record<string, unknown> };
    const data = (r.data?.response_data ?? r.data ?? {}) as { items?: { snippet?: { title?: string; thumbnails?: Record<string, { url?: string }> } }[] };
    const snippet = r.successful ? data.items?.[0]?.snippet : undefined;
    if (snippet?.title) {
      const t = snippet.thumbnails ?? {};
      value = { title: snippet.title, avatarUrl: (t.medium ?? t.default ?? t.high)?.url };
    }
  } catch {
    /* keep the generic name */
  }
  profiles.set(accountId, { at: Date.now(), value });
  return value;
}

/** Facebook connects a person, who may run many Pages. Show whose account it is. */
async function facebookProfile(accountId: string): Promise<Profile | null> {
  const hit = profiles.get(accountId);
  if (hit && (hit.value || Date.now() - hit.at < 300_000)) return hit.value;
  let value: Profile | null = null;
  try {
    const r = (await composio.tools.execute('FACEBOOK_GET_CURRENT_USER', {
      userId: config.workspaceUserId,
      connectedAccountId: accountId,
      dangerouslySkipVersionCheck: true,
      arguments: {},
    })) as { successful?: boolean; data?: { name?: string; response_data?: { name?: string } } };
    const name = r.successful ? (r.data?.name ?? r.data?.response_data?.name) : undefined;
    if (name) value = { title: name };
  } catch {
    /* keep the generic name */
  }
  profiles.set(accountId, { at: Date.now(), value });
  return value;
}

/** The LinkedIn member behind a connection: name, picture and the id posts are authored as. */
export async function linkedinProfile(accountId: string): Promise<(Profile & { personId?: string }) | null> {
  const hit = profiles.get(accountId) as { at: number; value: (Profile & { personId?: string }) | null } | undefined;
  if (hit && (hit.value || Date.now() - hit.at < 300_000)) return hit.value;
  let value: (Profile & { personId?: string }) | null = null;
  try {
    const r = (await composio.tools.execute('LINKEDIN_GET_MY_INFO', {
      userId: config.workspaceUserId,
      connectedAccountId: accountId,
      dangerouslySkipVersionCheck: true,
      arguments: {},
    })) as { successful?: boolean; data?: Record<string, unknown> };
    const d = (r.data?.response_data ?? r.data ?? {}) as { localizedFirstName?: string; localizedLastName?: string; id?: string; profilePicture?: { displayImage?: string } };
    const name = [d.localizedFirstName, d.localizedLastName].filter(Boolean).join(' ');
    if (r.successful && name) value = { title: name, avatarUrl: d.profilePicture?.displayImage, personId: d.id };
  } catch {
    /* keep the generic name */
  }
  profiles.set(accountId, { at: Date.now(), value });
  return value;
}

export async function listChannels(): Promise<ChannelDto[]> {
  const result = await composio.connectedAccounts.list({
    userIds: [config.workspaceUserId],
    toolkitSlugs: Object.values(PLATFORM_TOOLKITS),
    limit: 100,
  });
  const channels = (result.items as AccountLike[]).map(toChannel).filter((c): c is ChannelDto => c !== null);
  await Promise.all(
    channels.map(async (ch) => {
      if (ch.health !== 'connected') return;
      const p = ch.platform === 'youtube' ? await youtubeProfile(ch.id) : ch.platform === 'facebook' ? await facebookProfile(ch.id) : ch.platform === 'linkedin' ? await linkedinProfile(ch.id) : null;
      if (p) Object.assign(ch, { handle: p.title, avatarUrl: p.avatarUrl ? `/api/channels/${ch.id}/avatar` : undefined });
    }),
  );
  // Each chosen Facebook Page is its own channel. A login with none chosen stays as one row so Pages can be picked.
  return channels.flatMap((ch) => {
    if (ch.platform !== 'facebook' || ch.health !== 'connected') return [ch];
    const pages = selectedPages(ch.id);
    if (pages.length === 0) return [{ ...ch, handle: ch.handle + ' (choose Pages)' }];
    return pages.map((p) => ({ ...ch, id: pageChannelId(ch.id, p.id), handle: p.name, avatarUrl: `/api/channels/${pageChannelId(ch.id, p.id)}/avatar` }));
  });
}

/** Start OAuth for one platform. Returns the page the person must visit. */
export async function startConnect(platform: SupportedPlatform) {
  const toolkit = PLATFORM_TOOLKITS[platform];
  const authConfigs = platform === 'youtube' && config.youtubeAuthConfigId ? { youtube: config.youtubeAuthConfigId } : undefined;
  const session = await composio.create(config.workspaceUserId, { toolkits: [toolkit], ...(authConfigs ? { authConfigs } : {}) });
  const request = await session.authorize(toolkit, {
    callbackUrl: `${config.frontendUrl}/api/connect/callback`,
  });
  if (!request.redirectUrl) throw new Error('Composio did not return a connect link.');
  return { connectedAccountId: request.id, redirectUrl: request.redirectUrl };
}

/** The account when it exists and belongs to our workspace. Ids from a URL are never trusted. */
export async function ownedAccount(id: string): Promise<AccountLike | null> {
  const result = await composio.connectedAccounts.list({ userIds: [config.workspaceUserId], limit: 100 });
  return (result.items as AccountLike[]).find((a) => a.id === id) ?? null;
}

export async function disconnect(id: string): Promise<boolean> {
  if (!(await ownedAccount(id))) return false;
  await composio.connectedAccounts.delete(id);
  return true;
}

/** The picture's real address, only for accounts we have already looked up. */
export const avatarSource = (accountId: string): string | undefined => profiles.get(accountId)?.value?.avatarUrl;
