import * as Dialog from '@radix-ui/react-dialog';
import { addDays, format, formatDistanceToNowStrict } from 'date-fns';
import { Check, Lock, Pencil, RotateCcw, Send, Undo2, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { can, reviewDecision } from '@/lib/permissions';
import { PLATFORMS } from '@/lib/platforms';
import { waitingSince } from '@/lib/workflow';
import { useSession } from '@/store/session';
import { useUI } from '@/store/ui';
import type { Channel, Post, User } from '@/types/domain';
import { usePostActions } from '../usePostActions';
import { CommentThread } from './CommentThread';
import { hasFutureTime, useApprovalActions } from './useApprovalActions';

interface Props {
  /** The post to show. The drawer is closed when this is undefined. */
  post: Post | undefined;
  channelsById: Map<string, Channel>;
  usersById: Map<string, User>;
  onClose: () => void;
}

export function ApprovalDrawer({ post, channelsById, usersById, onClose }: Props) {
  return (
    <Dialog.Root open={post !== undefined} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-surface shadow-float sm:max-w-md">
          {post && <Body key={post.id} post={post} channelsById={channelsById} usersById={usersById} onClose={onClose} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const when = (iso: string) => format(new Date(iso), 'EEE, MMM d, h:mm a');

function Locked({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-ctl border border-line bg-canvas p-3 text-sm text-muted">
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function defaultTime(post: Post): string {
  const base = hasFutureTime(post) && post.scheduledAt ? new Date(post.scheduledAt) : addDays(new Date(), 1);
  if (!hasFutureTime(post)) base.setHours(9, 0, 0, 0);
  return format(base, "yyyy-MM-dd'T'HH:mm");
}

function Body({ post, channelsById, usersById, onClose }: Props & { post: Post }) {
  const role = useSession((s) => s.role);
  const userId = useSession((s) => s.userId);
  const openComposer = useUI((s) => s.openComposer);
  const { unschedule } = usePostActions();
  const actions = useApprovalActions();

  const [writingNote, setWritingNote] = useState(false);
  const [note, setNote] = useState('');
  const [publishAt, setPublishAt] = useState(() => defaultTime(post));
  const noteId = useId();
  const timeId = useId();

  const channels = post.channelIds.map((id) => channelsById.get(id)).filter((c): c is Channel => c !== undefined);
  const customised = post.variants.filter((v) => v.caption !== undefined).map((v) => channelsById.get(v.channelId));
  const author = usersById.get(post.authorId)?.name ?? 'Someone';
  const approver = post.approverId ? usersById.get(post.approverId)?.name : undefined;

  const canEdit = can(role, 'create');
  const decision = reviewDecision(role, userId, post);

  function edit() {
    onClose();
    openComposer({ post });
  }

  const editButton = (
    <Button variant="secondary" onClick={edit}>
      <Pencil className="size-4" aria-hidden="true" />
      Edit
    </Button>
  );

  let controls: ReactNode;
  if (post.status === 'needs_approval') {
    controls = writingNote ? (
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!note.trim()) return;
          actions.requestChanges(post, note.trim());
          setWritingNote(false);
          setNote('');
        }}
      >
        <label htmlFor={noteId} className="text-sm font-medium">
          What needs to change?
        </label>
        <textarea
          id={noteId}
          autoFocus
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="The author sees this note in the discussion."
          className="w-full resize-none rounded-ctl border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted"
        />
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={!note.trim()}>
            Send back to draft
          </Button>
          <Button type="button" variant="ghost" onClick={() => setWritingNote(false)}>
            Cancel
          </Button>
        </div>
      </form>
    ) : (
      <div className="space-y-3">
        {decision.allowed ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => actions.approve(post)}>
              <Check className="size-4" aria-hidden="true" />
              Approve
            </Button>
            <Button variant="secondary" onClick={() => setWritingNote(true)}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Request changes
            </Button>
          </div>
        ) : (
          <Locked>{decision.reason}</Locked>
        )}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {editButton}
            <Button variant="ghost" onClick={() => actions.moveTo(post, 'draft')}>
              <Undo2 className="size-4" aria-hidden="true" />
              Withdraw
            </Button>
          </div>
        )}
      </div>
    );
  } else if (post.status === 'draft') {
    controls = canEdit ? (
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => actions.moveTo(post, 'needs_approval')}>
          <Send className="size-4" aria-hidden="true" />
          Request approval
        </Button>
        {editButton}
      </div>
    ) : (
      <Locked>Only editors, admins and the owner can send a draft for review.</Locked>
    );
  } else if (post.status === 'approved') {
    controls = canEdit ? (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const target = new Date(publishAt);
          if (!Number.isNaN(target.getTime())) actions.schedule(post, target);
        }}
      >
        <div>
          <label htmlFor={timeId} className="text-sm font-medium">
            Publish at
          </label>
          <input
            id={timeId}
            type="datetime-local"
            step={300}
            value={publishAt}
            onChange={(e) => setPublishAt(e.target.value)}
            className="mt-1 h-10 w-full rounded-ctl border border-line bg-canvas px-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary">
            Schedule
          </Button>
          {editButton}
        </div>
      </form>
    ) : (
      <Locked>Approved. An editor, admin or the owner can schedule it.</Locked>
    );
  } else if (post.status === 'scheduled') {
    controls = canEdit ? (
      <div className="flex flex-wrap gap-2">
        {editButton}
        <Button variant="ghost" onClick={() => unschedule(post)}>
          <Undo2 className="size-4" aria-hidden="true" />
          Move to drafts
        </Button>
      </div>
    ) : null;
  }

  return (
    <>
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <Dialog.Title className="text-base font-semibold">Review post</Dialog.Title>
          <Dialog.Description className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
            <StatusBadge status={post.status} />
            {post.scheduledAt && <span>· {when(post.scheduledAt)}</span>}
          </Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <Button variant="ghost" size="icon" className="-mt-1 -mr-2" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </Button>
        </Dialog.Close>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        <section aria-label="Post">
          <ul className="flex flex-wrap gap-1.5">
            {channels.map((c) => (
              <li
                key={c.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-line py-0.5 pr-2 pl-0.5 text-xs"
              >
                <PlatformGlyph platform={c.platform} size="sm" />
                {PLATFORMS[c.platform].label}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm leading-relaxed break-words whitespace-pre-wrap">
            {post.caption || <span className="text-muted">Empty post</span>}
          </p>
          {customised.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              Custom caption for {customised.map((c) => (c ? PLATFORMS[c.platform].label : 'a channel')).join(', ')}.
            </p>
          )}
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">Written by</dt>
            <dd>{author}</dd>
            {post.status === 'needs_approval' && (
              <>
                <dt className="text-muted">In review</dt>
                <dd>
                  {formatDistanceToNowStrict(new Date(waitingSince(post)))}
                  <span className="text-muted"> (since {when(waitingSince(post))})</span>
                </dd>
              </>
            )}
            {approver && (post.status === 'approved' || post.status === 'scheduled') && (
              <>
                <dt className="text-muted">Approved by</dt>
                <dd>{approver}</dd>
              </>
            )}
          </dl>
        </section>

        {controls && (
          <section aria-label="Actions">
            {controls}
          </section>
        )}

        <CommentThread postId={post.id} canComment={can(role, 'comment')} />
      </div>
    </>
  );
}
