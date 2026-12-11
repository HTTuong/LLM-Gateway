import { type KeyboardEvent, type PointerEvent, useState } from 'react';
import { formatDay } from '../data.js';
import { Legend } from './Legend.js';
import { labelEvery, niceTicks } from './scale.js';
import { Tooltip } from './Tooltip.js';
import { useWidth } from './useWidth.js';

export interface LineSeries {
  label: string;
  color: string;
  /** One value per day; null leaves a gap. */
  values: Array<number | null>;
}

interface Props {
  title: string;
  days: string[];
  series: LineSeries[];
  format: (n: number) => string;
  formatTick?: (n: number) => string;
  height?: number;
}

const M = { top: 10, right: 12, bottom: 24, left: 52 };

/** 2px lines with gaps for missing days, a crosshair that snaps to the nearest day. */
export function LineChart({
  title,
  days,
  series,
  format,
  formatTick = format,
  height = 220,
}: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const values = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const ticks = niceTicks(Math.max(0, ...values));
  const top = ticks.at(-1) ?? 1;
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = height - M.top - M.bottom;
  const step = days.length > 1 ? plotW / (days.length - 1) : 0;
  const x = (i: number) => M.left + (days.length > 1 ? i * step : plotW / 2);
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const every = labelEvery(days.length, plotW);

  const path = (vals: Array<number | null>) => {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i)},${y(v)} `;
      pen = true;
    });
    return d.trim();
  };

  /** Points with no neighbor on either side are invisible as lines, so they get a dot. */
  const isolated = (vals: Array<number | null>, i: number) =>
    vals[i] !== null && (vals[i - 1] ?? null) === null && (vals[i + 1] ?? null) === null;

  const nearest = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left - M.left;
    return Math.min(days.length - 1, Math.max(0, Math.round(step > 0 ? px / step : 0)));
  };

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (svg) setActive(nearest(e.clientX, svg.getBoundingClientRect()));
  };

  const onKey = (e: KeyboardEvent<SVGRectElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const delta = e.key === 'ArrowLeft' ? -1 : 1;
    setActive((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + delta)));
  };

  const lastIndex = (vals: Array<number | null>) => {
    for (let i = vals.length - 1; i >= 0; i--) if (vals[i] !== null) return i;
    return -1;
  };

  return (
    <div className="chart">
      <Legend items={series.map((s) => ({ label: s.label, color: s.color, shape: 'line' }))} />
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
            {days.map((day, i) =>
              i % every === 0 ? (
                <text key={day} x={x(i)} y={height - 6} textAnchor="middle" className="tick">
                  {formatDay(day)}
                </text>
              ) : null,
            )}
            {active !== null && (
              <line
                x1={x(active)}
                x2={x(active)}
                y1={M.top}
                y2={M.top + plotH}
                stroke="var(--axis)"
                strokeWidth="1"
                shapeRendering="crispEdges"
              />
            )}
            {series.map((s) => (
              <g key={s.label}>
                <path
                  d={path(s.values)}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {s.values.map((v, i) =>
                  v !== null &&
                  (i === active || i === lastIndex(s.values) || isolated(s.values, i)) ? (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(v)}
                      r="4"
                      fill={s.color}
                      stroke="var(--surface)"
                      strokeWidth="2"
                    />
                  ) : null,
                )}
              </g>
            ))}
            <rect
              x={M.left - step / 2}
              y={M.top}
              width={plotW + step}
              height={plotH}
              fill="transparent"
              tabIndex={0}
              aria-label={`${title}. Use the left and right arrow keys to read each day.`}
              onPointerMove={onMove}
              onKeyDown={onKey}
              onFocus={() => setActive((i) => i ?? days.length - 1)}
              onBlur={() => setActive(null)}
            />
          </svg>
        )}
        {active !== null && days[active] && (
          <Tooltip
            title={formatDay(days[active])}
            rows={series.map((s) => {
              const v = s.values[active] ?? null;
              return { label: s.label, value: v === null ? 'no data' : format(v), color: s.color };
            })}
            x={x(active)}
            y={M.top}
            chartWidth={width}
          />
        )}
      </div>
    </div>
  );
}
