import { format, formatDistanceToNowStrict } from 'date-fns';
import { BadgeCheck, CalendarClock, Check, Hourglass, MessageSquare, TriangleAlert } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { cn } from '@/lib/cn';
import { STATUS } from '@/lib/status';
import { isOverdue, waitingSince, type ColumnId } from '@/lib/workflow';
import type { Channel, Post, User } from '@/types/domain';

interface Props {
  post: Post;
  column: ColumnId;
  channelsById: Map<string, Channel>;
  usersById: Map<string, User>;
  commentCount: number;
  /** Show a one-click Approve on the card. Only true when the current user may review this post. */
  canApprove: boolean;
  onOpen: () => void;
  onApprove: () => void;
}

const when = (iso: string) => format(new Date(iso), "EEE, MMM d '·' h:mm a");

/** The line that says where this post stands and who it is waiting on. */
function Standing({ post, column, usersById }: Pick<Props, 'post' | 'column' | 'usersById'>) {
  if (column === 'in_review') {
    const overdue = isOverdue(post);
    return (
      <span className={cn('inline-flex items-center gap-1 font-medium', overdue ? 'text-st-failed' : 'text-st-approval')}>
        {overdue ? (
          <TriangleAlert className="size-3.5" aria-hidden="true" />
        ) : (
          <Hourglass className="size-3.5" aria-hidden="true" />
        )}
        Waiting {formatDistanceToNowStrict(new Date(waitingSince(post)))}
        {overdue && ' · Overdue'}
      </span>
    );
  }
  if (column === 'approved') {
    const approver = post.approverId ? usersById.get(post.approverId)?.name : undefined;
    return (
      <span className="inline-flex items-center gap-1 text-st-scheduled">
        <BadgeCheck className="size-3.5" aria-hidden="true" />
        {approver ? `Approved by ${approver}` : 'Approved'}
      </span>
    );
  }
  if (column === 'scheduled') {
    return (
      <span className="inline-flex items-center gap-1 text-st-scheduled">
        <CalendarClock className="size-3.5" aria-hidden="true" />
        {post.scheduledAt ? when(post.scheduledAt) : 'Scheduled'}
      </span>
    );
  }
  return <span>Edited {formatDistanceToNowStrict(new Date(post.updatedAt), { addSuffix: true })}</span>;
}

export function ApprovalCard({
  post,
  column,
  channelsById,
  usersById,
  commentCount,
  canApprove,
  onOpen,
  onApprove,
}: Props) {
  const channels = post.channelIds.map((id) => channelsById.get(id)).filter((c): c is Channel => c !== undefined);
  const author = usersById.get(post.authorId)?.name ?? 'Someone';
  const showsTime = post.scheduledAt && (column === 'in_review' || column === 'approved');

  return (
    <li className={cn('rounded-card border border-l-[3px] border-line bg-surface', STATUS[post.status].border)}>
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className="block w-full rounded-card p-3 text-left transition-colors hover:bg-surface-2"
      >
        <span className="flex items-center gap-2">
          <span className="flex shrink-0 -space-x-1">
            {channels.slice(0, 3).map((c) => (
              <PlatformGlyph key={c.id} platform={c.platform} size="sm" />
            ))}
          </span>
          {showsTime && post.scheduledAt && (
            <span className="min-w-0 truncate text-xs text-muted">For {when(post.scheduledAt)}</span>
          )}
        </span>
        <span className="mt-2 line-clamp-3 block text-sm leading-snug">
          {post.caption || <span className="text-muted">Empty post</span>}
        </span>
        <span className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Avatar name={author} className="size-5 text-[10px]" />
          <span className="min-w-0 flex-1 truncate text-ink">{author}</span>
          {commentCount > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1" title={`${commentCount} comments`}>
              <MessageSquare className="size-3.5" aria-hidden="true" />
              <span className="sr-only">{commentCount} comments</span>
              <span aria-hidden="true">{commentCount}</span>
            </span>
          )}
        </span>
        <span className="mt-1.5 block text-xs text-muted">
          <Standing post={post} column={column} usersById={usersById} />
        </span>
      </button>
      {canApprove && (
        <div className="border-t border-line px-3 py-2">
          <Button variant="secondary" size="sm" onClick={onApprove} aria-label={`Approve: ${post.caption.slice(0, 40)}`}>
            <Check className="size-3.5" aria-hidden="true" />
            Approve
          </Button>
        </div>
      )}
    </li>
  );
}
