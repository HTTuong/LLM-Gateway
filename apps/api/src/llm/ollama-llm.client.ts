import { performance } from 'node:perf_hooks';
import { type LlmClient, LlmError, type LlmRequest, type LlmResponse } from './llm.types.js';

export interface OllamaOptions {
  baseUrl: string;
  timeoutMs: number;
  fetchFn?: typeof fetch;
}

interface OllamaChunk {
  message?: { content?: string };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

/**
 * Adapter for a local Ollama server (POST /api/chat). Always streams internally so
 * time to first token is measured on every call. Token counts come from the final
 * chunk (prompt_eval_count, eval_count), never from an estimate.
 */
export class OllamaLlmClient implements LlmClient {
  readonly provider = 'ollama';
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: OllamaOptions) {
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    const timeout = AbortSignal.timeout(this.options.timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const started = performance.now();

    try {
      const res = await this.fetchFn(`${this.options.baseUrl.replace(/\/$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal,
        body: JSON.stringify({
          model: request.model,
          stream: true,
          messages: [
            ...(request.system ? [{ role: 'system', content: request.system }] : []),
            ...request.messages,
          ],
          ...(request.jsonSchema ? { format: request.jsonSchema } : {}),
          options: { temperature: 0, seed: 42, num_predict: request.maxOutputTokens },
        }),
      });

      if (!res.ok || !res.body) throw await httpError(res);
      return await this.readStream(res.body, request, started);
    } catch (e) {
      throw toLlmError(e, timeout);
    }
  }

  private async readStream(
    body: ReadableStream<Uint8Array>,
    request: LlmRequest,
    started: number,
  ): Promise<LlmResponse> {
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let ttftMs: number | null = null;
    let final: OllamaChunk | null = null;

    const handle = (line: string) => {
      if (!line.trim()) return;
      const chunk = JSON.parse(line) as OllamaChunk;
      if (chunk.error) throw new LlmError('server_error', `Ollama stream error: ${chunk.error}`);
      const delta = chunk.message?.content ?? '';
      if (delta) {
        ttftMs ??= Math.round(performance.now() - started);
        text += delta;
        request.onToken?.(delta);
      }
      if (chunk.done) final = chunk;
    };

    for await (const part of body) {
      buffer += decoder.decode(part, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        handle(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
      }
    }
    handle(buffer + decoder.decode());

    const done = final as OllamaChunk | null;
    if (!done) throw new LlmError('server_error', 'Ollama stream ended without a final chunk');
    return {
      text,
      model: request.model,
      usage: { inputTokens: done.prompt_eval_count ?? 0, outputTokens: done.eval_count ?? 0 },
      stopReason: done.done_reason === 'length' ? 'max_tokens' : (done.done_reason ?? 'stop'),
      ttftMs,
    };
  }
}

async function httpError(res: Response): Promise<LlmError> {
  const detail = await res.text().catch(() => '');
  const msg = `Ollama HTTP ${res.status}: ${detail.slice(0, 200)}`;
  if (res.status === 429) return new LlmError('rate_limited', msg, res.status);
  if (res.status >= 500) return new LlmError('server_error', msg, res.status);
  return new LlmError('bad_request', msg, res.status);
}

function toLlmError(e: unknown, timeout: AbortSignal): LlmError {
  if (e instanceof LlmError) return e;
  if (timeout.aborted) return new LlmError('timeout', 'Ollama request timed out');
  if (e instanceof Error && e.name === 'AbortError')
    return new LlmError('timeout', 'Request aborted');
  if (e instanceof SyntaxError)
    return new LlmError('server_error', `Malformed Ollama stream: ${e.message}`);
  // fetch() rejects with TypeError for connection failures (refused, DNS, reset).
  return new LlmError('unavailable', `Ollama unreachable: ${(e as Error).message}`);
}
