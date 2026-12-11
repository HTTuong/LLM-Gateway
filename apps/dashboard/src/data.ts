import { type DailyMetric } from '@llm-gateway/shared';

export const ALL_MODELS = '__all__';

/** Models in a stable order (by name), so each keeps its color when the filter changes. */
export function modelsOf(rows: DailyMetric[]): string[] {
  return [...new Set(rows.map((r) => r.model))].sort();
}

export function filterByModel(rows: DailyMetric[], model: string): DailyMetric[] {
  return model === ALL_MODELS ? rows : rows.filter((r) => r.model === model);
}

/** The UTC days of the window, oldest first, ending today: YYYY-MM-DD. */
export function dayRange(days: number, today: Date = new Date()): string[] {
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Array.from({ length: days }, (_, i) =>
    new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

export interface Totals {
  requests: number;
  errors: number;
  cacheHits: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  retries: number;
  fallbacks: number;
  /** Share of requests that failed; null without requests. */
  errorRate: number | null;
  cacheHitRate: number | null;
}

export function totals(rows: DailyMetric[]): Totals {
  const sum = (pick: (r: DailyMetric) => number) => rows.reduce((n, r) => n + pick(r), 0);
  const requests = sum((r) => r.requests);
  const errors = sum((r) => r.errors);
  const cacheHits = sum((r) => r.cache_hits);
  return {
    requests,
    errors,
    cacheHits,
    inputTokens: sum((r) => r.input_tokens),
    outputTokens: sum((r) => r.output_tokens),
    costUsd: sum((r) => r.cost_usd),
    retries: sum((r) => r.retries),
    fallbacks: sum((r) => r.fallbacks),
    errorRate: requests > 0 ? errors / requests : null,
    cacheHitRate: requests > 0 ? cacheHits / requests : null,
  };
}

export interface DayTotals {
  day: string;
  /** Successful requests answered by a model. */
  modelOk: number;
  cacheHits: number;
  errors: number;
  costUsd: number;
}

/** Sums the (already filtered) rows per day across models; days without data are zero. */
export function perDay(rows: DailyMetric[], days: string[]): DayTotals[] {
  return days.map((day) => {
    const t = totals(rows.filter((r) => r.day === day));
    return {
      day,
      modelOk: t.requests - t.errors - t.cacheHits,
      cacheHits: t.cacheHits,
      errors: t.errors,
      costUsd: t.costUsd,
    };
  });
}

export type LatencyMetric = 'latency_p50_ms' | 'latency_p95_ms' | 'ttft_p50_ms' | 'ttft_p95_ms';

export interface LatencySeries {
  model: string;
  /** One value per day of the window; null where the model has no data. */
  values: Array<number | null>;
}

/**
 * Percentiles cannot be added up across models, so latency is one line per model.
 * A day without requests is a gap, never a zero.
 */
export function latencySeries(
  rows: DailyMetric[],
  models: string[],
  days: string[],
  metric: LatencyMetric,
): LatencySeries[] {
  return models.map((model) => ({
    model,
    values: days.map(
      (day) => rows.find((r) => r.model === model && r.day === day)?.[metric] ?? null,
    ),
  }));
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('en-US');

export function formatCount(n: number): string {
  return n < 10_000 ? full.format(n) : compact.format(n);
}

export function formatPercent(rate: number | null): string {
  if (rate === null) return 'n/a';
  if (rate > 0 && rate < 0.001) return '<0.1%';
  return `${(rate * 100).toFixed(rate < 0.1 ? 1 : 0)}%`;
}

/** Reference costs are tiny, so small amounts keep significant digits. */
export function formatUsd(n: number): string {
  if (n === 0) return '$0';
  if (n < 0.01) return `$${n.toPrecision(2)}`;
  return `$${n.toFixed(2)}`;
}

export function formatMs(ms: number | null): string {
  if (ms === null) return 'n/a';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

/** "Dec 11" from YYYY-MM-DD, read as a UTC day. */
export function formatDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
