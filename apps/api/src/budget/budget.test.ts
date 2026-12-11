import { describe, expect, it } from 'vitest';
import { budgetError, hasLimits, startOfUtcDay } from './budget.js';

const noon = new Date('2026-12-11T12:00:00Z');

describe('budgetError', () => {
  it('allows usage below both limits', () => {
    const limits = { dailyTokenLimit: 1000, dailyCostLimitUsd: 0.01 };
    expect(budgetError(limits, { tokens: 999, costUsd: 0.009 }, noon)).toBeNull();
  });

  it('rejects once the token limit is reached, with Retry-After to UTC midnight', () => {
    const err = budgetError(
      { dailyTokenLimit: 1000, dailyCostLimitUsd: null },
      { tokens: 1000, costUsd: 0 },
      noon,
    );
    expect(err?.code).toBe('BUDGET_EXCEEDED');
    expect(err?.status).toBe(429);
    expect(err?.headers['retry-after']).toBe(String(12 * 3600));
  });

  it('rejects once the reference cost limit is reached', () => {
    const err = budgetError(
      { dailyTokenLimit: null, dailyCostLimitUsd: 0.5 },
      { tokens: 0, costUsd: 0.5 },
      noon,
    );
    expect(err?.message).toMatch(/reference cost/);
  });

  it('ignores limits that are null', () => {
    const limits = { dailyTokenLimit: null, dailyCostLimitUsd: null };
    expect(budgetError(limits, { tokens: 1e9, costUsd: 1e9 }, noon)).toBeNull();
    expect(hasLimits(limits)).toBe(false);
    expect(hasLimits(undefined)).toBe(false);
  });
});

describe('startOfUtcDay', () => {
  it('truncates to 00:00 UTC', () => {
    expect(startOfUtcDay(new Date('2026-12-11T23:59:59.999Z')).toISOString()).toBe(
      '2026-12-11T00:00:00.000Z',
    );
  });
});
