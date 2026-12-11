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

describe('GET /v1/metrics/daily with Postgres', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const key = generateApiKey();
  const otherKey = generateApiKey();
  let keyId: string;
  let otherKeyId: string;

  const row = (overrides: Record<string, unknown>) => ({
    id: randomUUID(),
    apiKeyId: keyId,
    endpoint: '/v1/triage',
    provider: 'ollama',
    model: 'qwen2.5:3b',
    promptVersion: 'triage.v1',
    inputHash: 'h',
    status: 'ok',
    inputTokens: 100,
    outputTokens: 20,
    costUsd: 0.00002,
    latencyMs: 0,
    ...overrides,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const keys = app.get(PrismaApiKeyRepository);
    keyId = (await keys.ensure('metrics', key)).id;
    otherKeyId = (await keys.ensure('metrics-other', otherKey)).id;

    await prisma.requestLog.createMany({
      data: [
        // Ten successful calls: 100, 200, ..., 1000 ms latency and 10..100 ms ttft.
        ...Array.from({ length: 10 }, (_, i) =>
          row({ latencyMs: (i + 1) * 100, ttftMs: (i + 1) * 10 }),
        ),
        // Excluded from latency percentiles: an error and a cache hit.
        row({
          status: 'error',
          errorCode: 'LLM_TIMEOUT',
          latencyMs: 30000,
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
        }),
        row({ cacheHit: true, latencyMs: 1, inputTokens: 0, outputTokens: 0, costUsd: 0 }),
        row({ schemaFailed: true, repaired: true, latencyMs: 550, ttftMs: 55, retryCount: 2 }),
        // Another model on the same day, and another key that must not be visible.
        row({ model: 'qwen2.5:1.5b', latencyMs: 300, fallbackUsed: true }),
        row({ apiKeyId: otherKeyId, latencyMs: 99999 }),
        // Outside the window.
        row({ latencyMs: 77777, createdAt: new Date(Date.now() - 40 * 86_400_000) }),
      ],
    });
  });

  afterAll(async () => {
    await prisma.requestLog.deleteMany({ where: { apiKeyId: { in: [keyId, otherKeyId] } } });
    await prisma.apiKey.deleteMany({ where: { id: { in: [keyId, otherKeyId] } } });
    await app.close();
  });

  it('aggregates tokens, cost and p50/p95 latency per day and model', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/metrics/daily?days=7')
      .set('x-api-key', key);
    expect(res.status).toBe(200);
    expect(res.body.days).toBe(7);

    const today = new Date().toISOString().slice(0, 10);
    const rows = res.body.rows as Array<Record<string, unknown>>;
    expect(rows.map((r) => r.model)).toEqual(['qwen2.5:1.5b', 'qwen2.5:3b']);

    const main = rows.find((r) => r.model === 'qwen2.5:3b');
    // Latencies of successful, non-cached rows: 100..1000 plus 550 (11 values).
    // Sorted, percentile_cont(0.5) is index 5 = 550; percentile_cont(0.95) is index 9.5 = 900 + 0.5 * 100 = 950.
    // Same rule for ttft (10..100 plus 55): p50 = 55, p95 = 95.
    expect(main).toMatchObject({
      day: today,
      requests: 13,
      errors: 1,
      input_tokens: 1100,
      output_tokens: 220,
      latency_p50_ms: 550,
      latency_p95_ms: 950,
      ttft_p50_ms: 55,
      ttft_p95_ms: 95,
      cache_hits: 1,
      schema_failures: 1,
      repairs: 1,
      retries: 2,
      fallbacks: 0,
    });
    expect(rows.find((r) => r.model === 'qwen2.5:1.5b')).toMatchObject({ fallbacks: 1 });
    expect(main?.cost_usd).toBeCloseTo(0.00022, 10);
  });
});
