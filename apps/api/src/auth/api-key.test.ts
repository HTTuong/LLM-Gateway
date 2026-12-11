import { describe, expect, it } from 'vitest';
import { apiKeyPrefix, generateApiKey, hashApiKey } from './api-key.js';

describe('api keys', () => {
  it('generates unique, prefixed keys', () => {
    const a = generateApiKey();
    expect(a).toMatch(/^gw_[A-Za-z0-9_-]{32}$/);
    expect(generateApiKey()).not.toBe(a);
  });

  it('hashes deterministically and never returns the key itself', () => {
    const key = generateApiKey();
    expect(hashApiKey(key)).toBe(hashApiKey(key));
    expect(hashApiKey(key)).not.toContain(key.slice(3));
    expect(hashApiKey(key)).toHaveLength(64);
  });

  it('exposes only a short prefix', () => {
    expect(apiKeyPrefix('gw_abcdefghijklmnop')).toBe('gw_abcd');
  });
});
