export const LLM_CLIENT = Symbol('LLM_CLIENT');

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmRequest {
  model: string;
  system: string;
  messages: LlmMessage[];
  maxOutputTokens: number;
  /** When set, the provider is asked to constrain output to this JSON schema. */
  jsonSchema?: Record<string, unknown>;
  signal?: AbortSignal;
  /** Called with each text delta as it streams in (used by the SSE endpoint). */
  onToken?: (delta: string) => void;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmResponse {
  text: string;
  model: string;
  usage: LlmUsage;
  stopReason: string;
  /** Milliseconds from sending the request to the first non-empty text delta; null if not streamed. */
  ttftMs: number | null;
}

/** Provider-neutral client. Adapters translate provider errors into LlmError. */
export interface LlmClient {
  readonly provider: string;
  complete(request: LlmRequest): Promise<LlmResponse>;
}

/**
 * Normalized provider failure. `retryable` drives the retry policy:
 * only rate limits, 5xx and transport failures are retried.
 */
export type LlmErrorKind =
  'rate_limited' | 'server_error' | 'timeout' | 'unavailable' | 'bad_request' | 'auth';

export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }

  get retryable(): boolean {
    return (
      this.kind === 'rate_limited' || this.kind === 'server_error' || this.kind === 'unavailable'
    );
  }
}
