import { type ErrorCode } from '@llm-gateway/shared';

const STATUS: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  INPUT_TOO_LARGE: 413,
  BUDGET_EXCEEDED: 429,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  SCHEMA_VALIDATION_FAILED: 502,
  LLM_UNAVAILABLE: 503,
  LLM_TIMEOUT: 504,
};

/** An error that is safe to show to API callers: a stable code and a human message. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    /** Extra response headers, for example Retry-After on a 429. */
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.status = STATUS[code];
  }
}
