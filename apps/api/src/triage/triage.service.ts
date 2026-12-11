import { performance } from 'node:perf_hooks';
import { Inject, Injectable } from '@nestjs/common';
import {
  type TriageMeta,
  type TriageResponse,
  type TriageResult,
  TriageResultSchema,
} from '@llm-gateway/shared';
import { type Logger } from 'pino';
import { z } from 'zod';
import { type ApiKeyLimits, budgetError, hasLimits, startOfUtcDay } from '../budget/budget.js';
import { cacheKey, ResponseCache } from '../cache/response-cache.js';
import { ENV, type Env } from '../config/env.js';
import { AppError } from '../common/errors.js';
import { normalizeInput, sha256 } from '../common/hash.js';
import { LOGGER } from '../common/logger.js';
import {
  LLM_CLIENT,
  type LlmClient,
  LlmError,
  type LlmMessage,
  type LlmResponse,
} from '../llm/llm.types.js';
import { type RetryPolicy, withRetry } from '../llm/retry.js';
import { PriceBook } from '../pricing/pricing.js';
import { PromptStore, renderTemplate } from '../prompts/prompt-loader.js';
import {
  REQUEST_LOG_REPOSITORY,
  type RequestLogEntry,
  type RequestLogRepository,
} from '../request-log/request-log.repository.js';
import { parseTriageOutput } from './parse-output.js';

export interface TriageContext {
  requestId: string;
  apiKeyId: string | null;
  /** Streams text deltas of the first model call to the caller (SSE endpoint). */
  onToken?: (delta: string) => void;
  /** Aborts in-flight model calls, for example when a streaming client disconnects. */
  signal?: AbortSignal;
  endpoint?: string;
  /** Daily limits of the calling key, checked before any model call. */
  limits?: ApiKeyLimits;
}

/** JSON schema handed to providers that support constrained output. */
const TRIAGE_JSON_SCHEMA = z.toJSONSchema(TriageResultSchema) as Record<string, unknown>;

const REPAIR_PROMPT = 'repair.v1';

/** Neutralizes tags that could close the <ticket> data block early (a prompt-injection trick). */
export function escapeTicket(text: string): string {
  return text.replace(/<\s*\/?\s*ticket\s*>/gi, '[tag removed]');
}

interface CallStats {
  /** The model currently answering: LLM_MODEL, or LLM_FALLBACK_MODEL after a switch. */
  model: string;
  fallbackUsed: boolean;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  ttftMs: number | null;
  schemaFailed: boolean;
  repaired: boolean;
  retryCount: number;
}

