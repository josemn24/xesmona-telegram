// Small charts in plain HTML and SVG, coloured from the Telegram theme (index.css): no chart
// library for a handful of bars and one line.
import { formatCount, share } from './format';

export const SERIES = [
  'var(--color-admin-1)',
  'var(--color-admin-2)',
  'var(--color-admin-3)',
  'var(--color-admin-4)',
];

export interface Part {
  label: string;
  value: number;
}

/** One 100% bar split into parts, with a legend of counts and shares. */
export function StackedBar({ parts }: { parts: Part[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div>
      <div className="bg-tg-surface-strong flex h-3 overflow-hidden rounded-full" aria-hidden>
        {total > 0 &&
          parts.map((part, i) => (
            <div
              key={part.label}
              style={{
                width: `${(part.value / total) * 100}%`,
                background: SERIES[i % SERIES.length],
              }}
            />
          ))}
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {parts.map((part, i) => (
          <li key={part.label} className="flex items-center gap-2">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: SERIES[i % SERIES.length] }}
            />
            <span className="flex-1">{part.label}</span>
            <span className="tabular-nums">{formatCount(part.value)}</span>
            <span className="text-tg-hint w-10 text-right tabular-nums">
              {share(part.value, total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface SplitRow {
  label: string;
  values: [number, number];
}

/** A bar per row, two series side by side, all on the same scale. */
export function SplitBars({ rows, series }: { rows: SplitRow[]; series: [string, string] }) {
  const max = Math.max(1, ...rows.map((row) => row.values[0] + row.values[1]));
  return (
    <div>
      <ul className="space-y-2.5">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="mb-1 flex justify-between text-sm">
              <span>{row.label}</span>
              <span className="tabular-nums">{formatCount(row.values[0] + row.values[1])}</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
              {row.values.map((value, i) => (
                <div key={i} style={{ width: `${(value / max) * 100}%`, background: SERIES[i] }} />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="text-tg-hint mt-3 flex gap-4 text-xs">
        {series.map((label, i) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: SERIES[i] }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

const WIDTH = 320;
const HEIGHT = 110;
const PAD = 8;

/** A line over evenly spaced points, with the first and last labels and the peak. */
export function Line({ points }: { points: { label: string; value: number }[] }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const step = points.length > 1 ? (WIDTH - 2 * PAD) / (points.length - 1) : 0;
  const xy = points.map((p, i) => [
    PAD + i * step,
    HEIGHT - PAD - (p.value / max) * (HEIGHT - 2 * PAD),
  ]);
  const line = xy.map(([x, y]) => `${x},${y}`).join(' ');
  const area = `${PAD},${HEIGHT - PAD} ${line} ${PAD + (points.length - 1) * step},${HEIGHT - PAD}`;
  const peak = points.reduce((best, p, i) => (p.value > (points[best]?.value ?? -1) ? i : best), 0);
  const last = points.at(-1);
  return (
    <figure>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full"
        role="img"
        aria-label={points.map((p) => `${p.label}: ${p.value}`).join(', ')}
      >
        <polygon points={area} style={{ fill: 'var(--color-admin-1)', opacity: 0.15 }} />
        <polyline
          points={line}
          fill="none"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          style={{ stroke: 'var(--color-admin-1)' }}
        />
        {xy.map(([x, y], i) => (
          <circle
            key={points[i]?.label}
            cx={x}
            cy={y}
            r={i === peak || i === xy.length - 1 ? 4 : 2.5}
            style={{ fill: 'var(--color-admin-1)' }}
          />
        ))}
      </svg>
      <figcaption className="text-tg-hint mt-1 flex justify-between text-xs">
        <span>{points[0]?.label}</span>
        <span>
          peak {formatCount(points[peak]?.value ?? 0)} · {points[peak]?.label}
        </span>
        <span>
          {last?.label}: {formatCount(last?.value ?? 0)}
        </span>
      </figcaption>
    </figure>
  );
}
