import { AppError } from '../common/errors.js';

/** Daily limits of one API key. Null means no limit. */
export interface ApiKeyLimits {
  dailyTokenLimit: number | null;
  dailyCostLimitUsd: number | null;
}

/** What a key has used since the start of the current UTC day. */
export interface Usage {
  tokens: number;
  costUsd: number;
}

export function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Returns a BUDGET_EXCEEDED error once today's usage has reached a limit, else null.
 * This is a check before the call: the request that crosses the limit is still
 * answered, so a key can end the day slightly above its limit, by at most one
 * request per concurrent caller. Retry-After points at the next UTC midnight.
 */
export function budgetError(limits: ApiKeyLimits, usage: Usage, now: Date): AppError | null {
  const resetsIn = Math.ceil((startOfUtcDay(now).getTime() + 86_400_000 - now.getTime()) / 1000);
  const headers = { 'retry-after': String(Math.max(1, resetsIn)) };

  if (limits.dailyTokenLimit !== null && usage.tokens >= limits.dailyTokenLimit) {
    return new AppError(
      'BUDGET_EXCEEDED',
      `Daily token budget of ${limits.dailyTokenLimit} reached. It resets at 00:00 UTC.`,
      headers,
    );
  }
  if (limits.dailyCostLimitUsd !== null && usage.costUsd >= limits.dailyCostLimitUsd) {
    return new AppError(
      'BUDGET_EXCEEDED',
      `Daily reference cost budget of $${limits.dailyCostLimitUsd} reached. It resets at 00:00 UTC.`,
      headers,
    );
  }
  return null;
}

export function hasLimits(limits: ApiKeyLimits | undefined): limits is ApiKeyLimits {
  return !!limits && (limits.dailyTokenLimit !== null || limits.dailyCostLimitUsd !== null);
}
