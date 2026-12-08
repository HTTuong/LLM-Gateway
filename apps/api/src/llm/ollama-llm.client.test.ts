import { describe, expect, it, vi } from 'vitest';
import { LlmError, type LlmRequest } from './llm.types.js';
import { OllamaLlmClient } from './ollama-llm.client.js';

const request: LlmRequest = {
  model: 'qwen2.5:3b',
  system: 'sys',
  messages: [{ role: 'user', content: 'hi' }],
  maxOutputTokens: 100,
};

function streamResponse(lines: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      // Split across chunk boundaries on purpose to exercise line buffering.
      const all = lines.join('\n');
      const mid = Math.floor(all.length / 2);
      controller.enqueue(encoder.encode(all.slice(0, mid)));
      controller.enqueue(encoder.encode(all.slice(mid)));
      controller.close();
    },
  });
  return new Response(body, { status });
}

const okLines = [
  JSON.stringify({ message: { content: '' }, done: false }),
  JSON.stringify({ message: { content: '{"a":' }, done: false }),
  JSON.stringify({ message: { content: '1}' }, done: false }),
  JSON.stringify({
    message: { content: '' },
    done: true,
    done_reason: 'stop',
    prompt_eval_count: 321,
    eval_count: 12,
  }),
];

function client(fetchFn: typeof fetch, timeoutMs = 5000) {
  return new OllamaLlmClient({ baseUrl: 'http://ollama:11434/', timeoutMs, fetchFn });
}

describe('OllamaLlmClient', () => {
  it('streams text, reports real usage and time to first token', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(streamResponse(okLines));
    const deltas: string[] = [];
    const res = await client(fetchFn).complete({ ...request, onToken: (d) => deltas.push(d) });

    expect(res).toMatchObject({
      text: '{"a":1}',
      usage: { inputTokens: 321, outputTokens: 12 },
      stopReason: 'stop',
      model: 'qwen2.5:3b',
    });
    expect(res.ttftMs).toBeTypeOf('number');
    expect(deltas).toEqual(['{"a":', '1}']);
  });

  it('sends system prompt, JSON schema and generation limits', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(streamResponse(okLines));
    await client(fetchFn).complete({ ...request, jsonSchema: { type: 'object' } });

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('http://ollama:11434/api/chat');
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: 'qwen2.5:3b',
      stream: true,
      format: { type: 'object' },
      options: { temperature: 0, num_predict: 100 },
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'hi' },
      ],
    });
  });

  it('maps done_reason=length to max_tokens', async () => {
    const lines = [
      JSON.stringify({
        message: { content: '{' },
        done: true,
        done_reason: 'length',
        eval_count: 100,
      }),
    ];
    const res = await client(
      vi.fn<typeof fetch>().mockResolvedValue(streamResponse(lines)),
    ).complete(request);
    expect(res.stopReason).toBe('max_tokens');
  });

  it.each([
    [500, 'server_error', true],
    [503, 'server_error', true],
    [429, 'rate_limited', true],
    [404, 'bad_request', false],
  ] as const)('maps HTTP %i to %s (retryable=%s)', async (status, kind, retryable) => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{"error":"x"}', { status }));
    const err = await client(fetchFn)
      .complete(request)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect((err as LlmError).kind).toBe(kind);
    expect((err as LlmError).retryable).toBe(retryable);
  });

  it('maps a refused connection to unavailable', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'));
    const err = await client(fetchFn)
      .complete(request)
      .catch((e: unknown) => e);
    expect((err as LlmError).kind).toBe('unavailable');
  });

  it('times out a slow response', async () => {
    const fetchFn: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    const err = await client(fetchFn, 30)
      .complete(request)
      .catch((e: unknown) => e);
    expect((err as LlmError).kind).toBe('timeout');
  });

  it('maps an error line inside the stream', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(streamResponse([JSON.stringify({ error: 'model crashed' })]));
    const err = await client(fetchFn)
      .complete(request)
      .catch((e: unknown) => e);
    expect((err as LlmError).kind).toBe('server_error');
  });

  it('rejects a stream that ends without a final chunk', async () => {
    const lines = [JSON.stringify({ message: { content: 'partial' }, done: false })];
    const err = await client(vi.fn<typeof fetch>().mockResolvedValue(streamResponse(lines)))
      .complete(request)
      .catch((e: unknown) => e);
    expect((err as LlmError).kind).toBe('server_error');
  });
});
