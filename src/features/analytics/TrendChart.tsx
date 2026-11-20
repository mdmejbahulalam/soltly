import { format, parseISO } from 'date-fns';
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, formatPercent } from './format';

export interface TrendPoint {
  date: string;
  value: number;
  /** The same day of the previous period (by position), if there is one. */
  previous?: number;
  previousDate?: string;
}

interface Props {
  data: TrendPoint[];
  label: string;
  /** Rates are shown as percentages, counts as whole numbers. */
  isRate?: boolean;
}

const day = (iso: string) => format(parseISO(iso), 'MMM d');

interface TipProps {
  active?: boolean;
  payload?: { payload: TrendPoint }[];
}

function Tip({ active, payload, label, isRate }: TipProps & { label: string; isRate: boolean }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const fmt = (n: number) => (isRate ? formatPercent(n, 2) : formatCount(n));
  return (
    <div className="rounded-ctl border border-line bg-surface px-3 py-2 text-xs shadow-float">
      <p className="font-medium">{format(parseISO(point.date), 'EEE, MMM d')}</p>
      <p className="mt-1 tabular-nums">
        <span className="text-muted">{label}: </span>
        {fmt(point.value)}
      </p>
      {point.previous !== undefined && point.previousDate && (
        <p className="tabular-nums text-muted">
          {day(point.previousDate)}: {fmt(point.previous)}
        </p>
      )}
    </div>
  );
}

/** Daily line for the chosen measure, with the previous period dashed behind it. */
export function TrendChart({ data, label, isRate = false }: Props) {
  const hasPrevious = data.some((p) => p.previous !== undefined);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-accent" aria-hidden="true" />
          This period
        </span>
        {hasPrevious && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-muted" aria-hidden="true" />
            Previous period
          </span>
        )}
      </div>
      <div className="h-64 w-full sm:h-72">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis
              dataKey="date"
              tickFormatter={day}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              minTickGap={32}
              tickMargin={8}
            />
            <YAxis
              width={44}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              tickFormatter={(v: number) => (isRate ? formatPercent(v, 1) : formatCount(v))}
              allowDecimals={isRate}
            />
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
              content={(props) => (
                <Tip
                  active={props.active}
                  payload={props.payload as unknown as TipProps['payload']}
                  label={label}
                  isRate={isRate}
                />
              )}
            />
            {hasPrevious && (
              <Line
                type="monotone"
                dataKey="previous"
                stroke="var(--muted)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
              />
            )}
            <Area
              type="monotone"
              dataKey="value"
              stroke="var(--accent)"
              strokeWidth={2}
              fill="url(#trend-fill)"
              dot={false}
              activeDot={{ r: 4, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {/* The same numbers as a table, for anyone who can't read the chart. */}
      <table className="sr-only">
        <caption>{label} by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">{label}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.date}>
              <th scope="row">{day(p.date)}</th>
              <td>{isRate ? formatPercent(p.value, 2) : formatCount(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
