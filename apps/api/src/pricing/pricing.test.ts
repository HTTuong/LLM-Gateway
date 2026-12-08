import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeCostUsd, PriceBook, PriceConfigSchema } from './pricing.js';

const haiku = {
  inputPerMTok: 0.1,
  outputPerMTok: 0.5,
  longContext: { thresholdInputTokens: 100_000, inputPerMTok: 0.5, outputPerMTok: 2.5 },
};

describe('computeCostUsd', () => {
  it('prices input and output tokens per million', () => {
    // 1000 * 0.1 / 1e6 + 200 * 0.5 / 1e6 = 0.0001 + 0.0001
    expect(computeCostUsd(haiku, { inputTokens: 1000, outputTokens: 200 })).toBe(0.0002);
  });

  it('is zero for zero tokens', () => {
    expect(computeCostUsd(haiku, { inputTokens: 0, outputTokens: 0 })).toBe(0);
  });

  it('keeps the base tier at exactly the threshold', () => {
    expect(computeCostUsd(haiku, { inputTokens: 100_000, outputTokens: 0 })).toBe(0.01);
  });

  it('switches the whole request to the long-context tier above the threshold', () => {
    expect(computeCostUsd(haiku, { inputTokens: 100_001, outputTokens: 1000 })).toBe(0.0525005);
  });

  it('rounds to 8 decimals', () => {
    expect(computeCostUsd(haiku, { inputTokens: 1, outputTokens: 1 })).toBe(0.0000006);
    expect(
      computeCostUsd({ inputPerMTok: 0.3, outputPerMTok: 0 }, { inputTokens: 1, outputTokens: 0 }),
    ).toBe(0.0000003);
  });

  it('rejects negative or fractional token counts', () => {
    expect(() => computeCostUsd(haiku, { inputTokens: -1, outputTokens: 0 })).toThrow();
    expect(() => computeCostUsd(haiku, { inputTokens: 1.5, outputTokens: 0 })).toThrow();
  });
});

describe('PriceBook', () => {
  const book = PriceBook.fromFile(resolve(import.meta.dirname, '../../../../config/models.json'));

  it('loads the real config and prices local models at the reference price', () => {
    expect(book.priceFor('qwen2.5:3b').basis).toMatch(
      /^reference:claude-haiku-5-5@\d{4}-\d{2}-\d{2}$/,
    );
    expect(book.cost('qwen2.5:3b', { inputTokens: 500, outputTokens: 60 })).toBe(0.00008);
  });

  it('throws for an unknown model', () => {
    expect(() => book.priceFor('gpt-unknown')).toThrow(/no entry/);
  });

  it('rejects a config that points to a missing price', () => {
    const bad = { ...book.config, models: { m: { provider: 'x', referencePricing: 'nope' } } };
    expect(PriceConfigSchema.safeParse(bad).success).toBe(false);
  });
});
