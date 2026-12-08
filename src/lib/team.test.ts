import { describe, expect, it } from 'vitest';
import { removeDecision } from './team';

describe('removeDecision', () => {
  const owner = { id: 'o', role: 'owner' as const };
  const admin = { id: 'a', role: 'admin' as const };
  it('lets the owner remove an editor or an admin', () => {
    expect(removeDecision(owner, { id: 'e', role: 'editor' }).allowed).toBe(true);
    expect(removeDecision(owner, admin).allowed).toBe(true);
  });
  it('lets an admin remove an editor but not another admin', () => {
    expect(removeDecision(admin, { id: 'e', role: 'editor' }).allowed).toBe(true);
    expect(removeDecision(admin, { id: 'b', role: 'admin' }).allowed).toBe(false);
  });
  it('never removes yourself or the owner, and editors cannot remove anyone', () => {
    expect(removeDecision(admin, admin).allowed).toBe(false);
    expect(removeDecision(admin, owner).allowed).toBe(false);
    expect(removeDecision({ id: 'e', role: 'editor' }, { id: 'v', role: 'viewer' }).allowed).toBe(false);
  });
});
