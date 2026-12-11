import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaApiKeyRepository } from '../../src/auth/api-key.repository.js';
import { generateApiKey } from '../../src/auth/api-key.js';
import { PrismaService } from '../../src/db/prisma.service.js';
import { configureApp } from '../../src/main.js';

describe('GET /v1/requests with Postgres', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const key = generateApiKey();
  const otherKey = generateApiKey();
  let keyId: string;
  let otherKeyId: string;

  const row = (minutesAgo: number, overrides: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    apiKeyId: keyId,
    endpoint: '/v1/triage',
    provider: 'ollama',
    model: 'qwen2.5:3b',
    promptVersion: 'triage.v1',
    inputHash: 'secret-hash',
    inputText: 'secret ticket text',
    status: 'ok',
    inputTokens: 100,
    outputTokens: 20,
    costUsd: 0.00002,
    latencyMs: 1500,
    createdAt: new Date(Date.now() - minutesAgo * 60_000),
    ...overrides,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const keys = app.get(PrismaApiKeyRepository);
    keyId = (await keys.ensure('requests', key)).id;
    otherKeyId = (await keys.ensure('requests-other', otherKey)).id;
    await prisma.requestLog.createMany({
      data: [
        row(30),
        row(20, { status: 'error', errorCode: 'LLM_TIMEOUT', retryCount: 2 }),
        row(10, { cacheHit: true, fallbackUsed: true }),
        row(5, { apiKeyId: otherKeyId }),
      ],
    });
  });

  afterAll(async () => {
    await prisma.requestLog.deleteMany({ where: { apiKeyId: { in: [keyId, otherKeyId] } } });
    await prisma.apiKey.deleteMany({ where: { id: { in: [keyId, otherKeyId] } } });
    await app.close();
  });

  const get = (query = '') =>
    request(app.getHttpServer()).get(`/v1/requests${query}`).set('x-api-key', key);

  it("lists the caller's requests newest first without ticket text", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const rows = res.body.rows as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.cache_hit)).toEqual([true, false, false]);
    expect(rows[0]).toMatchObject({ fallback_used: true, model: 'qwen2.5:3b', cost_usd: 0.00002 });
    expect(rows[1]).toMatchObject({ status: 'error', error_code: 'LLM_TIMEOUT', retries: 2 });
    expect(JSON.stringify(res.body)).not.toMatch(/secret/);
  });

  it('filters by status and applies the limit', async () => {
    const errors = await get('?status=error');
    expect(errors.body.rows).toHaveLength(1);
    const limited = await get('?limit=1');
    expect(limited.body.rows).toHaveLength(1);
    expect(limited.body.rows[0].cache_hit).toBe(true);
  });
});
