import { CheckCircle2, Eye } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useChannels, useComments, usePosts, useUsers } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { can, reviewDecision, ROLE_LABEL } from '@/lib/permissions';
import { COLUMNS, groupByColumn, type ColumnId } from '@/lib/workflow';
import { useSession } from '@/store/session';
import { ApprovalCard } from './ApprovalCard';
import { ApprovalDrawer } from './ApprovalDrawer';
import { useApprovalActions } from './useApprovalActions';

const EMPTY: Record<ColumnId, string> = {
  draft: 'No drafts right now.',
  in_review: 'Nothing is waiting for review.',
  approved: 'No approved posts waiting to be scheduled.',
  scheduled: 'Nothing upcoming is scheduled.',
};

/** Columns can be long (every upcoming scheduled post is in one), so show a few and offer the rest. */
const VISIBLE = 6;

type Scope = 'all' | 'mine';

export default function ApprovalsPage() {
  const [params, setParams] = useSearchParams();
  const { data: posts = [], isLoading, isError, refetch } = usePosts();
  const { data: channels = [] } = useChannels();
  const { data: users = [] } = useUsers();
  const { data: comments = [] } = useComments();
  const { approve } = useApprovalActions();
  const role = useSession((s) => s.role);
  const userId = useSession((s) => s.userId);

  const [scope, setScope] = useState<Scope>('all');
  const [mobileColumn, setMobileColumn] = useState<ColumnId>('in_review');
  const [expanded, setExpanded] = useState<ReadonlySet<ColumnId>>(new Set());

  const channelsById = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const commentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of comments) if (c.kind !== 'approved') counts.set(c.postId, (counts.get(c.postId) ?? 0) + 1);
    return counts;
  }, [comments]);

  const groups = useMemo(
    () => groupByColumn(scope === 'mine' ? posts.filter((p) => p.authorId === userId) : posts),
    [posts, scope, userId],
  );
  const waitingForMe = groups.in_review.filter((p) => reviewDecision(role, userId, p).allowed).length;

  const selectedId = params.get('post');
  const selected = selectedId ? posts.find((p) => p.id === selectedId) : undefined;
  const openPost = (id: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('post', id);
        else next.delete('post');
        return next;
      },
      { replace: true },
    );

  const total = COLUMNS.reduce((n, c) => n + groups[c.id].length, 0);

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="mr-auto">
            <h1 className="text-xl font-semibold tracking-tight">Approvals</h1>
            <p className="text-sm text-muted">Draft → In review → Approved → Scheduled.</p>
          </div>

          {can(role, 'review') && waitingForMe > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-st-approval/10 px-3 py-1 text-sm font-medium text-st-approval">
              {waitingForMe} waiting for your review
            </span>
          )}

          <div role="group" aria-label="Whose posts" className="flex rounded-ctl border border-line p-0.5 text-sm">
            {(['all', 'mine'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => setScope(value)}
                className={cn(
                  'h-8 rounded-[6px] px-3 font-medium transition-colors',
                  scope === value ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink',
                )}
              >
                {value === 'all' ? 'Everyone' : 'My posts'}
              </button>
            ))}
          </div>
        </div>

        {role === 'viewer' && (
          <p className="mt-4 flex items-center gap-2 rounded-card border border-line bg-surface p-3 text-sm text-muted">
            <Eye className="size-4 shrink-0" aria-hidden="true" />
            You have view-only access ({ROLE_LABEL[role]}). You can read posts and the discussion, but not change them.
          </p>
        )}

        {/* Phones show one column at a time. */}
        <div role="tablist" aria-label="Stage" className="mt-4 flex gap-1 overflow-x-auto lg:hidden">
          {COLUMNS.map((column) => (
            <button
              key={column.id}
              role="tab"
              type="button"
              id={`tab-${column.id}`}
              aria-selected={mobileColumn === column.id}
              aria-controls={`panel-${column.id}`}
              onClick={() => setMobileColumn(column.id)}
              className={cn(
                'h-10 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors',
                mobileColumn === column.id
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-surface text-muted hover:text-ink',
              )}
            >
              {column.label} <span className="tabular-nums">{groups[column.id].length}</span>
            </button>
          ))}
        </div>

        {isError ? (
          <EmptyState
            Icon={CheckCircle2}
            title="Couldn't load approvals"
            description="Something went wrong while fetching posts."
            action={<Button onClick={() => refetch()}>Retry</Button>}
          />
        ) : (
          <div className="mt-4 grid items-start gap-4 lg:grid-cols-4">
            {COLUMNS.map((column) => {
              const items = groups[column.id];
              const open = expanded.has(column.id);
              const shown = open ? items : items.slice(0, VISIBLE);
              return (
                <section
                  key={column.id}
                  id={`panel-${column.id}`}
                  role="tabpanel"
                  aria-labelledby={`tab-${column.id}`}
                  className={cn('min-w-0 rounded-card bg-surface-2/60 p-2', mobileColumn === column.id ? 'block' : 'hidden', 'lg:block')}
                >
                  <header className="flex items-baseline gap-2 px-2 pt-1 pb-2">
                    <h2 className="shrink-0 text-sm font-semibold whitespace-nowrap">{column.label}</h2>
                    <span className="shrink-0 rounded-full bg-surface px-2 text-xs font-medium tabular-nums text-muted">
                      {isLoading ? '–' : items.length}
                    </span>
                    <span className="ml-auto truncate text-xs text-muted">{column.hint}</span>
                  </header>

                  {isLoading ? (
                    <div className="space-y-2" aria-busy="true" aria-label={`Loading ${column.label}`}>
                      <Skeleton className="h-28" />
                      <Skeleton className="h-28" />
                    </div>
                  ) : items.length === 0 ? (
                    <p className="rounded-card border border-dashed border-line px-3 py-6 text-center text-sm text-muted">
                      {total === 0 && scope === 'mine' ? 'You have no posts here.' : EMPTY[column.id]}
                    </p>
                  ) : (
                    <>
                      <ul className="space-y-2">
                        {shown.map((post) => (
                          <ApprovalCard
                            key={post.id}
                            post={post}
                            column={column.id}
                            channelsById={channelsById}
                            usersById={usersById}
                            commentCount={commentCounts.get(post.id) ?? 0}
                            canApprove={column.id === 'in_review' && reviewDecision(role, userId, post).allowed}
                            onOpen={() => openPost(post.id)}
                            onApprove={() => approve(post)}
                          />
                        ))}
                      </ul>
                      {items.length > VISIBLE && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-2 w-full justify-center"
                          aria-expanded={open}
                          onClick={() =>
                            setExpanded((prev) => {
                              const next = new Set(prev);
                              if (open) next.delete(column.id);
                              else next.add(column.id);
                              return next;
                            })
                          }
                        >
                          {open ? 'Show fewer' : `Show all ${items.length}`}
                        </Button>
                      )}
                    </>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      <ApprovalDrawer
        post={selected}
        channelsById={channelsById}
        usersById={usersById}
        onClose={() => openPost(null)}
      />
    </div>
  );
}
