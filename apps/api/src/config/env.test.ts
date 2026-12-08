import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv({});
    expect(env.PORT).toBe(3000);
    expect(env.LLM_PROVIDER).toBe('mock');
    expect(env.REDACT_INPUT).toBe(false);
    expect(env.MAX_INPUT_CHARS).toBe(4000);
  });

  it('parses booleans', () => {
    expect(loadEnv({ REDACT_INPUT: 'true' }).REDACT_INPUT).toBe(true);
    expect(loadEnv({ REDACT_INPUT: '0' }).REDACT_INPUT).toBe(false);
  });

  it('rejects an invalid port', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects an unknown provider', () => {
    expect(() => loadEnv({ LLM_PROVIDER: 'openai' })).toThrow(/LLM_PROVIDER/);
  });
});
