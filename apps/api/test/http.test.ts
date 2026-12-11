import 'reflect-metadata';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { API_KEY_REPOSITORY } from '../src/auth/api-key.repository.js';
import { LLM_CLIENT, LlmError } from '../src/llm/llm.types.js';
import { MockLlmClient } from '../src/llm/mock-llm.client.js';
import { configureApp } from '../src/main.js';
import { REQUEST_LOG_REPOSITORY } from '../src/request-log/request-log.repository.js';
import { InMemoryApiKeys, InMemoryRequestLog, VALID_RESULT } from './support/fakes.js';

const KEY = 'gw_test_key_0123456789abcdefghijkl';

describe('HTTP API (in-memory repositories, mock LLM)', () => {
  let app: NestExpressApplication;
  const log = new InMemoryRequestLog();

  beforeAll(async () => {
    const keys = new InMemoryApiKeys();
    keys.add(KEY, { id: 'key-1', name: 'test' });
    const llm = new MockLlmClient((req) =>
      req.messages[0]?.content.includes('PROVIDER_DOWN')
        ? new LlmError('server_error', 'Anthropic secret internal detail', 503)
        : JSON.stringify(VALID_RESULT),
    );
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(API_KEY_REPOSITORY)
      .useValue(keys)
      .overrideProvider(REQUEST_LOG_REPOSITORY)
      .useValue(log)
      .overrideProvider(LLM_CLIENT)
      .useValue(llm)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (body: unknown, key: string | null = KEY) => {
    const r = request(app.getHttpServer()).post('/v1/triage');
    return key ? r.set('x-api-key', key).send(body as object) : r.send(body as object);
  };

  it('GET /health returns ok', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('returns the result, meta and a request id header', async () => {
    const res = await post({ ticket: 'I was charged twice' });
    expect(res.status).toBe(200);
    expect(res.body.result).toEqual(VALID_RESULT);
    expect(res.body.meta.request_id).toBe(res.headers['x-request-id']);
    expect(res.body.meta).toMatchObject({
      provider: 'mock',
      prompt_version: 'triage.v1',
      llm_calls: 1,
    });
  });

  it('echoes a caller-supplied UUID request id', async () => {
    const id = '3f1c2a5e-8b7d-4c6e-9f00-123456789abc';
    const res = await post({ ticket: 'hello' }).set('x-request-id', id);
    expect(res.headers['x-request-id']).toBe(id);
    expect(res.body.meta.request_id).toBe(id);
  });

  it('rejects a missing API key with 401', async () => {
    const res = await post({ ticket: 'hello' }, null);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.request_id).toBe(res.headers['x-request-id']);
  });

  it('rejects an unknown API key with 401', async () => {
    const res = await post({ ticket: 'hello' }, 'gw_wrong');
    expect(res.status).toBe(401);
  });

  it('rejects a malformed body with 400', async () => {
    const res = await post({ text: 'hello' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });

  it('rejects invalid JSON with 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/triage')
      .set('x-api-key', KEY)
      .set('content-type', 'application/json')
      .send('{"ticket": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });

  it('rejects a ticket over the character limit with 413', async () => {
    const res = await post({ ticket: 'a'.repeat(4001) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('INPUT_TOO_LARGE');
  });

  it('rejects a body over the size limit with 413', async () => {
    const res = await post({ ticket: 'a'.repeat(70_000) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('INPUT_TOO_LARGE');
  });

  it('returns 503 without provider details when the LLM fails', async () => {
    const res = await post({ ticket: 'PROVIDER_DOWN please help' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('LLM_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toMatch(/Anthropic|secret/);
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('streams token events and a final result event over SSE', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/triage/stream')
      .set('x-api-key', KEY)
      .send({ ticket: 'I was charged twice' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/event-stream/);
    const events = res.text
      .trim()
      .split('\n\n')
      .map((block) => {
        const [eventLine, dataLine] = block.split('\n');
        return { event: eventLine?.slice(7), data: JSON.parse(dataLine?.slice(6) ?? 'null') };
      });
    expect(events[0]?.event).toBe('token');
    const last = events.at(-1);
    expect(last?.event).toBe('result');
    expect(last?.data.result).toEqual(VALID_RESULT);
    expect(last?.data.meta.request_id).toBe(res.headers['x-request-id']);
    const logged = log.entries.find((e) => e.id === res.headers['x-request-id']);
    expect(logged?.endpoint).toBe('/v1/triage/stream');
  });

  it('returns a normal JSON error when the stream fails before the first event', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/triage/stream')
      .set('x-api-key', KEY)
      .send({ ticket: 'PROVIDER_DOWN' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('LLM_UNAVAILABLE');
  });

  it('includes reference cost, cost basis and ttft in meta', async () => {
    const res = await post({ ticket: 'I was charged twice' });
    expect(res.body.meta.cost_usd).toBeGreaterThan(0);
    expect(res.body.meta.cost_basis).toMatch(/^reference:/);
    expect(res.body.meta).toHaveProperty('ttft_ms');
  });

  it.each(['limit=0', 'limit=500', 'status=maybe'])(
    'validates the requests query (%s)',
    async (query) => {
      const res = await request(app.getHttpServer())
        .get(`/v1/requests?${query}`)
        .set('x-api-key', KEY);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_INPUT');
    },
  );

  it('requires a key for the request list', async () => {
    const res = await request(app.getHttpServer()).get('/v1/requests');
    expect(res.status).toBe(401);
  });

  it('validates the metrics days parameter', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/metrics/daily?days=500')
      .set('x-api-key', KEY);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });
});
