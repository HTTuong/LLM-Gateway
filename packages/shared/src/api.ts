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
  latency_ms: number;
  cache_hit: boolean;
  schema_failed: boolean;
  repaired: boolean;
  llm_calls: number;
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
