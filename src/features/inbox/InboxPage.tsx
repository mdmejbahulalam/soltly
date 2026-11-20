import { AtSign, CheckCheck, ChevronLeft, Inbox as InboxIcon, MessageSquare, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useChannels, useInbox, useReplyToInboxItem, useUpdateInboxItem, useUsers } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { FILTERS, filterInbox, inboxCounts, lastActivity, type InboxFilter } from '@/lib/inbox';
import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import type { InboxItem, Sentiment } from '@/types/domain';

const SENTIMENT: Record<Sentiment, { label: string; className: string }> = {
  positive: { label: 'Positive', className: 'bg-st-published/10 text-st-published' },
  neutral: { label: 'Neutral', className: 'bg-surface-2 text-muted' },
  negative: { label: 'Negative', className: 'bg-st-failed/10 text-st-failed' },
};

function ago(iso: string): string {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
}

function SentimentTag({ sentiment }: { sentiment: Sentiment }) {
  const s = SENTIMENT[sentiment];
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', s.className)}>{s.label}</span>;
}

export default function InboxPage() {
  const [params, setParams] = useSearchParams();
  const { data: items = [], isLoading, isError, refetch } = useInbox();
  const { data: channels = [] } = useChannels();
  const { data: users = [] } = useUsers();
  const role = useSession((s) => s.role);
  const update = useUpdateInboxItem();
  const reply = useReplyToInboxItem();

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [channelIds, setChannelIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');

  const channelsById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const counts = useMemo(() => inboxCounts(items), [items]);
  const visible = useMemo(() => filterInbox(items, { filter, channelIds, query }), [items, filter, channelIds, query]);

  const selectedId = params.get('item');
  const selected = items.find((i) => i.id === selectedId);
  const canReply = can(role, 'comment');

  const select = (id: string | null) => {
    setDraft('');
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('item', id);
        else next.delete('item');
        return next;
      },
      { replace: true },
    );
  };

  const open = (item: InboxItem) => {
    select(item.id);
    if (!item.read) update.mutate({ id: item.id, patch: { read: true } });
  };

  const setResolved = (item: InboxItem, resolved: boolean) =>
    update.mutate(
      { id: item.id, patch: { resolved } },
      {
        onError: (e) => toast({ title: "Couldn't update that message", description: e.message }),
        onSuccess: () => {
          if (resolved) toast({ title: 'Marked resolved', action: { label: 'Undo', onClick: () => update.mutate({ id: item.id, patch: { resolved: false } }) } });
        },
      },
    );

  const send = (e: FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!selected || !body || reply.isPending) return;
    reply.mutate(
      { id: selected.id, body },
      {
        onSuccess: () => setDraft(''),
        onError: (err) => toast({ title: "Couldn't send your reply", description: err.message }),
      },
    );
  };

  const toggleChannel = (id: string) =>
    setChannelIds((cur) => (cur.includes(id) ? cur.filter((c) => c !== id) : [...cur, id]));

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 md:px-6">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold tracking-tight">Inbox</h1>
          <p className="text-sm text-muted">Comments and mentions from every channel.</p>
        </div>
      </div>

      {isError ? (
        <EmptyState
          Icon={InboxIcon}
          title="Couldn't load your inbox"
          description="Something went wrong while fetching messages."
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      ) : (
        <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(320px,400px)_1fr]">
          <section aria-label="Messages" className={cn('flex min-h-0 flex-col border-r border-line', selected && 'hidden md:flex')}>
            <div className="space-y-2 border-b border-line p-3">
              <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={cn(
                      'h-8 rounded-full border px-3 text-sm font-medium transition-colors',
                      filter === f.id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-ink',
                    )}
                  >
                    {f.label} <span className="tabular-nums">{isLoading ? '–' : counts[f.id]}</span>
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search messages"
                  aria-label="Search messages"
                  className="h-9 w-full rounded-ctl border border-line bg-surface pr-3 pl-8 text-sm"
                />
              </div>
              <div role="group" aria-label="Channels" className="flex flex-wrap gap-1.5">
                {channels.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={channelIds.includes(c.id)}
                    onClick={() => toggleChannel(c.id)}
                    title={`${c.handle}`}
                    className={cn(
                      'inline-flex h-7 items-center gap-1.5 rounded-full border px-2 text-xs',
                      channelIds.includes(c.id) ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted',
                    )}
                  >
                    <PlatformGlyph platform={c.platform} size="sm" />
                    <span className="sr-only">{c.handle}</span>
                  </button>
                ))}
              </div>
            </div>

            <ul className="min-h-0 flex-1 overflow-y-auto" aria-busy={isLoading}>
              {isLoading ? (
                Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="p-3">
                    <Skeleton className="h-16" />
                  </li>
                ))
              ) : visible.length === 0 ? (
                <li>
                  <EmptyState
                    Icon={filter === 'resolved' ? CheckCheck : InboxIcon}
                    title={items.length === 0 ? 'Your inbox is empty' : filter === 'resolved' ? 'Nothing resolved yet' : 'Nothing here'}
                    description={
                      items.length === 0
                        ? 'Comments and mentions will show up here once your channels start getting them.'
                        : 'No messages match these filters.'
                    }
                    action={
                      items.length > 0 && (filter !== 'all' || query || channelIds.length > 0) ? (
                        <Button
                          onClick={() => {
                            setFilter('all');
                            setQuery('');
                            setChannelIds([]);
                          }}
                        >
                          Clear filters
                        </Button>
                      ) : undefined
                    }
                  />
                </li>
              ) : (
                visible.map((item) => {
                  const channel = channelsById.get(item.channelId);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => open(item)}
                        aria-current={item.id === selectedId}
                        className={cn(
                          'flex w-full gap-3 border-b border-line p-3 text-left hover:bg-surface-2',
                          item.id === selectedId && 'bg-accent-soft',
                        )}
                      >
                        <Avatar name={item.authorName} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className={cn('truncate text-sm', !item.read ? 'font-semibold' : 'font-medium')}>{item.authorName}</span>
                            {!item.read && <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                            <span className="ml-auto shrink-0 text-xs text-muted">{ago(lastActivity(item))}</span>
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-sm text-muted">{item.body}</span>
                          <span className="mt-1.5 flex items-center gap-2">
                            {channel && <PlatformGlyph platform={channel.platform} size="sm" />}
                            <span className="inline-flex items-center gap-1 text-xs text-muted">
                              {item.kind === 'mention' ? <AtSign className="size-3" aria-hidden="true" /> : <MessageSquare className="size-3" aria-hidden="true" />}
                              {item.kind === 'mention' ? 'Mention' : 'Comment'}
                            </span>
                            <SentimentTag sentiment={item.sentiment} />
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </section>

          <section aria-label="Conversation" className={cn('min-h-0 flex-col', selected ? 'flex' : 'hidden md:flex')}>
            {selected ? (
              <>
                <div className="flex items-center gap-2 border-b border-line p-3">
                  <Button variant="ghost" size="icon" className="md:hidden" onClick={() => select(null)} aria-label="Back to messages">
                    <ChevronLeft className="size-5" aria-hidden="true" />
                  </Button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{selected.authorName}</p>
                    <p className="truncate text-xs text-muted">
                      {selected.authorHandle} · {channelsById.get(selected.channelId)?.handle}
                    </p>
                  </div>
                  <SentimentTag sentiment={selected.sentiment} />
                  {can(role, 'comment') && (
                    <Button size="sm" onClick={() => setResolved(selected, !selected.resolved)} disabled={update.isPending}>
                      {selected.resolved ? (
                        <>
                          <RotateCcw className="size-4" aria-hidden="true" /> Reopen
                        </>
                      ) : (
                        <>
                          <CheckCheck className="size-4" aria-hidden="true" /> Resolve
                        </>
                      )}
                    </Button>
                  )}
                </div>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                  {selected.postCaption && (
                    <p className="rounded-card border border-line bg-surface-2 p-3 text-sm text-muted">
                      <span className="mb-1 block text-xs font-medium tracking-wide uppercase">On your post</span>
                      {selected.postCaption}
                      {selected.postCaption.length >= 120 && '…'}
                    </p>
                  )}
                  <div className="flex gap-3">
                    <Avatar name={selected.authorName} />
                    <div className="rounded-card bg-surface-2 p-3 text-sm">{selected.body}</div>
                  </div>
                  {selected.replies.map((r) => (
                    <div key={r.id} className="flex flex-row-reverse gap-3">
                      <Avatar name={usersById.get(r.authorId)?.name ?? 'Team'} />
                      <div className="rounded-card bg-accent-soft p-3 text-sm">
                        <p>{r.body}</p>
                        <p className="mt-1 text-xs text-muted">{usersById.get(r.authorId)?.name ?? 'Team'} · {ago(r.createdAt)} ago</p>
                      </div>
                    </div>
                  ))}
                </div>

                {canReply ? (
                  <form onSubmit={send} className="border-t border-line p-3">
                    <label htmlFor="inbox-reply" className="sr-only">
                      Reply to {selected.authorName}
                    </label>
                    <textarea
                      id="inbox-reply"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={3}
                      placeholder={`Reply to ${selected.authorName}…`}
                      className="w-full resize-none rounded-ctl border border-line bg-surface p-2 text-sm"
                    />
                    <div className="mt-2 flex justify-end">
                      <Button type="submit" variant="primary" size="sm" disabled={!draft.trim() || reply.isPending}>
                        {reply.isPending ? 'Sending…' : 'Reply'}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="border-t border-line p-3 text-sm text-muted">View-only access: you can read messages but not reply.</p>
                )}
              </>
            ) : (
              <EmptyState Icon={MessageSquare} title="Pick a message" description="Choose a comment or mention on the left to read it and reply." />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
