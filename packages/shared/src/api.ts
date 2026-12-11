import { z } from 'zod';
import { type TriageResult } from './triage.js';

/** Request body for POST /v1/triage. */
export const TriageRequestSchema = z
  .object({
    ticket: z.string(),
  })
  .strict();

export type TriageRequest = z.infer<typeof TriageRequestSchema>;

/** Metadata returned with every successful triage response. */
export interface TriageMeta {
  request_id: string;
  provider: string;
  model: string;
  prompt_version: string;
  input_tokens: number;
  output_tokens: number;
  /** Total gateway latency for this request. */
  latency_ms: number;
  /** Time to first token of the first model call; null when not streamed or served from cache. */
  ttft_ms: number | null;
  /** Reference cost in USD from config/models.json; not an invoice. */
  cost_usd: number;
  /** Which reference price produced cost_usd, for example "reference:claude-haiku-5-5@2026-12-08". */
  cost_basis: string;
  cache_hit: boolean;
  schema_failed: boolean;
  repaired: boolean;
  /** Model calls made, including failed attempts that were retried. */
  llm_calls: number;
  /** Retries after rate limits, 5xx or connection failures. */
  retries: number;
  /** True when LLM_FALLBACK_MODEL answered because the primary model failed. */
  fallback_used: boolean;
}

export interface TriageResponse {
  result: TriageResult;
  meta: TriageMeta;
}

/** Stable error codes. Provider error details are never returned to callers. */
export const ERROR_CODES = [
  'INVALID_INPUT',
  'INPUT_TOO_LARGE',
  'UNAUTHORIZED',
  'NOT_FOUND',
  'BUDGET_EXCEEDED',
  'RATE_LIMITED',
  'LLM_TIMEOUT',
  'LLM_UNAVAILABLE',
  'SCHEMA_VALIDATION_FAILED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    request_id: string;
  };
}

/** One row of GET /v1/metrics/daily: aggregates per UTC day and model. */
export interface DailyMetric {
  day: string;
  model: string;
  requests: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_p50_ms: number | null;
  latency_p95_ms: number | null;
  ttft_p50_ms: number | null;
  ttft_p95_ms: number | null;
  cache_hits: number;
  schema_failures: number;
  repairs: number;
  retries: number;
  /** Requests answered by the fallback model. Their rows carry the fallback model's name. */
  fallbacks: number;
}

export interface DailyMetricsResponse {
  days: number;
  rows: DailyMetric[];
}

/** One row of GET /v1/requests. Ticket text and its hash are never returned. */
export interface RecentRequest {
  id: string;
  created_at: string;
  endpoint: string;
  model: string;
  prompt_version: string;
  status: 'ok' | 'error';
  error_code: ErrorCode | null;
  input_tokens: number;
  output_tokens: number;
  /** Reference cost in USD; not an invoice. */
  cost_usd: number;
  latency_ms: number;
  ttft_ms: number | null;
  cache_hit: boolean;
  schema_failed: boolean;
  repaired: boolean;
  llm_calls: number;
  retries: number;
  fallback_used: boolean;
}

export interface RecentRequestsResponse {
  rows: RecentRequest[];
}
