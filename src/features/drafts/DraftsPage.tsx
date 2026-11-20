import * as Popover from '@radix-ui/react-popover';
import { addDays, format, formatDistanceToNow } from 'date-fns';
import { CalendarClock, FileSpreadsheet, FileText, ListPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useChannels, usePosts, useQueueSlots, useUsers } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { nextQueueSlot } from '@/lib/queue';
import { toast } from '@/store/toasts';
import { useUI } from '@/store/ui';
import type { Channel, Post } from '@/types/domain';
import { usePostActions } from '../usePostActions';
import { BulkImportDialog } from './BulkImportDialog';
import { REAL_POSTS } from '@/lib/realChannels';

function defaultWhen(): string {
  const d = addDays(new Date(), 1);
  d.setHours(9, 0, 0, 0);
  return format(d, "yyyy-MM-dd'T'HH:mm");
}

/** A small date-time form in a popover. */
function ScheduleDraft({ onSchedule }: { onSchedule: (when: Date) => boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultWhen);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="secondary" size="sm">
          <CalendarClock className="size-3.5" aria-hidden="true" />
          Schedule…
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-30 w-72 rounded-card border border-line bg-surface p-4 shadow-float"
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const when = new Date(value);
              if (!Number.isNaN(when.getTime()) && onSchedule(when)) setOpen(false);
            }}
          >
            <div>
              <label htmlFor={id} className="text-xs font-medium text-muted">
                Publish at
              </label>
              <input
                id={id}
                type="datetime-local"
                step={300}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="mt-1 h-9 w-full rounded-ctl border border-line bg-canvas px-2 text-sm"
              />
            </div>
            <Button type="submit" variant="primary" size="sm" className="w-full justify-center">
              Schedule post
            </Button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

interface DraftCardProps {
  draft: Post;
  channelsById: Map<string, Channel>;
  authorName?: string;
  onAddToQueue: (draft: Post) => void;
}

function DraftCard({ draft, channelsById, authorName, onAddToQueue }: DraftCardProps) {
  const openComposer = useUI((s) => s.openComposer);
  const { schedule, deletePost } = usePostActions();
  const channels = draft.channelIds.map((id) => channelsById.get(id)).filter((c): c is Channel => c !== undefined);

  return (
    <li className="rounded-card border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="flex shrink-0 -space-x-1 pt-0.5">
          {channels.map((c) => (
            <PlatformGlyph key={c.id} platform={c.platform} />
          ))}
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-3 text-sm leading-relaxed">{draft.caption || <span className="text-muted">Empty draft</span>}</p>
          <p className="mt-1 text-xs text-muted">
            Edited {formatDistanceToNow(new Date(draft.updatedAt), { addSuffix: true })}
            {authorName ? ` by ${authorName}` : ''}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => openComposer({ post: draft })}>
          <Pencil className="size-3.5" aria-hidden="true" />
          Edit
        </Button>
        <ScheduleDraft onSchedule={(when) => schedule(draft, when)} />
        <Button variant="secondary" size="sm" onClick={() => onAddToQueue(draft)}>
          <ListPlus className="size-3.5" aria-hidden="true" />
          Add to queue
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto text-st-failed"
          aria-label="Delete draft"
          onClick={() => deletePost(draft)}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          Delete
        </Button>
      </div>
    </li>
  );
}

export default function DraftsPage() {
  const { data: posts = [], isLoading, isError, refetch } = usePosts();
  const { data: channels = [] } = useChannels();
  const { data: slots = [] } = useQueueSlots();
  const { data: users = [] } = useUsers();
  const openComposer = useUI((s) => s.openComposer);
  const { schedule } = usePostActions();

  const [bulkOpen, setBulkOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState<string | null>(null);
  const searchId = useId();

  const channelsById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);

  const allDrafts = useMemo(
    () => posts.filter((p) => p.status === 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [posts],
  );
  const drafts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allDrafts.filter(
      (d) =>
        (!channelFilter || d.channelIds.includes(channelFilter)) &&
        (!needle || d.caption.toLowerCase().includes(needle)),
    );
  }, [allDrafts, query, channelFilter]);

  function addToQueue(draft: Post) {
    const next = nextQueueSlot(slots, draft.channelIds, posts);
    if (!next) {
      toast({
        title: 'No open queue slot',
        description: 'Add posting times for this draft’s channels on the Queue page, or pick a time instead.',
      });
      return;
    }
    schedule(draft, next.date, next.slot);
  }

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <BulkImportDialog open={bulkOpen} onClose={() => setBulkOpen(false)} />
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="text-xl font-semibold tracking-tight">Drafts</h1>
            <p className="text-sm text-muted">Ideas and unfinished posts, ready when you are.</p>
          </div>
          {REAL_POSTS && (
            <Button variant="secondary" onClick={() => setBulkOpen(true)}>
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              Bulk import
            </Button>
          )}
          <Button variant="primary" onClick={() => openComposer()}>
            <Plus className="size-4" aria-hidden="true" />
            New draft
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <label htmlFor={searchId} className="sr-only">
              Search drafts
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search drafts"
              className="h-9 w-full rounded-ctl border border-line bg-surface pr-3 pl-9 text-sm placeholder:text-muted"
            />
          </div>
          <div role="group" aria-label="Filter by channel" className="flex flex-wrap gap-1.5">
            {channels.map((channel) => {
              const pressed = channelFilter === channel.id;
              return (
                <button
                  key={channel.id}
                  type="button"
                  aria-pressed={pressed}
                  title={channel.handle}
                  onClick={() => setChannelFilter(pressed ? null : channel.id)}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface py-0 pr-3 pl-1.5 text-xs font-medium transition-colors hover:bg-surface-2',
                    pressed && 'border-accent bg-accent-soft text-accent hover:bg-accent-soft',
                  )}
                >
                  <PlatformGlyph platform={channel.platform} size="sm" />
                  {channel.handle}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5">
          {isLoading ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading drafts">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-28" />
              ))}
            </div>
          ) : isError ? (
            <EmptyState
              Icon={FileText}
              title="Couldn't load your drafts"
              description="Something went wrong while fetching posts."
              action={<Button onClick={() => refetch()}>Retry</Button>}
            />
          ) : allDrafts.length === 0 ? (
            <EmptyState
              Icon={FileText}
              title="No drafts yet"
              description="Save a post as a draft from the composer and it will show up here."
              action={
                <Button variant="primary" onClick={() => openComposer()}>
                  Create a post
                </Button>
              }
            />
          ) : drafts.length === 0 ? (
            <EmptyState
              Icon={Search}
              title="No drafts match"
              description="Try a different search or clear the channel filter."
              action={
                <Button
                  onClick={() => {
                    setQuery('');
                    setChannelFilter(null);
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              <p className="mb-3 text-xs text-muted" aria-live="polite">
                {drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}
              </p>
              <ul className="space-y-3">
                {drafts.map((draft) => (
                  <DraftCard
                    key={draft.id}
                    draft={draft}
                    channelsById={channelsById}
                    authorName={usersById.get(draft.authorId)}
                    onAddToQueue={addToQueue}
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
