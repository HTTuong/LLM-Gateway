import 'reflect-metadata';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { API_KEY_REPOSITORY } from '../src/auth/api-key.repository.js';
import { LLM_CLIENT } from '../src/llm/llm.types.js';
import { MockLlmClient } from '../src/llm/mock-llm.client.js';
import { configureApp } from '../src/main.js';
import { RateLimiter } from '../src/rate-limit/rate-limiter.js';
import { REQUEST_LOG_REPOSITORY } from '../src/request-log/request-log.repository.js';
import { InMemoryApiKeys, InMemoryRequestLog } from './support/fakes.js';

const KEY_A = 'gw_test_key_a_0123456789abcdefghij';
const KEY_B = 'gw_test_key_b_0123456789abcdefghij';

describe('rate limit per API key (HTTP)', () => {
  let app: NestExpressApplication;
  const llm = new MockLlmClient();
  const log = new InMemoryRequestLog();

  beforeAll(async () => {
    const keys = new InMemoryApiKeys();
    keys.add(KEY_A, { id: 'key-a', name: 'a' });
    keys.add(KEY_B, { id: 'key-b', name: 'b' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(API_KEY_REPOSITORY)
      .useValue(keys)
      .overrideProvider(REQUEST_LOG_REPOSITORY)
      .useValue(log)
      .overrideProvider(LLM_CLIENT)
      .useValue(llm)
      .overrideProvider(RateLimiter)
      .useValue(new RateLimiter(2))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (key: string, path = '/v1/triage') =>
    request(app.getHttpServer()).post(path).set('x-api-key', key).send({ ticket: 'hello' });

  it('returns 429 with Retry-After once the key has used its requests', async () => {
    const first = await post(KEY_A);
    expect(first.status).toBe(200);
    expect(first.headers['x-ratelimit-limit']).toBe('2');
    expect(first.headers['x-ratelimit-remaining']).toBe('1');

    // The streaming endpoint shares the same bucket.
    expect((await post(KEY_A, '/v1/triage/stream')).status).toBe(200);

    const callsBefore = llm.calls.length;
    const logBefore = log.entries.length;
    const limited = await post(KEY_A);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.body.error.request_id).toBe(limited.headers['x-request-id']);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(llm.calls.length).toBe(callsBefore);
    expect(log.entries.length).toBe(logBefore);
  });

  it('does not limit other keys', async () => {
    expect((await post(KEY_B)).status).toBe(200);
  });

  it('checks the key before counting, so bad keys get 401', async () => {
    const res = await post('gw_unknown_key_0123456789abcdefgh');
    expect(res.status).toBe(401);
  });
});
