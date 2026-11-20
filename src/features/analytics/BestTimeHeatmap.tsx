import { bestTimes } from '@/lib/analytics';
import type { HeatCell } from '@/types/domain';
import { formatPercent } from './format';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const hourLabel = (h: number): string => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
const shortHour = (h: number): string => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`;

/** Weekday by hour, shaded by engagement rate. Built as a CSS grid, not a chart. */
export function BestTimeHeatmap({ cells, posts }: { cells: HeatCell[]; posts: number }) {
  if (cells.length === 0) {
    return <p className="py-6 text-center text-sm text-muted">No published posts yet, so there is nothing to compare.</p>;
  }

  const first = Math.min(6, ...cells.map((c) => c.hour));
  const last = Math.max(22, ...cells.map((c) => c.hour));
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const byKey = new Map(cells.map((c) => [`${c.day}-${c.hour}`, c]));
  const rates = cells.map((c) => c.rate);
  const low = Math.min(...rates);
  const span = Math.max(...rates) - low || 1;
  const best = bestTimes(cells);

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div
          role="group"
          aria-label="Engagement rate by weekday and hour of posting"
          className="grid min-w-[34rem] gap-[3px]"
          style={{ gridTemplateColumns: `3rem repeat(${hours.length}, minmax(0, 1fr))` }}
        >
          <span aria-hidden="true" />
          {hours.map((h) => (
            <span key={h} aria-hidden="true" className="text-center text-[10px] leading-4 text-muted">
              {(h - first) % 3 === 0 ? shortHour(h) : ''}
            </span>
          ))}
          {DAYS.map((name, day) => (
            <div key={name} className="contents">
              <span className="pr-1 text-right text-xs leading-6 text-muted" aria-hidden="true">
                {name.slice(0, 3)}
              </span>
              {hours.map((h) => {
                const cell = byKey.get(`${day}-${h}`);
                const label = cell
                  ? `${name} ${hourLabel(h)}: ${formatPercent(cell.rate, 2)} engagement from ${cell.posts} ${cell.posts === 1 ? 'post' : 'posts'}`
                  : `${name} ${hourLabel(h)}: no posts`;
                const strength = cell ? 18 + ((cell.rate - low) / span) * 82 : 0;
                return (
                  <span
                    key={h}
                    role="img"
                    aria-label={label}
                    title={label}
                    className="h-6 rounded-[4px] bg-surface-2"
                    style={cell ? { backgroundColor: `color-mix(in srgb, var(--accent) ${strength.toFixed(0)}%, var(--surface-2))` } : undefined}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5" aria-hidden="true">
          Lower
          <span className="h-2.5 w-20 rounded-full" style={{ background: 'linear-gradient(to right, color-mix(in srgb, var(--accent) 18%, var(--surface-2)), var(--accent))' }} />
          Higher
        </span>
        <span>Based on {posts} published {posts === 1 ? 'post' : 'posts'}. Blank means nothing was posted then.</span>
      </div>

      {best.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-medium">Best times to post</h3>
          <ol className="mt-2 flex flex-wrap gap-2">
            {best.map((c, i) => (
              <li key={`${c.day}-${c.hour}`} className="rounded-full border border-line bg-surface px-3 py-1 text-sm">
                <span className="font-medium">
                  {i + 1}. {DAYS[c.day]} {hourLabel(c.hour)}
                </span>{' '}
                <span className="text-muted tabular-nums">
                  {formatPercent(c.rate, 2)} · {c.posts} posts
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
