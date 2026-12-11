import { type DailyMetric } from '@llm-gateway/shared';
import { useState } from 'react';
import { ColumnChart } from '../charts/ColumnChart.js';
import { LineChart } from '../charts/LineChart.js';
import {
  formatCount,
  formatMs,
  formatUsd,
  latencySeries,
  type LatencyMetric,
  perDay,
} from '../data.js';

/** Categorical slots in fixed order; a model keeps its slot whatever the filter. */
const SLOTS = 8;
export const modelColor = (index: number) => `var(--series-${index + 1})`;

const METRICS: Array<{ id: LatencyMetric; label: string }> = [
  { id: 'latency_p50_ms', label: 'Latency p50' },
  { id: 'latency_p95_ms', label: 'Latency p95' },
  { id: 'ttft_p50_ms', label: 'TTFT p50' },
  { id: 'ttft_p95_ms', label: 'TTFT p95' },
];

interface Props {
  rows: DailyMetric[];
  days: string[];
  /** Every model in the range, in color order. */
  allModels: string[];
  /** Models left after the filter. */
  models: string[];
}

const tickMs = (ms: number) => (ms === 0 ? '0' : ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`);
const tickUsd = (n: number) => (n === 0 ? '$0' : `$${Number(n.toPrecision(2))}`);

export function Charts({ rows, days, allModels, models }: Props) {
  const [metric, setMetric] = useState<LatencyMetric>('latency_p95_ms');
  const daily = perDay(rows, days);
  const shown = models.filter((m) => allModels.indexOf(m) < SLOTS);
  const hidden = models.length - shown.length;
  const metricLabel = METRICS.find((m) => m.id === metric)?.label ?? '';

  return (
    <section className="charts" aria-label="Charts">
      <div className="card">
        <div className="chart-head">
          <div>
            <h2>Requests per day</h2>
            <p className="small muted">By outcome. Cache hits never reach the model.</p>
          </div>
        </div>
        <ColumnChart
          title="Requests per day by outcome"
          days={days}
          series={[
            {
              label: 'Answered by model',
              color: 'var(--series-1)',
              values: daily.map((d) => d.modelOk),
            },
            {
              label: 'From cache',
              color: 'var(--series-2)',
              values: daily.map((d) => d.cacheHits),
            },
            { label: 'Errors', color: 'var(--critical)', values: daily.map((d) => d.errors) },
          ]}
          format={formatCount}
          totalLabel="Requests"
        />
      </div>

      <div className="card">
        <div className="chart-head">
          <div>
            <h2>Reference cost per day</h2>
            <p className="small muted">List-price estimate in USD, not an invoice.</p>
          </div>
        </div>
        <ColumnChart
          title="Reference cost per day in USD"
          days={days}
          series={[
            {
              label: 'Reference cost',
              color: 'var(--series-1)',
              values: daily.map((d) => d.costUsd),
            },
          ]}
          format={formatUsd}
          formatTick={tickUsd}
        />
      </div>

      <div className="card wide">
        <div className="chart-head">
          <div>
            <h2>
              {metricLabel} per day{shown.length === 1 ? `, ${shown[0] ?? ''}` : ''}
            </h2>
            <p className="small muted">
              One line per model: percentiles cannot be added across models. Errors and cache hits
              are left out.
            </p>
          </div>
          <div className="segmented" role="group" aria-label="Latency measure">
            {METRICS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={metric === m.id}
                onClick={() => setMetric(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <LineChart
          title={`${metricLabel} per day by model`}
          days={days}
          series={latencySeries(rows, shown, days, metric).map((s) => ({
            label: s.model,
            color: modelColor(allModels.indexOf(s.model)),
            values: s.values,
          }))}
          format={formatMs}
          formatTick={tickMs}
        />
        {hidden > 0 && (
          <p className="small muted">
            {hidden} more models are in the table below. Filter by model to chart one of them.
          </p>
        )}
      </div>
    </section>
  );
}
