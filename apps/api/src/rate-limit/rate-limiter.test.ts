import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rate-limiter.js';

function clock() {
  let t = 1_000_000;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('RateLimiter', () => {
  it('allows a burst up to the limit, then rejects with a retry delay', () => {
    const c = clock();
    const limiter = new RateLimiter(3, c.now);
    expect([1, 2, 3].map(() => limiter.take('k').remaining)).toEqual([2, 1, 0]);

    const rejected = limiter.take('k');
    expect(rejected).toMatchObject({ allowed: false, limit: 3, remaining: 0 });
    // 3 per minute refills one request every 20 s.
    expect(rejected.retryAfterMs).toBe(20_000);
  });

  it('refills at a steady rate', () => {
    const c = clock();
    const limiter = new RateLimiter(60, c.now);
    for (let i = 0; i < 60; i++) limiter.take('k');
    expect(limiter.take('k').allowed).toBe(false);
    c.advance(1000);
    expect(limiter.take('k').allowed).toBe(true);
    expect(limiter.take('k').allowed).toBe(false);
  });

  it('never refills above the limit', () => {
    const c = clock();
    const limiter = new RateLimiter(2, c.now);
    limiter.take('k');
    c.advance(3_600_000);
    expect(limiter.take('k').remaining).toBe(1);
  });

  it('keeps a separate bucket per key', () => {
    const limiter = new RateLimiter(1);
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(false);
    expect(limiter.take('b').allowed).toBe(true);
  });

  it('allows everything when the limit is 0', () => {
    const limiter = new RateLimiter(0);
    expect(Array.from({ length: 100 }, () => limiter.take('k').allowed).every(Boolean)).toBe(true);
  });
});
