import type { InboxItem, Sentiment } from '@/types/domain';

// A word list, not a model: enough to tag the mock inbox, and honest about being a first pass.
const POSITIVE = /\b(love|loved|great|amazing|awesome|thanks|thank you|brilliant|perfect|helpful|excellent|fantastic|congrats|congratulations|best|enjoy|excited)\b/i;
const NEGATIVE = /\b(broken|bug|error|terrible|awful|worst|hate|disappointed|refund|cancel|angry|scam|useless|doesn'?t work|not working|never|slow|confusing|annoying|fail(ed|s)?)\b/i;

export function sentimentOf(text: string): Sentiment {
  const bad = NEGATIVE.test(text);
  const good = POSITIVE.test(text);
  if (bad && !good) return 'negative';
  if (good && !bad) return 'positive';
  return 'neutral';
}

export type InboxFilter = 'all' | 'unread' | 'mentions' | 'resolved';

export const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'Open' },
  { id: 'unread', label: 'Unread' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'resolved', label: 'Resolved' },
];

export interface InboxPatch {
  read?: boolean;
  resolved?: boolean;
}

/** Resolving something means you've seen it. Shared by the mock server and the optimistic update. */
export function applyInboxPatch(item: InboxItem, patch: InboxPatch): InboxItem {
  const next = { ...item, ...patch };
  if (patch.resolved === true) next.read = true;
  return next;
}

/** When the conversation last moved: the newest reply, or the message itself. */
export function lastActivity(item: InboxItem): string {
  return item.replies.reduce((latest, r) => (r.createdAt > latest ? r.createdAt : latest), item.createdAt);
}

export interface InboxQuery {
  filter: InboxFilter;
  /** Empty = every channel. */
  channelIds: string[];
  query: string;
}

/** Newest activity first. */
export function filterInbox(items: InboxItem[], { filter, channelIds, query }: InboxQuery): InboxItem[] {
  const needle = query.trim().toLowerCase();
  return items
    .filter((item) => {
      if (channelIds.length > 0 && !channelIds.includes(item.channelId)) return false;
      if (filter === 'resolved' ? !item.resolved : item.resolved) return false;
      if (filter === 'unread' && item.read) return false;
      if (filter === 'mentions' && item.kind !== 'mention') return false;
      if (needle && !`${item.authorName} ${item.authorHandle} ${item.body} ${item.postCaption ?? ''}`.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));
}

/** What the filter tabs show: counts across every channel, for the current search left out. */
export function inboxCounts(items: InboxItem[]): Record<InboxFilter, number> {
  const open = items.filter((i) => !i.resolved);
  return {
    all: open.length,
    unread: open.filter((i) => !i.read).length,
    mentions: open.filter((i) => i.kind === 'mention').length,
    resolved: items.length - open.length,
  };
}

export const unreadCount = (items: InboxItem[]): number => items.filter((i) => !i.read && !i.resolved).length;