@Injectable()
export class TriageService {
  private readonly retryPolicy: RetryPolicy;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
    private readonly prompts: PromptStore,
    private readonly prices: PriceBook,
    @Inject(REQUEST_LOG_REPOSITORY) private readonly requestLog: RequestLogRepository,
    @Inject(LOGGER) private readonly logger: Logger,
    private readonly cache: ResponseCache,
  ) {
    this.retryPolicy = {
      maxRetries: env.LLM_MAX_RETRIES,
      baseDelayMs: env.LLM_RETRY_BASE_MS,
      maxDelayMs: env.LLM_RETRY_MAX_MS,
    };
  }

  async triage(rawTicket: string, ctx: TriageContext): Promise<TriageResponse> {
    const started = performance.now();
    const ticket = normalizeInput(rawTicket);
    if (ticket.length === 0) throw new AppError('INVALID_INPUT', 'Ticket text is empty.');
    if (ticket.length > this.env.MAX_INPUT_CHARS) {
      throw new AppError(
        'INPUT_TOO_LARGE',
        `Ticket is ${ticket.length} characters; the limit is ${this.env.MAX_INPUT_CHARS}.`,
      );
    }

    const promptVersion = this.env.TRIAGE_PROMPT_VERSION;
    const stats: CallStats = {
      model: this.env.LLM_MODEL,
      fallbackUsed: false,
      llmCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      ttftMs: null,
      schemaFailed: false,
      repaired: false,
      retryCount: 0,
    };
    const base = {
      id: ctx.requestId,
      apiKeyId: ctx.apiKeyId,
      endpoint: ctx.endpoint ?? '/v1/triage',
      provider: this.llm.provider,
      promptVersion,
      inputHash: sha256(ticket),
      inputText: this.env.REDACT_INPUT ? null : ticket,
    };
    const key = cacheKey({
      apiKeyId: ctx.apiKeyId,
      provider: this.llm.provider,
      model: this.env.LLM_MODEL,
      promptVersion,
      inputHash: base.inputHash,
    });

    const cached = this.cache.get(key);
    if (cached) {
      const latencyMs = Math.round(performance.now() - started);
      await this.record({
        ...base,
        ...stats,
        model: cached.model,
        cacheHit: true,
        status: 'ok',
        errorCode: null,
        latencyMs,
      });
      return {
        result: { ...cached.result },
        meta: this.meta(ctx, promptVersion, { ...stats, model: cached.model }, latencyMs, true),
      };
    }

    try {
      await this.checkBudget(ctx);
      const result = await this.runWithRepair(ticket, promptVersion, stats, ctx);
      // A fallback answer is not cached, so the primary model gets the next request.
      if (!stats.fallbackUsed) this.cache.set(key, { result: { ...result }, model: stats.model });
      const latencyMs = Math.round(performance.now() - started);
      await this.record({
        ...base,
        ...stats,
        cacheHit: false,
        status: 'ok',
        errorCode: null,
        latencyMs,
      });
      return { result, meta: this.meta(ctx, promptVersion, stats, latencyMs, false) };
    } catch (e) {
      const error = toAppError(e);
      const latencyMs = Math.round(performance.now() - started);
      await this.record({
        ...base,
        ...stats,
        cacheHit: false,
        status: 'error',
        errorCode: error.code,
        latencyMs,
      });
      throw error;
    }
  }

  /**
   * Rejects the request once the key reached a daily limit. Cache hits are served
   * before this check because they cost nothing. If the usage query fails, the
   * request goes ahead: the request log is not a reason to refuse service.
   */
  private async checkBudget(ctx: TriageContext): Promise<void> {
    if (!ctx.apiKeyId || !hasLimits(ctx.limits)) return;
    const now = new Date();
    let usage;
    try {
      usage = await this.requestLog.usageSince(ctx.apiKeyId, startOfUtcDay(now));
    } catch (err) {
      this.logger.error({ request_id: ctx.requestId, err }, 'budget check failed; allowing');
      return;
    }
    const error = budgetError(ctx.limits, usage, now);
    if (error) throw error;
  }

  private meta(
    ctx: TriageContext,
    promptVersion: string,
    stats: CallStats,
    latencyMs: number,
    cacheHit: boolean,
  ): TriageMeta {
    return {
      request_id: ctx.requestId,
      provider: this.llm.provider,
      model: stats.model,
      prompt_version: promptVersion,
      input_tokens: stats.inputTokens,
      output_tokens: stats.outputTokens,
      latency_ms: latencyMs,
      ttft_ms: stats.ttftMs,
      cost_usd: stats.costUsd,
      cost_basis: this.prices.priceFor(stats.model).basis,
      cache_hit: cacheHit,
      schema_failed: stats.schemaFailed,
      repaired: stats.repaired,
      llm_calls: stats.llmCalls,
      retries: stats.retryCount,
      fallback_used: stats.fallbackUsed,
    };
  }

  /** One model call; if the reply fails validation, one repair call that includes the error. */
  private async runWithRepair(
    ticket: string,
    promptVersion: string,
    stats: CallStats,
    ctx: TriageContext,
  ): Promise<TriageResult> {
    const prompt = this.prompts.get(promptVersion);
    const jsonSchema = prompt.output === 'json_schema' ? TRIAGE_JSON_SCHEMA : undefined;
    const messages: LlmMessage[] = [
      { role: 'user', content: renderTemplate(prompt.user, { ticket: escapeTicket(ticket) }) },
    ];

    const first = await this.call(prompt.system, messages, stats, jsonSchema, ctx);
    const parsed = parseTriageOutput(first.text);
    if (parsed.ok) return parsed.value;

    stats.schemaFailed = true;
    const repair = this.prompts.get(REPAIR_PROMPT);
    const second = await this.call(
      prompt.system,
      [
        ...messages,
        { role: 'assistant', content: first.text },
        { role: 'user', content: renderTemplate(repair.user, { error: parsed.error }) },
      ],
      stats,
      jsonSchema,
      { ...ctx, onToken: undefined },
    );
    const repaired = parseTriageOutput(second.text);
    if (!repaired.ok) {
      throw new AppError(
        'SCHEMA_VALIDATION_FAILED',
        'The model did not return a valid triage result after one repair attempt.',
      );
    }
    stats.repaired = true;
    return repaired.value;
  }

  /**
   * A model call with retries. If it still fails and LLM_FALLBACK_MODEL is set, the
   * fallback model answers this call and every later call of the request.
   */
  private async call(
    system: string,
    messages: LlmMessage[],
    stats: CallStats,
    jsonSchema: Record<string, unknown> | undefined,
    ctx: TriageContext,
  ): Promise<LlmResponse> {
    // Once text has reached a streaming caller, a second attempt would send it a second reply.
    const streamed = { value: false };
    try {
      return await this.callWithRetry(system, messages, stats, jsonSchema, ctx, streamed);
    } catch (e) {
      const fallback = this.env.LLM_FALLBACK_MODEL;
      if (
        !(e instanceof LlmError) ||
        !fallback ||
        fallback === stats.model ||
        stats.fallbackUsed ||
        streamed.value ||
        ctx.signal?.aborted
      ) {
        throw e;
      }
      this.logger.warn(
        { request_id: ctx.requestId, kind: e.kind, from: stats.model, to: fallback },
        'switching to fallback model',
      );
      stats.model = fallback;
      stats.fallbackUsed = true;
      return await this.callWithRetry(system, messages, stats, jsonSchema, ctx, streamed);
    }
  }

  private async callWithRetry(
    system: string,
    messages: LlmMessage[],
    stats: CallStats,
    jsonSchema: Record<string, unknown> | undefined,
    ctx: TriageContext,
    streamed: { value: boolean },
  ): Promise<LlmResponse> {
    const model = stats.model;
    const onToken = ctx.onToken;
    const response = await withRetry(
      () => {
        stats.llmCalls += 1;
        return this.llm.complete({
          model,
          system,
          messages,
          maxOutputTokens: this.env.MAX_OUTPUT_TOKENS,
          ...(jsonSchema ? { jsonSchema } : {}),
          ...(onToken
            ? {
                onToken: (delta: string) => {
                  streamed.value = true;
                  onToken(delta);
                },
              }
            : {}),
          ...(ctx.signal ? { signal: ctx.signal } : {}),
        });
      },
      this.retryPolicy,
      {
        ...(ctx.signal ? { signal: ctx.signal } : {}),
        canRetry: () => !streamed.value,
        onRetry: (err, retry, delayMs) => {
          stats.retryCount += 1;
          this.logger.warn(
            { request_id: ctx.requestId, kind: err.kind, retry, delay_ms: delayMs },
            'retrying model call',
          );
        },
      },
    );
    stats.inputTokens += response.usage.inputTokens;
    stats.outputTokens += response.usage.outputTokens;
    // Cost per call, then summed: each call is priced on its own prompt length.
    stats.costUsd = round8(stats.costUsd + this.prices.cost(model, response.usage));
    stats.ttftMs ??= response.ttftMs;
    return response;
  }

  /** Persists the request log. A logging failure must never fail the caller's request. */
  private async record(entry: RequestLogEntry): Promise<void> {
    this.logger.info(
      {
        request_id: entry.id,
        status: entry.status,
        error_code: entry.errorCode,
        model: entry.model,
        prompt_version: entry.promptVersion,
        input_hash: entry.inputHash,
        input_tokens: entry.inputTokens,
        output_tokens: entry.outputTokens,
        cost_usd: entry.costUsd,
        latency_ms: entry.latencyMs,
        ttft_ms: entry.ttftMs,
        llm_calls: entry.llmCalls,
        retries: entry.retryCount,
        fallback_used: entry.fallbackUsed,
        cache_hit: entry.cacheHit,
        schema_failed: entry.schemaFailed,
        repaired: entry.repaired,
      },
      'triage request',
    );
    try {
      await this.requestLog.insert(entry);
    } catch (err) {
      this.logger.error({ request_id: entry.id, err }, 'failed to write request log');
    }
  }
}

function round8(n: number): number {
  return Math.round(n * 1e8) / 1e8;
}

function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof LlmError) {
    return e.kind === 'timeout'
      ? new AppError('LLM_TIMEOUT', 'The language model did not respond in time.')
      : new AppError('LLM_UNAVAILABLE', 'The language model is currently unavailable.');
  }
  return new AppError('INTERNAL_ERROR', 'An internal error occurred.');
}
