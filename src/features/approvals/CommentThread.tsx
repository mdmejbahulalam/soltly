import { formatDistanceToNowStrict } from 'date-fns';
import { BadgeCheck, MessageSquare, RotateCcw } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { ApiError, useAddComment, useComments, useUsers } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/store/toasts';
import type { Comment } from '@/types/domain';

const ago = (iso: string) => formatDistanceToNowStrict(new Date(iso), { addSuffix: true });

function Entry({ comment, name }: { comment: Comment; name: string }) {
  if (comment.kind === 'approved') {
    return (
      <li className="flex items-center gap-2 text-sm text-st-published">
        <BadgeCheck className="size-4 shrink-0" aria-hidden="true" />
        <span>
          <strong className="font-medium">{name}</strong> approved this post
          <span className="text-muted"> · {ago(comment.createdAt)}</span>
        </span>
      </li>
    );
  }

  const decision = comment.kind === 'changes_requested';
  return (
    <li className="flex gap-2.5">
      <Avatar name={name} className="mt-0.5 size-7 text-[11px]" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">
          <strong className="font-medium text-ink">{name}</strong> · {ago(comment.createdAt)}
        </p>
        <div className="mt-1 rounded-ctl border border-line bg-canvas px-3 py-2 text-sm">
          {decision && (
            <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-st-approval">
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Requested changes
            </p>
          )}
          <p className="break-words whitespace-pre-wrap">{comment.body}</p>
        </div>
      </div>
    </li>
  );
}

interface Props {
  postId: string;
  canComment: boolean;
}

/** Comments and review decisions for one post, oldest first, with a box to reply. */
export function CommentThread({ postId, canComment }: Props) {
  const { data: comments = [], isLoading, isError, refetch } = useComments();
  const { data: users = [] } = useUsers();
  const { mutate: add, isPending } = useAddComment();
  const [draft, setDraft] = useState('');
  const fieldId = useId();

  const names = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);
  const thread = useMemo(
    () => comments.filter((c) => c.postId === postId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [comments, postId],
  );

  function submit() {
    const body = draft.trim();
    if (!body || isPending) return;
    add(
      { postId, body },
      {
        onSuccess: () => setDraft(''),
        onError: (e) =>
          toast({
            title: "Couldn't post your comment",
            description: e instanceof ApiError && e.status === 403 ? e.message : 'Your text is still in the box.',
          }),
      },
    );
  }

  return (
    <section aria-labelledby={`${fieldId}-h`}>
      <h3 id={`${fieldId}-h`} className="flex items-center gap-1.5 text-sm font-semibold">
        <MessageSquare className="size-4 text-muted" aria-hidden="true" />
        Discussion
      </h3>

      <div className="mt-3">
        {isLoading ? (
          <Skeleton className="h-16" />
        ) : isError ? (
          <p className="text-sm text-muted">
            Couldn't load comments.{' '}
            <button type="button" className="font-medium text-accent underline" onClick={() => refetch()}>
              Try again
            </button>
          </p>
        ) : thread.length === 0 ? (
          <p className="text-sm text-muted">No comments yet.</p>
        ) : (
          <ol className="space-y-3" aria-live="polite">
            {thread.map((c) => (
              <Entry key={c.id} comment={c} name={names.get(c.authorId) ?? 'Someone'} />
            ))}
          </ol>
        )}
      </div>

      {canComment ? (
        <form
          className="mt-4 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label htmlFor={fieldId} className="sr-only">
            Add a comment
          </label>
          <textarea
            id={fieldId}
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Add a comment…"
            className="w-full resize-none rounded-ctl border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted"
          />
          <div className="flex justify-end">
            <Button type="submit" variant="secondary" size="sm" disabled={!draft.trim() || isPending}>
              {isPending ? 'Posting…' : 'Comment'}
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-4 text-xs text-muted">View-only access: you can read the discussion but not reply.</p>
      )}
    </section>
  );
}
