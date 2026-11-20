import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { SeriesPoint, Tile } from '@/lib/analytics';
import { describeDelta, formatTileValue } from './format';
import { Sparkline } from './Sparkline';

export function StatTile({ tile, series }: { tile: Tile; series: SeriesPoint[] }) {
  const delta = describeDelta(tile);
  const Icon = delta.direction === 'up' ? ArrowUpRight : delta.direction === 'down' ? ArrowDownRight : Minus;
  return (
    <div role="group" aria-label={tile.label} className="rounded-card border border-line bg-surface p-4">
      <p className="text-sm text-muted">{tile.label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{formatTileValue(tile)}</p>
      <p
        className={cn(
          'mt-1 inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium tabular-nums',
          delta.direction === 'up' && 'text-st-published',
          delta.direction === 'down' && 'text-st-failed',
          (delta.direction === 'flat' || delta.direction === 'none') && 'text-muted',
        )}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        <span aria-hidden="true">{delta.text}</span>
        <span className="sr-only">{delta.spoken}</span>
        {delta.direction !== 'none' && (
          <span className="hidden font-normal text-muted sm:inline" aria-hidden="true">
            vs previous
          </span>
        )}
      </p>
      <div className="mt-3">
        <Sparkline points={series} />
      </div>
    </div>
  );
}
