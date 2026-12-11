import { LlmError } from './llm.types.js';

export interface RetryPolicy {
  /** Extra attempts after the first one. 0 disables retries. */
  maxRetries: number;
  /** Backoff cap for the first retry; it doubles for each further retry. */
  baseDelayMs: number;
  /** Upper bound for a single backoff delay. */
  maxDelayMs: number;
}

export interface RetryOptions {
  signal?: AbortSignal;
  /** Return false to stop retrying, for example once tokens were streamed to the caller. */
  canRetry?: () => boolean;
  onRetry?: (error: LlmError, retry: number, delayMs: number) => void;
  /** Injected in tests. Defaults to Math.random. */
  random?: () => number;
}

/**
 * Full-jitter exponential backoff: the delay before retry n is a random value in
 * [0, min(maxDelayMs, baseDelayMs * 2^(n-1))]. Jitter spreads out callers that failed
 * together, so they do not hit a recovering provider at the same moment.
 */
export function backoffDelay(policy: RetryPolicy, retry: number, random = Math.random): number {
  const cap = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (retry - 1));
  return Math.round(random() * cap);
}

/**
 * Runs fn and retries it on retryable LlmErrors (rate limit, 5xx, connection failure).
 * Timeouts, bad requests and auth errors are not retried: a timeout already cost the
 * caller the full timeout, and the others will fail the same way again.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  policy: RetryPolicy,
  options: RetryOptions = {},
): Promise<T> {
  for (let retry = 0; ; retry++) {
    try {
      return await fn();
    } catch (e) {
      const retryable =
        e instanceof LlmError &&
        e.retryable &&
        retry < policy.maxRetries &&
        !options.signal?.aborted &&
        (options.canRetry?.() ?? true);
      if (!retryable) throw e;
      const delayMs = backoffDelay(policy, retry + 1, options.random);
      options.onRetry?.(e, retry + 1, delayMs);
      await sleep(delayMs, options.signal);
    }
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new LlmError('timeout', 'Request aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LlmError('timeout', 'Request aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
