import { type DailyMetric } from '@llm-gateway/shared';
import { describe, expect, it } from 'vitest';
import {
  ALL_MODELS,
  dayRange,
  filterByModel,
  formatCount,
  formatMs,
  formatPercent,
  formatUsd,
  latencySeries,
  modelsOf,
  perDay,
  totals,
} from './data.js';

const row = (over: Partial<DailyMetric>): DailyMetric => ({
  day: '2026-12-10',
  model: 'qwen2.5:3b',
  requests: 10,
  errors: 1,
  input_tokens: 4000,
  output_tokens: 400,
  cost_usd: 0.0006,
  latency_p50_ms: 2000,
  latency_p95_ms: 6000,
  ttft_p50_ms: 400,
  ttft_p95_ms: 900,
  cache_hits: 3,
  schema_failures: 0,
  repairs: 0,
  retries: 2,
  fallbacks: 0,
  ...over,
});

const rows = [
  row({}),
  row({ day: '2026-12-11', requests: 5, errors: 0, cache_hits: 1, cost_usd: 0.0004 }),
  row({ model: 'qwen2.5:1.5b', requests: 2, errors: 0, cache_hits: 0, fallbacks: 2 }),
];

describe('dashboard data', () => {
  it('lists models in a stable order and filters by model', () => {
    expect(modelsOf(rows)).toEqual(['qwen2.5:1.5b', 'qwen2.5:3b']);
    expect(filterByModel(rows, ALL_MODELS)).toHaveLength(3);
    expect(filterByModel(rows, 'qwen2.5:1.5b')).toHaveLength(1);
  });

  it('builds the UTC day window ending today', () => {
    expect(dayRange(3, new Date('2026-12-11T23:30:00Z'))).toEqual([
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
  });

  it('sums totals and rates', () => {
    const t = totals(rows);
    expect(t).toMatchObject({ requests: 17, errors: 1, cacheHits: 4, retries: 6, fallbacks: 2 });
    expect(t.errorRate).toBeCloseTo(1 / 17);
    expect(t.cacheHitRate).toBeCloseTo(4 / 17);
    expect(totals([]).errorRate).toBeNull();
  });

  it('splits each day into model answers, cache hits and errors, with zero days', () => {
    const days = ['2026-12-09', '2026-12-10', '2026-12-11'];
    expect(perDay(rows, days)).toEqual([
      { day: '2026-12-09', modelOk: 0, cacheHits: 0, errors: 0, costUsd: 0 },
      { day: '2026-12-10', modelOk: 8, cacheHits: 3, errors: 1, costUsd: 0.0012 },
      { day: '2026-12-11', modelOk: 4, cacheHits: 1, errors: 0, costUsd: 0.0004 },
    ]);
  });

  it('keeps latency per model and leaves gaps for days without data', () => {
    const series = latencySeries(
      rows,
      ['qwen2.5:3b'],
      ['2026-12-09', '2026-12-10'],
      'latency_p95_ms',
    );
    expect(series).toEqual([{ model: 'qwen2.5:3b', values: [null, 6000] }]);
  });

  it('formats numbers for tiles and tooltips', () => {
    expect(formatCount(1284)).toBe('1,284');
    expect(formatCount(12_900)).toBe('12.9K');
    expect(formatPercent(0.0588)).toBe('5.9%');
    expect(formatPercent(0.25)).toBe('25%');
    expect(formatPercent(null)).toBe('n/a');
    expect(formatUsd(0.0001234)).toBe('$0.00012');
    expect(formatUsd(4.2)).toBe('$4.20');
    expect(formatMs(401)).toBe('401 ms');
    expect(formatMs(2150)).toBe('2.15 s');
  });
});
