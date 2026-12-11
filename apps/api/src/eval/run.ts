import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import { ResponseCache } from '../cache/response-cache.js';
import { AppError } from '../common/errors.js';
import { type Env } from '../config/env.js';
import { createLlmClient } from '../llm/llm.factory.js';
import { type LlmClient } from '../llm/llm.types.js';
import { PriceBook } from '../pricing/pricing.js';
import { PromptStore } from '../prompts/prompt-loader.js';
import { type Usage } from '../budget/budget.js';
import {
  type RequestLogEntry,
  type RequestLogRepository,
} from '../request-log/request-log.repository.js';
import { TriageService } from '../triage/triage.service.js';
import { type EvalItem } from './dataset.js';
import { type ItemResult } from './score.js';

/** Keeps the log entries of the run in memory; the eval never touches the database. */
class CollectingLog implements RequestLogRepository {
  readonly byId = new Map<string, RequestLogEntry>();

  insert(entry: RequestLogEntry): Promise<void> {
    this.byId.set(entry.id, entry);
    return Promise.resolve();
  }

  usageSince(): Promise<Usage> {
    return Promise.resolve({ tokens: 0, costUsd: 0 });
  }
}

export interface RunOptions {
  env: Env;
  items: EvalItem[];
  /** Injected in tests; defaults to the client LLM_PROVIDER selects. */
  llm?: LlmClient;
  onItem?: (result: ItemResult, index: number) => void;
}

/**
 * Sends every item through the real triage pipeline (prompt, provider call, validation,
 * repair, retries, reference cost) one at a time. The response cache is off, so every
 * item reaches the model, and no API key, rate limit or budget applies.
 */
export async function runEval({ env, items, llm, onItem }: RunOptions): Promise<ItemResult[]> {
  const log = new CollectingLog();
  const prices = PriceBook.fromFile(env.PRICE_CONFIG_PATH);
  prices.priceFor(env.LLM_MODEL);
  const service = new TriageService(
    env,
    llm ?? createLlmClient(env),
    new PromptStore(env.PROMPTS_DIR),
    prices,
    log,
    pino({ level: 'silent' }),
    new ResponseCache(0, 0),
  );

  const results: ItemResult[] = [];
  for (const [index, item] of items.entries()) {
    const requestId = randomUUID();
    let got: ItemResult['got'] = null;
    let errorCode: string | null = null;
    try {
      const res = await service.triage(item.ticket, {
        requestId,
        apiKeyId: null,
        endpoint: 'eval',
      });
      got = { category: res.result.category, priority: res.result.priority };
    } catch (e) {
      errorCode = e instanceof AppError ? e.code : 'INTERNAL_ERROR';
    }
    const entry = log.byId.get(requestId);
    const result: ItemResult = {
      id: item.id,
      lang: item.lang,
      tags: item.tags,
      expected: { category: item.category, priority: item.priority },
      got,
      errorCode,
      latencyMs: entry?.latencyMs ?? 0,
      ttftMs: entry?.ttftMs ?? null,
      inputTokens: entry?.inputTokens ?? 0,
      outputTokens: entry?.outputTokens ?? 0,
      costUsd: entry?.costUsd ?? 0,
      llmCalls: entry?.llmCalls ?? 0,
      retries: entry?.retryCount ?? 0,
      schemaFailed: entry?.schemaFailed ?? false,
      repaired: entry?.repaired ?? false,
    };
    results.push(result);
    onItem?.(result, index);
  }
  return results;
}
