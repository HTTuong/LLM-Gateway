import { describe, expect, it } from 'vitest';
import { VALID_RESULT } from '../../test/support/fakes.js';
import { cacheKey, type CachedTriage, ResponseCache } from './response-cache.js';

const value: CachedTriage = { result: { ...VALID_RESULT }, model: 'm' };

function clock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('ResponseCache', () => {
  it('returns a stored value until it expires', () => {
    const c = clock();
    const cache = new ResponseCache(1000, 10, c.now);
    cache.set('a', value);
    c.advance(999);
    expect(cache.get('a')).toEqual(value);
    c.advance(1);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('evicts the least recently used entry beyond maxEntries', () => {
    const cache = new ResponseCache(1000, 2);
    cache.set('a', value);
    cache.set('b', value);
    cache.get('a'); // a is now more recent than b
    cache.set('c', value);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBeDefined();
    expect(cache.get('c')).toBeDefined();
  });

  it('stores nothing when the TTL is 0', () => {
    const cache = new ResponseCache(0, 10);
    cache.set('a', value);
    expect(cache.enabled).toBe(false);
    expect(cache.get('a')).toBeUndefined();
  });
});

describe('cacheKey', () => {
  const parts = {
    apiKeyId: 'k1',
    provider: 'ollama',
    model: 'qwen2.5:3b',
    promptVersion: 'triage.v1',
    inputHash: 'h',
  };

  it('is stable for the same parts', () => {
    expect(cacheKey(parts)).toBe(cacheKey({ ...parts }));
  });

  it.each(['apiKeyId', 'provider', 'model', 'promptVersion', 'inputHash'] as const)(
    'changes with %s',
    (field) => {
      expect(cacheKey({ ...parts, [field]: 'other' })).not.toBe(cacheKey(parts));
    },
  );
});
