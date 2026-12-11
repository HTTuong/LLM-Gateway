import { useState } from 'react';
import { formatDay } from '../data.js';
import { Legend } from './Legend.js';
import { columnPath, labelEvery, niceTicks } from './scale.js';
import { Tooltip } from './Tooltip.js';
import { useWidth } from './useWidth.js';

export interface ColumnSeries {
  label: string;
  color: string;
  values: number[];
}

interface Props {
  /** Accessible name of the chart. */
  title: string;
  days: string[];
  /** Stacked bottom to top in this order. */
  series: ColumnSeries[];
  format: (n: number) => string;
  /** Short axis format; defaults to `format`. */
  formatTick?: (n: number) => string;
  /** Shown as the last tooltip row when there are several series. */
  totalLabel?: string;
  height?: number;
}

const M = { top: 8, right: 8, bottom: 24, left: 52 };
const GAP = 2;

/** Stacked columns from one baseline: 24px max width, 2px surface gaps, rounded data-end. */
export function ColumnChart({
  title,
  days,
  series,
  format,
  formatTick = format,
  totalLabel = 'Total',
  height = 200,
}: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const totals = days.map((_, i) => series.reduce((n, s) => n + (s.values[i] ?? 0), 0));
  const ticks = niceTicks(Math.max(0, ...totals));
  const top = ticks.at(-1) ?? 1;
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = height - M.top - M.bottom;
  const band = days.length > 0 ? plotW / days.length : 0;
  const barW = Math.max(2, Math.min(24, band * 0.62));
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const every = labelEvery(days.length, plotW);

  const tooltipRows = (i: number) => {
    const rows = series.map((s) => ({
      label: s.label,
      value: format(s.values[i] ?? 0),
      color: s.color,
    }));
    if (series.length > 1)
      rows.push({ label: totalLabel, value: format(totals[i] ?? 0), color: '' });
    return rows;
  };

  return (
    <div className="chart">
      <Legend items={series.map((s) => ({ label: s.label, color: s.color, shape: 'rect' }))} />
      <div ref={ref} className="chart-box" onPointerLeave={() => setActive(null)}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={title}>
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={M.left}
                  x2={width - M.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'}
                  strokeWidth="1"
                  shapeRendering="crispEdges"
                />
                <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tick">
                  {formatTick(t)}
                </text>
              </g>
            ))}
            {days.map((day, i) => {
              const x = M.left + i * band + (band - barW) / 2;
              let base = 0;
              const parts = series
                .map((s) => ({ color: s.color, value: s.values[i] ?? 0 }))
                .filter((p) => p.value > 0);
              return (
                <g key={day}>
                  {parts.map((p, k) => {
                    const y0 = y(base);
                    base += p.value;
                    const y1 = y(base);
                    const last = k === parts.length - 1;
                    // The gap is taken from the top of every lower segment.
                    const h = Math.max(0, y0 - y1 - (last ? 0 : GAP));
                    return (
                      <path
                        key={p.color}
                        d={columnPath(x, y0 - h, barW, h, last)}
                        fill={p.color}
                        opacity={active === null || active === i ? 1 : 0.55}
                      />
                    );
                  })}
                  {i % every === 0 && (
                    <text x={x + barW / 2} y={height - 6} textAnchor="middle" className="tick">
                      {formatDay(day)}
                    </text>
                  )}
                  <rect
                    x={M.left + i * band}
                    y={M.top}
                    width={band}
                    height={plotH}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${formatDay(day)}: ${tooltipRows(i)
                      .map((r) => `${r.label} ${r.value}`)
                      .join(', ')}`}
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {active !== null && days[active] && (
          <Tooltip
            title={formatDay(days[active])}
            rows={tooltipRows(active)}
            x={M.left + active * band + band / 2}
            y={M.top}
            chartWidth={width}
          />
        )}
      </div>
    </div>
  );
}
