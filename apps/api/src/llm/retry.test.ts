import { describe, expect, it, vi } from 'vitest';
import { LlmError } from './llm.types.js';
import { backoffDelay, type RetryPolicy, withRetry } from './retry.js';

const policy: RetryPolicy = { maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0 };

function failing(...errors: Error[]) {
  let i = 0;
  return vi.fn(() => {
    const err = errors[i++];
    return err ? Promise.reject(err) : Promise.resolve('ok');
  });
}

describe('withRetry', () => {
  it('retries retryable errors and returns the first success', async () => {
    const fn = failing(
      new LlmError('server_error', '503', 503),
      new LlmError('unavailable', 'refused'),
    );
    const onRetry = vi.fn();
    await expect(withRetry(fn, policy, { onRetry })).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
    expect(onRetry.mock.calls.map((c) => c[1])).toEqual([1, 2]);
  });

  it('gives up after maxRetries and throws the last error', async () => {
    const last = new LlmError('rate_limited', '429', 429);
    const fn = failing(new LlmError('server_error', 'a'), new LlmError('server_error', 'b'), last);
    await expect(withRetry(fn, policy)).rejects.toBe(last);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it.each(['timeout', 'bad_request', 'auth'] as const)('does not retry %s', async (kind) => {
    const fn = failing(new LlmError(kind, kind));
    await expect(withRetry(fn, policy)).rejects.toMatchObject({ kind });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not retry errors that are not LlmErrors', async () => {
    const fn = failing(new TypeError('bug'));
    await expect(withRetry(fn, policy)).rejects.toBeInstanceOf(TypeError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('stops when canRetry returns false', async () => {
    const fn = failing(new LlmError('server_error', 'a'));
    await expect(withRetry(fn, policy, { canRetry: () => false })).rejects.toBeInstanceOf(LlmError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('stops waiting when the caller aborts during backoff', async () => {
    const abort = new AbortController();
    const fn = failing(new LlmError('server_error', 'a'));
    const slow: RetryPolicy = { maxRetries: 2, baseDelayMs: 60_000, maxDelayMs: 60_000 };
    const run = withRetry(fn, slow, { signal: abort.signal, random: () => 1 });
    setTimeout(() => abort.abort(), 10);
    await expect(run).rejects.toMatchObject({ kind: 'timeout' });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('backoffDelay', () => {
  const p: RetryPolicy = { maxRetries: 5, baseDelayMs: 200, maxDelayMs: 1000 };

  it('doubles the cap per retry up to maxDelayMs', () => {
    expect([1, 2, 3, 4].map((n) => backoffDelay(p, n, () => 1))).toEqual([200, 400, 800, 1000]);
  });

  it('applies full jitter', () => {
    expect(backoffDelay(p, 2, () => 0)).toBe(0);
    expect(backoffDelay(p, 2, () => 0.5)).toBe(200);
  });
});
