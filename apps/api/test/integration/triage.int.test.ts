import 'reflect-metadata';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaApiKeyRepository } from '../../src/auth/api-key.repository.js';
import { generateApiKey } from '../../src/auth/api-key.js';
import { sha256 } from '../../src/common/hash.js';
import { ENV, loadEnv } from '../../src/config/env.js';
import { PrismaService } from '../../src/db/prisma.service.js';
import { configureApp } from '../../src/main.js';

async function startApp(envOverrides: Record<string, string> = {}) {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(loadEnv({ ...process.env, LLM_PROVIDER: 'mock', ...envOverrides }))
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  configureApp(app);
  await app.init();
  return app;
}

describe('POST /v1/triage with Postgres', () => {
  let app: NestExpressApplication;
  let redactApp: NestExpressApplication;
  let prisma: PrismaService;
  const key = generateApiKey();
  let keyId: string;

  beforeAll(async () => {
    app = await startApp();
    redactApp = await startApp({ REDACT_INPUT: 'true' });
    prisma = app.get(PrismaService);
    keyId = (await app.get(PrismaApiKeyRepository).ensure('integration', key)).id;
  });

  afterAll(async () => {
    await prisma.requestLog.deleteMany({ where: { apiKeyId: keyId } });
    await prisma.apiKey.delete({ where: { id: keyId } });
    await app.close();
    await redactApp.close();
  });

  it('authenticates with a hashed key and writes a request log row', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/triage')
      .set('x-api-key', key)
      .send({ ticket: 'My password reset link does not work' });

    expect(res.status).toBe(200);
    expect(res.body.result.category).toBe('account_access');

    const row = await prisma.requestLog.findUniqueOrThrow({
      where: { id: res.body.meta.request_id },
    });
    expect(row).toMatchObject({
      apiKeyId: keyId,
      endpoint: '/v1/triage',
      provider: 'mock',
      promptVersion: 'triage.v3',
      status: 'ok',
      inputText: 'My password reset link does not work',
      inputTokens: res.body.meta.input_tokens,
      outputTokens: res.body.meta.output_tokens,
      llmCalls: 1,
    });
  });

  it('stores the hash and no text when redaction is on', async () => {
    const res = await request(redactApp.getHttpServer())
      .post('/v1/triage')
      .set('x-api-key', key)
      .send({ ticket: 'Private: my card 4111 was charged twice' });

    expect(res.status).toBe(200);
    const row = await prisma.requestLog.findUniqueOrThrow({
      where: { id: res.body.meta.request_id },
    });
    expect(row.inputText).toBeNull();
    expect(row.inputHash).toBe(sha256('Private: my card 4111 was charged twice'));
  });

  it('does not log input validation failures, which never reach the model', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/triage')
      .set('x-api-key', key)
      .send({ ticket: 'x'.repeat(5000) });
    expect(res.status).toBe(413);
    // Validation failures happen before any model call and are not billed, so they are not logged.
    const count = await prisma.requestLog.count({ where: { apiKeyId: keyId, status: 'error' } });
    expect(count).toBe(0);
  });

  it('serves a repeated ticket from the cache and logs the hit', async () => {
    const send = () =>
      request(app.getHttpServer())
        .post('/v1/triage')
        .set('x-api-key', key)
        .send({ ticket: 'The parcel tracking page shows nothing' });
    const first = await send();
    const second = await send();
    expect(first.body.meta.cache_hit).toBe(false);
    expect(second.body.meta.cache_hit).toBe(true);
    expect(second.body.result).toEqual(first.body.result);

    const row = await prisma.requestLog.findUniqueOrThrow({
      where: { id: second.body.meta.request_id },
    });
    expect(row).toMatchObject({ cacheHit: true, llmCalls: 0, inputTokens: 0, status: 'ok' });
    expect(Number(row.costUsd)).toBe(0);
  });

  it('enforces a daily token limit stored on the key', async () => {
    const limitedKey = generateApiKey();
    const { id } = await app.get(PrismaApiKeyRepository).ensure('integration-limited', limitedKey);
    await prisma.apiKey.update({ where: { id }, data: { dailyTokenLimit: 1 } });
    const send = (ticket: string) =>
      request(app.getHttpServer()).post('/v1/triage').set('x-api-key', limitedKey).send({ ticket });

    try {
      expect((await send('First ticket of the day')).status).toBe(200);
      const res = await send('Second ticket of the day');
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('BUDGET_EXCEEDED');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      const row = await prisma.requestLog.findUniqueOrThrow({
        where: { id: res.body.error.request_id },
      });
      expect(row).toMatchObject({ status: 'error', errorCode: 'BUDGET_EXCEEDED', llmCalls: 0 });
    } finally {
      await prisma.requestLog.deleteMany({ where: { apiKeyId: id } });
      await prisma.apiKey.delete({ where: { id } });
    }
  });

  it('rejects a key that is not in the database', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/triage')
      .set('x-api-key', generateApiKey())
      .send({ ticket: 'hello' });
    expect(res.status).toBe(401);
  });
});
