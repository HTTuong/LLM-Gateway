import { describe, expect, it } from 'vitest';
import { TriageResultSchema } from './triage.js';

describe('TriageResultSchema', () => {
  const valid = {
    category: 'billing',
    priority: 'high',
    summary: 'Customer was charged twice for the same order.',
    next_action: 'Refund the duplicate charge and confirm by email.',
  };

  it('accepts a valid result', () => {
    expect(TriageResultSchema.parse(valid)).toEqual(valid);
  });

  it('rejects an unknown category', () => {
    expect(TriageResultSchema.safeParse({ ...valid, category: 'sales' }).success).toBe(false);
  });

  it('rejects extra keys', () => {
    expect(TriageResultSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });
});
