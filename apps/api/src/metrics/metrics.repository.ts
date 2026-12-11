import { Injectable } from '@nestjs/common';
import { type DailyMetric } from '@llm-gateway/shared';
import { PrismaService } from '../db/prisma.service.js';

interface Row {
  day: string;
  model: string;
  requests: number;
  errors: number;
  input_tokens: bigint;
  output_tokens: bigint;
  cost_usd: number;
  latency_p50_ms: number | null;
  latency_p95_ms: number | null;
  ttft_p50_ms: number | null;
  ttft_p95_ms: number | null;
  cache_hits: number;
  schema_failures: number;
  repairs: number;
  retries: number;
  fallbacks: number;
}

const round = (n: number | null) => (n === null ? null : Math.round(n));

/**
 * Aggregates the request log per UTC day and model. Latency percentiles use successful,
 * non-cached requests only, so they describe model latency rather than cache speed.
 */
@Injectable()
export class MetricsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async daily(apiKeyId: string, days: number): Promise<DailyMetric[]> {
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT
        to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
        model,
        count(*)::int AS requests,
        (count(*) FILTER (WHERE status = 'error'))::int AS errors,
        coalesce(sum(input_tokens), 0)::bigint AS input_tokens,
        coalesce(sum(output_tokens), 0)::bigint AS output_tokens,
        coalesce(sum(cost_usd), 0)::float8 AS cost_usd,
        (percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms)
          FILTER (WHERE status = 'ok' AND NOT cache_hit))::float8 AS latency_p50_ms,
        (percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)
          FILTER (WHERE status = 'ok' AND NOT cache_hit))::float8 AS latency_p95_ms,
        (percentile_cont(0.5) WITHIN GROUP (ORDER BY ttft_ms)
          FILTER (WHERE status = 'ok' AND ttft_ms IS NOT NULL))::float8 AS ttft_p50_ms,
        (percentile_cont(0.95) WITHIN GROUP (ORDER BY ttft_ms)
          FILTER (WHERE status = 'ok' AND ttft_ms IS NOT NULL))::float8 AS ttft_p95_ms,
        (count(*) FILTER (WHERE cache_hit))::int AS cache_hits,
        (count(*) FILTER (WHERE schema_failed))::int AS schema_failures,
        (count(*) FILTER (WHERE repaired))::int AS repairs,
        coalesce(sum(retry_count), 0)::int AS retries,
        (count(*) FILTER (WHERE fallback_used))::int AS fallbacks
      FROM request_logs
      WHERE api_key_id = ${apiKeyId}::uuid
        AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') - make_interval(days => ${days - 1}::int)
      GROUP BY 1, 2
      ORDER BY 1, 2`;

    return rows.map((r) => ({
      ...r,
      input_tokens: Number(r.input_tokens),
      output_tokens: Number(r.output_tokens),
      latency_p50_ms: round(r.latency_p50_ms),
      latency_p95_ms: round(r.latency_p95_ms),
      ttft_p50_ms: round(r.ttft_p50_ms),
      ttft_p95_ms: round(r.ttft_p95_ms),
    }));
  }
}
