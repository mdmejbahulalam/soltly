import type { Post, Role } from '@/types/domain';

export type Action = 'create' | 'schedule' | 'review' | 'comment' | 'manage' | 'billing';

/**
 * What each role may do. The mock API enforces the same table, so hiding a
 * button in the UI is never the only thing standing between a user and an action.
 */
const ALLOWED: Record<Action, readonly Role[]> = {
  create: ['owner', 'admin', 'editor'],
  schedule: ['owner', 'admin', 'editor'],
  review: ['owner', 'admin', 'approver'],
  comment: ['owner', 'admin', 'editor', 'approver'],
  /** Channels, team, brand kit. */
  manage: ['owner', 'admin'],
  /** The plan and invoices. */
  billing: ['owner'],
};

/** The rows of the "what can each role do" table, in the order they are shown. */
export const CAPABILITIES: { action: Action; label: string }[] = [
  { action: 'create', label: 'Write and edit posts' },
  { action: 'schedule', label: 'Schedule and publish' },
  { action: 'review', label: 'Approve or request changes' },
  { action: 'comment', label: 'Comment and reply' },
  { action: 'manage', label: 'Manage channels, team and brand' },
  { action: 'billing', label: 'Change the plan' },
];

export const ROLES: readonly Role[] = ['owner', 'admin', 'editor', 'approver', 'viewer'];

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  approver: 'Approver',
  viewer: 'Viewer',
};

export function can(role: Role, action: Action): boolean {
  return ALLOWED[action].includes(role);
}

/** Anyone who can change posts or review them. Viewers can only look. */
export function canChangePosts(role: Role): boolean {
  return can(role, 'create') || can(role, 'review');
}

export type ReviewDecision = { allowed: true } | { allowed: false; reason: string };

/**
 * Reviewing needs an approver, admin or owner, and nobody but the owner signs
 * off their own post (a second pair of eyes is the point of approval).
 */
export function reviewDecision(role: Role, userId: string, post: Pick<Post, 'authorId'>): ReviewDecision {
  if (!can(role, 'review')) {
    return { allowed: false, reason: 'Only approvers and admins can approve or request changes.' };
  }
  if (post.authorId === userId && role !== 'owner') {
    return { allowed: false, reason: "You wrote this post, so someone else needs to review it." };
  }
  return { allowed: true };
}
