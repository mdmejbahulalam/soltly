import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { PLATFORMS } from '@/lib/platforms';
import type { PlatformTotals } from '@/lib/analytics';
import { formatCount, formatPercent } from './format';

/** Reach per platform as bars, with the engagement rate and clicks beside each. */
export function PlatformBars({ platforms }: { platforms: PlatformTotals[] }) {
  const max = Math.max(1, ...platforms.map((p) => p.reach));
  return (
    <ul className="space-y-4">
      {platforms.map((p) => (
        <li key={p.platform}>
          <div className="flex items-center gap-2 text-sm">
            <PlatformGlyph platform={p.platform} size="sm" />
            <span className="font-medium">{PLATFORMS[p.platform].label}</span>
            <span className="ml-auto tabular-nums">{formatCount(p.reach)}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, (p.reach / max) * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted tabular-nums">
            {formatPercent(p.rate, 2)} engagement · {formatCount(p.clicks)} clicks
          </p>
        </li>
      ))}
    </ul>
  );
}
