import { performance } from 'node:perf_hooks';
import { Inject, Injectable } from '@nestjs/common';
import { type TriageResponse, type TriageResult } from '@llm-gateway/shared';
import { type Logger } from 'pino';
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
}

const REPAIR_PROMPT = 'repair.v1';

/** Neutralizes tags that could close the <ticket> data block early (a prompt-injection trick). */
export function escapeTicket(text: string): string {
  return text.replace(/<\s*\/?\s*ticket\s*>/gi, '[tag removed]');
}

interface CallStats {
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  schemaFailed: boolean;
  repaired: boolean;
}

@Injectable()
export class TriageService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
    private readonly prompts: PromptStore,
    @Inject(REQUEST_LOG_REPOSITORY) private readonly requestLog: RequestLogRepository,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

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
    const model = this.env.LLM_MODEL;
    const stats: CallStats = {
      llmCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      schemaFailed: false,
      repaired: false,
    };
    const base = {
      id: ctx.requestId,
      apiKeyId: ctx.apiKeyId,
      endpoint: '/v1/triage',
      provider: this.llm.provider,
      model,
      promptVersion,
      inputHash: sha256(ticket),
      inputText: this.env.REDACT_INPUT ? null : ticket,
      cacheHit: false,
    };

    try {
      const result = await this.runWithRepair(ticket, promptVersion, model, stats);
      const latencyMs = Math.round(performance.now() - started);
      await this.record({ ...base, ...stats, status: 'ok', errorCode: null, latencyMs });
      return {
        result,
        meta: {
          request_id: ctx.requestId,
          provider: this.llm.provider,
          model,
          prompt_version: promptVersion,
          input_tokens: stats.inputTokens,
          output_tokens: stats.outputTokens,
          latency_ms: latencyMs,
          cache_hit: false,
          schema_failed: stats.schemaFailed,
          repaired: stats.repaired,
          llm_calls: stats.llmCalls,
        },
      };
    } catch (e) {
      const error = toAppError(e);
      const latencyMs = Math.round(performance.now() - started);
      await this.record({ ...base, ...stats, status: 'error', errorCode: error.code, latencyMs });
      throw error;
    }
  }

  /** One model call; if the reply fails validation, one repair call that includes the error. */
  private async runWithRepair(
    ticket: string,
    promptVersion: string,
    model: string,
    stats: CallStats,
  ): Promise<TriageResult> {
    const prompt = this.prompts.get(promptVersion);
    const messages: LlmMessage[] = [
      { role: 'user', content: renderTemplate(prompt.user, { ticket: escapeTicket(ticket) }) },
    ];

    const first = await this.call(model, prompt.system, messages, stats);
    const parsed = parseTriageOutput(first.text);
    if (parsed.ok) return parsed.value;

    stats.schemaFailed = true;
    const repair = this.prompts.get(REPAIR_PROMPT);
    const second = await this.call(
      model,
      prompt.system,
      [
        ...messages,
        { role: 'assistant', content: first.text },
        { role: 'user', content: renderTemplate(repair.user, { error: parsed.error }) },
      ],
      stats,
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

  private async call(
    model: string,
    system: string,
    messages: LlmMessage[],
    stats: CallStats,
  ): Promise<LlmResponse> {
    stats.llmCalls += 1;
    const response = await this.llm.complete({
      model,
      system,
      messages,
      maxOutputTokens: this.env.MAX_OUTPUT_TOKENS,
    });
    stats.inputTokens += response.usage.inputTokens;
    stats.outputTokens += response.usage.outputTokens;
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
        latency_ms: entry.latencyMs,
        llm_calls: entry.llmCalls,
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

function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof LlmError) {
    return e.kind === 'timeout'
      ? new AppError('LLM_TIMEOUT', 'The language model did not respond in time.')
      : new AppError('LLM_UNAVAILABLE', 'The language model is currently unavailable.');
  }
  return new AppError('INTERNAL_ERROR', 'An internal error occurred.');
}
