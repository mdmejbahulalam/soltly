import type { Tile } from '@/lib/analytics';

const whole = new Intl.NumberFormat('en');
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** 1,234 up to 9,999, then 12.3K, 4.5M. */
export const formatCount = (n: number): string => (Math.abs(n) < 10_000 ? whole.format(Math.round(n)) : compact.format(n));

export const formatPercent = (ratio: number, digits = 1): string => `${(ratio * 100).toFixed(digits)}%`;

export function formatTileValue(tile: Pick<Tile, 'id' | 'value'>): string {
  return tile.id === 'engagementRate' ? formatPercent(tile.value, 2) : formatCount(tile.value);
}

export interface DeltaText {
  direction: 'up' | 'down' | 'flat' | 'none';
  /** Short, for the chip: "+12.4%" or "+0.6 pts". */
  text: string;
  /** Complete, for screen readers. */
  spoken: string;
}

export function describeDelta(tile: Pick<Tile, 'delta' | 'deltaUnit'>): DeltaText {
  if (tile.delta === null) {
    return { direction: 'none', text: 'No earlier data', spoken: 'No data from the previous period to compare with' };
  }
  const value = tile.deltaUnit === 'percent' ? tile.delta * 100 : tile.delta;
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  const unit = tile.deltaUnit === 'percent' ? '%' : ' pts';
  if (rounded === 0) return { direction: 'flat', text: `0${unit}`, spoken: 'Unchanged from the previous period' };
  const up = value > 0;
  return {
    direction: up ? 'up' : 'down',
    text: `${up ? '+' : '−'}${rounded}${unit}`,
    spoken: `${up ? 'Up' : 'Down'} ${rounded}${tile.deltaUnit === 'percent' ? ' percent' : ' percentage points'} from the previous period`,
  };
}
