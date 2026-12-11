import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VALID_RESULT } from '../../test/support/fakes.js';
import { loadEnv } from '../config/env.js';
import { LlmError } from '../llm/llm.types.js';
import { MockLlmClient } from '../llm/mock-llm.client.js';
import { loadDataset } from './dataset.js';
import { runEval } from './run.js';
import { score } from './score.js';

const ROOT = resolve(import.meta.dirname, '../../../..');
const DATASET = resolve(ROOT, 'eval/dataset/tickets.v1.jsonl');
const env = loadEnv({
  PROMPTS_DIR: resolve(ROOT, 'prompts'),
  PRICE_CONFIG_PATH: resolve(ROOT, 'config/models.json'),
  LLM_RETRY_BASE_MS: '0',
  CACHE_TTL_SECONDS: '0',
});

describe('eval dataset', () => {
  const items = loadDataset(DATASET);

  it('is valid and covers every category, priority and language', () => {
    expect(items.length).toBeGreaterThanOrEqual(60);
    expect(new Set(items.map((i) => i.category)).size).toBe(6);
    expect(new Set(items.map((i) => i.priority)).size).toBe(3);
    expect(new Set(items.map((i) => i.lang))).toEqual(new Set(['en', 'fi', 'mixed']));
    expect(items.some((i) => i.tags.includes('injection'))).toBe(true);
  });
});

describe('runEval', () => {
  it('runs every item through the pipeline and keeps usage from the request log', async () => {
    const items = loadDataset(DATASET).slice(0, 5);
    const results = await runEval({ env, items, llm: new MockLlmClient() });
    expect(results.map((r) => r.id)).toEqual(items.map((i) => i.id));
    expect(results.every((r) => r.got !== null && r.inputTokens > 0 && r.costUsd > 0)).toBe(true);
  });

  it('records failures as items without an answer', async () => {
    const items = loadDataset(DATASET).slice(0, 2);
    const llm = new MockLlmClient((_req, i) =>
      i === 0 ? new LlmError('timeout', 'slow') : JSON.stringify(VALID_RESULT),
    );
    const results = await runEval({ env, items, llm });
    expect(results[0]).toMatchObject({ got: null, errorCode: 'LLM_TIMEOUT' });
    expect(results[1]?.got).toEqual({ category: 'billing', priority: 'high' });
    expect(score(results).failed).toBe(1);
  });
});
