import type { Post } from '@/types/domain';

export type ColumnId = 'draft' | 'in_review' | 'approved' | 'scheduled';

export interface ColumnMeta {
  id: ColumnId;
  label: string;
  hint: string;
}

/** The approval pipeline, left to right. */
export const COLUMNS: readonly ColumnMeta[] = [
  { id: 'draft', label: 'Draft', hint: 'Being written' },
  { id: 'in_review', label: 'In review', hint: 'Waiting for an approver' },
  { id: 'approved', label: 'Approved', hint: 'Ready to schedule' },
  { id: 'scheduled', label: 'Scheduled', hint: 'Queued to publish' },
];

/** Which column a post belongs in. Published, failed and past-due posts are not part of review. */
export function columnFor(post: Post, now: Date = new Date()): ColumnId | null {
  switch (post.status) {
    case 'draft':
      return 'draft';
    case 'needs_approval':
      return 'in_review';
    case 'approved':
      return 'approved';
    case 'scheduled':
      return post.scheduledAt && new Date(post.scheduledAt) > now ? 'scheduled' : null;
    default:
      return null;
  }
}

const time = (iso: string | undefined, fallback: number) => (iso ? new Date(iso).getTime() : fallback);

/** Longest-waiting review first; otherwise soonest publish time first; drafts newest first. */
const SORT: Record<ColumnId, (a: Post, b: Post) => number> = {
  draft: (a, b) => time(b.updatedAt, 0) - time(a.updatedAt, 0),
  in_review: (a, b) => time(a.submittedAt ?? a.updatedAt, 0) - time(b.submittedAt ?? b.updatedAt, 0),
  approved: (a, b) => time(a.scheduledAt, Infinity) - time(b.scheduledAt, Infinity),
  scheduled: (a, b) => time(a.scheduledAt, Infinity) - time(b.scheduledAt, Infinity),
};

export function groupByColumn(posts: Post[], now: Date = new Date()): Record<ColumnId, Post[]> {
  const groups: Record<ColumnId, Post[]> = { draft: [], in_review: [], approved: [], scheduled: [] };
  for (const post of posts) {
    const column = columnFor(post, now);
    if (column) groups[column].push(post);
  }
  for (const column of COLUMNS) groups[column.id].sort(SORT[column.id]);
  return groups;
}

const HOUR = 60 * 60 * 1000;

/** A review that has waited longer than this is flagged as overdue. */
export const REVIEW_SLA_HOURS = 48;

/** When review was requested. Older data without `submittedAt` falls back to the last edit. */
export function waitingSince(post: Post): string {
  return post.submittedAt ?? post.updatedAt;
}

export function isOverdue(post: Post, now: Date = new Date()): boolean {
  return post.status === 'needs_approval' && now.getTime() - new Date(waitingSince(post)).getTime() > REVIEW_SLA_HOURS * HOUR;
}
