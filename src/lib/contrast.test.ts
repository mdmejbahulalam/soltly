import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, readTokens } from './contrast';

const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
const light = readTokens(css.slice(css.indexOf(':root {'), css.indexOf("[data-theme='dark'] {")));
const dark = readTokens(css.slice(css.indexOf("[data-theme='dark'] {"), css.indexOf('@theme inline')));

const STATUS = ['st-draft', 'st-scheduled', 'st-approval', 'st-published', 'st-failed'] as const;

describe('contrast ratios (WCAG AA)', () => {
  it('reads both themes', () => {
    expect(light.canvas).toBeDefined();
    expect(dark.canvas).toBeDefined();
  });

  describe.each([
    ['light', light],
    ['dark', dark],
  ] as const)('%s theme', (_name, t) => {
    const ratio = (fg: string, bg: string) => contrastRatio(t[fg] as string, t[bg] as string);

    it('keeps body text readable', () => {
      for (const bg of ['canvas', 'surface', 'surface-2']) expect(ratio('ink', bg)).toBeGreaterThanOrEqual(7);
    });

    it('keeps muted text at 4.5:1 or better on every surface', () => {
      for (const bg of ['canvas', 'surface', 'surface-2']) expect(ratio('muted', bg)).toBeGreaterThanOrEqual(4.5);
    });

    it('keeps accent text and filled accent buttons readable', () => {
      expect(ratio('accent', 'surface')).toBeGreaterThanOrEqual(4.5);
      expect(ratio('accent', 'accent-soft')).toBeGreaterThanOrEqual(4.5);
      expect(ratio('accent-ink', 'accent')).toBeGreaterThanOrEqual(4.5);
    });

    it('keeps status colours readable as text on surfaces', () => {
      for (const s of STATUS) {
        expect(ratio(s, 'surface'), `${s} on surface`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(s, 'canvas'), `${s} on canvas`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('keeps borders and focus rings visible enough (3:1 for the focus ring)', () => {
      expect(ratio('accent', 'canvas')).toBeGreaterThanOrEqual(3);
      expect(ratio('accent', 'surface')).toBeGreaterThanOrEqual(3);
    });
  });
});
