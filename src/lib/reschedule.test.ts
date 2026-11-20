import { describe, expect, it } from 'vitest';
import { canReschedule, statusAfterReschedule } from './reschedule';

describe('canReschedule', () => {
  it('blocks posts that are already published or publishing', () => {
    expect(canReschedule('published')).toBe(false);
    expect(canReschedule('publishing')).toBe(false);
  });

  it('allows everything else', () => {
    for (const status of ['draft', 'needs_approval', 'approved', 'scheduled', 'failed'] as const) {
      expect(canReschedule(status)).toBe(true);
    }
  });
});

describe('statusAfterReschedule', () => {
  it('puts failed and draft posts back in the schedule', () => {
    expect(statusAfterReschedule('failed')).toBe('scheduled');
    expect(statusAfterReschedule('draft')).toBe('scheduled');
  });

  it('keeps approval state', () => {
    expect(statusAfterReschedule('needs_approval')).toBe('needs_approval');
    expect(statusAfterReschedule('approved')).toBe('approved');
    expect(statusAfterReschedule('scheduled')).toBe('scheduled');
  });
});
