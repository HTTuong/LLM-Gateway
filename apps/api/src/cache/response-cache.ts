import { type TriageResult } from '@llm-gateway/shared';
import { sha256 } from '../common/hash.js';

export interface CachedTriage {
  result: TriageResult;
  /** The model that produced the result. */
  model: string;
}

export interface CacheKeyParts {
  /** Scoping by key keeps one caller from learning, through cache timing, what another sent. */
  apiKeyId: string | null;
  provider: string;
  model: string;
  promptVersion: string;
  inputHash: string;
}

export function cacheKey(parts: CacheKeyParts): string {
  return sha256(
    JSON.stringify([
      parts.apiKeyId,
      parts.provider,
      parts.model,
      parts.promptVersion,
      parts.inputHash,
    ]),
  );
}

interface Entry {
  value: CachedTriage;
  expiresAt: number;
}

/**
 * Exact-match response cache in process memory: least recently used entries are
 * evicted beyond maxEntries, and entries expire after ttlMs. The key includes the
 * model and prompt version, so a prompt or model change never serves stale results.
 * It is per process: several gateway instances would each keep their own cache.
 */
export class ResponseCache {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
    private readonly now: () => number = Date.now,
  ) {}

  get enabled(): boolean {
    return this.ttlMs > 0 && this.maxEntries > 0;
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): CachedTriage | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (entry.expiresAt <= this.now()) return undefined;
    // Reinsert so Map order tracks recency: the first key is the least recently used.
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: CachedTriage): void {
    if (!this.enabled) return;
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}
