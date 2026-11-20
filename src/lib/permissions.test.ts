import { describe, expect, it } from 'vitest';
import { can, canChangePosts, reviewDecision } from './permissions';

describe('can', () => {
  it('lets only editors and above write and schedule', () => {
    for (const role of ['owner', 'admin', 'editor'] as const) {
      expect(can(role, 'create')).toBe(true);
      expect(can(role, 'schedule')).toBe(true);
    }
    for (const role of ['approver', 'viewer'] as const) {
      expect(can(role, 'create')).toBe(false);
      expect(can(role, 'schedule')).toBe(false);
    }
  });

  it('lets only approvers, admins and the owner review', () => {
    expect(can('approver', 'review')).toBe(true);
    expect(can('admin', 'review')).toBe(true);
    expect(can('owner', 'review')).toBe(true);
    expect(can('editor', 'review')).toBe(false);
    expect(can('viewer', 'review')).toBe(false);
  });

  it('keeps viewers read-only, comments included', () => {
    expect(can('viewer', 'comment')).toBe(false);
    expect(can('editor', 'comment')).toBe(true);
    expect(canChangePosts('viewer')).toBe(false);
    expect(canChangePosts('approver')).toBe(true);
  });
});

describe('reviewDecision', () => {
  const post = { authorId: 'u_ben' };

  it('allows an approver to review someone else’s post', () => {
    expect(reviewDecision('approver', 'u_cam', post)).toEqual({ allowed: true });
  });

  it('refuses roles that cannot review, with a reason', () => {
    const decision = reviewDecision('editor', 'u_ava', post);
    expect(decision.allowed).toBe(false);
    expect(decision.allowed === false && decision.reason).toMatch(/approvers and admins/);
  });

  it('stops people reviewing their own post, except the owner', () => {
    expect(reviewDecision('approver', 'u_ben', post).allowed).toBe(false);
    expect(reviewDecision('admin', 'u_ben', post).allowed).toBe(false);
    expect(reviewDecision('owner', 'u_ben', post).allowed).toBe(true);
  });
});
