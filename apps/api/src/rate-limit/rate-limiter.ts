export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  /** Whole requests left in the bucket after this one. */
  remaining: number;
  /** When rejected: milliseconds until one request is available again. */
  retryAfterMs: number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

/**
 * Token bucket per key, in process memory. Each key may burst up to `perMinute`
 * requests and then gets a steady `perMinute` per minute. Like the response cache it
 * is per process; several instances would need a shared store such as Redis.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly perMs: number;

  constructor(
    private readonly perMinute: number,
    private readonly now: () => number = Date.now,
  ) {
    this.perMs = perMinute / 60_000;
  }

  get enabled(): boolean {
    return this.perMinute > 0;
  }

  take(key: string): RateLimitDecision {
    const limit = this.perMinute;
    if (!this.enabled) return { allowed: true, limit, remaining: 0, retryAfterMs: 0 };

    const now = this.now();
    const bucket = this.buckets.get(key) ?? { tokens: limit, updatedAt: now };
    bucket.tokens = Math.min(limit, bucket.tokens + (now - bucket.updatedAt) * this.perMs);
    bucket.updatedAt = now;
    this.buckets.set(key, bucket);

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return { allowed: true, limit, remaining: Math.floor(bucket.tokens), retryAfterMs: 0 };
    }
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterMs: Math.ceil((1 - bucket.tokens) / this.perMs),
    };
  }
}
