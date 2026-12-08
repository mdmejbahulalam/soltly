import { describe, expect, it } from 'vitest';
import { can } from './permissions';
import { roleChangeDecision, isEmail } from './team';
import { appendHashtags, mergeHashtags, normalizeHashtag, normalizeHex, textOn } from './brand';
import { downgradeBlockers, meterState, hasRoom } from './billing';

describe('manage and billing permissions', () => {
  it('lets admins manage but only the owner handle billing', () => {
    expect(can('admin', 'manage')).toBe(true);
    expect(can('editor', 'manage')).toBe(false);
    expect(can('admin', 'billing')).toBe(false);
    expect(can('owner', 'billing')).toBe(true);
  });
});

describe('roleChangeDecision', () => {
  const owner = { id: 'a', role: 'owner' as const };
  const admin = { id: 'b', role: 'admin' as const };
  it('blocks self-changes and owner changes', () => {
    expect(roleChangeDecision(owner, owner, 'editor').allowed).toBe(false);
    expect(roleChangeDecision(admin, owner, 'editor').allowed).toBe(false);
  });
  it('lets only the owner touch admins', () => {
    const editor = { id: 'c', role: 'editor' as const };
    expect(roleChangeDecision(admin, editor, 'admin').allowed).toBe(false);
    expect(roleChangeDecision(owner, editor, 'admin').allowed).toBe(true);
    expect(roleChangeDecision(admin, editor, 'viewer').allowed).toBe(true);
  });
  it('checks emails loosely', () => {
    expect(isEmail('a@b.co')).toBe(true);
    expect(isEmail('nope')).toBe(false);
  });
});

describe('brand helpers', () => {
  it('normalises hex colours', () => {
    expect(normalizeHex('abc')).toBe('#AABBCC');
    expect(normalizeHex('#12ab34')).toBe('#12AB34');
    expect(normalizeHex('xyz')).toBeNull();
  });
  it('picks readable text', () => {
    expect(textOn('#000000')).toBe('#FFFFFF');
    expect(textOn('#FFFFFF')).toBe('#000000');
  });
  it('cleans and merges hashtags without repeats', () => {
    expect(normalizeHashtag('##Slotly Tips!')).toBe('#SlotlyTips');
    expect(mergeHashtags(['#Slotly'], 'slotly, #New #new')).toEqual(['#Slotly', '#slotly'.length ? '#New' : '']);
  });
  it('appends only missing hashtags', () => {
    expect(appendHashtags('Hi #a', ['#a', '#b'])).toBe('Hi #a\n\n#b');
    expect(appendHashtags('Hi #a', ['#A'])).toBe('Hi #a');
  });
});

describe('billing helpers', () => {
  it('reports meters', () => {
    expect(meterState(3, 3).state).toBe('full');
    expect(meterState(8, 10).state).toBe('near');
    expect(meterState(1, null).state).toBe('unlimited');
    expect(hasRoom(3, 3)).toBe(false);
  });
  it('lists downgrade blockers', () => {
    const usage = { channels: 5, seats: 2, posts: 10 };
    expect(downgradeBlockers(usage, 'free')).toHaveLength(2);
    expect(downgradeBlockers(usage, 'pro')).toEqual([]);
  });
});
