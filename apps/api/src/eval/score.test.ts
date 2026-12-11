import { describe, expect, it } from 'vitest';
import { percentile, type ItemResult, score } from './score.js';

const item = (over: Partial<ItemResult>): ItemResult => ({
  id: 'x',
  lang: 'en',
  tags: [],
  expected: { category: 'billing', priority: 'high' },
  got: { category: 'billing', priority: 'high' },
  errorCode: null,
  latencyMs: 1000,
  ttftMs: 100,
  inputTokens: 400,
  outputTokens: 40,
  costUsd: 0.0001,
  llmCalls: 1,
  retries: 0,
  schemaFailed: false,
  repaired: false,
  ...over,
});

describe('percentile', () => {
  it('interpolates like percentile_cont', () => {
    expect(percentile([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000], 0.95)).toBeCloseTo(955);
    expect(percentile([3, 1, 2], 0.5)).toBe(2);
    expect(percentile([], 0.5)).toBeNull();
  });
});

describe('score', () => {
  const results = [
    item({ id: 'a' }),
    item({ id: 'b', got: { category: 'billing', priority: 'low' }, lang: 'fi' }),
    item({
      id: 'c',
      expected: { category: 'refund_return', priority: 'medium' },
      got: { category: 'billing', priority: 'medium' },
      tags: ['injection'],
      schemaFailed: true,
      repaired: true,
    }),
    item({
      id: 'd',
      expected: { category: 'refund_return', priority: 'low' },
      got: null,
      errorCode: 'SCHEMA_VALIDATION_FAILED',
      schemaFailed: true,
      latencyMs: 9000,
      ttftMs: null,
    }),
  ];
  const s = score(results);

  it('computes accuracy over every item, counting failures as wrong', () => {
    expect(s).toMatchObject({ items: 4, answered: 3, failed: 1 });
    expect(s.categoryAccuracy).toBe(0.5);
    expect(s.priorityAccuracy).toBe(0.5);
    expect(s.exactAccuracy).toBe(0.25);
    expect(s.validFirstTry).toBe(0.5);
    expect(s.repairRate).toBe(0.25);
    expect(s.highPriorityRecall).toBe(0.5);
    expect(s.priorityOffByTwo).toBe(0.25);
  });

  it('builds per-category precision and recall and the confusion matrix', () => {
    expect(s.perCategory.billing).toMatchObject({ support: 2, predicted: 3, correct: 2 });
    expect(s.perCategory.billing.precision).toBeCloseTo(2 / 3);
    expect(s.perCategory.refund_return).toMatchObject({ recall: 0, precision: null });
    expect(s.confusion.refund_return).toMatchObject({ billing: 1, failed: 1, refund_return: 0 });
  });

  it('groups by language and tag', () => {
    expect(s.byLang.fi).toEqual({ items: 1, categoryAccuracy: 1 });
    expect(s.byTag.injection).toEqual({ items: 1, categoryAccuracy: 0, exactAccuracy: 0 });
  });

  it('measures latency on answered items and cost per correct category', () => {
    expect(s.latencyP50Ms).toBe(1000);
    expect(s.totalCostUsd).toBeCloseTo(0.0004);
    expect(s.costPerCorrectUsd).toBeCloseTo(0.0002);
  });
});
