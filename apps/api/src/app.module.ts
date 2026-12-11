import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { API_KEY_REPOSITORY, PrismaApiKeyRepository } from './auth/api-key.repository.js';
import { ApiKeyGuard } from './auth/api-key.guard.js';
import { ResponseCache } from './cache/response-cache.js';
import { AllExceptionsFilter } from './common/http-exception.filter.js';
import { createLogger, LOGGER } from './common/logger.js';
import { requestIdMiddleware } from './common/request-id.js';
import { ENV, type Env, loadEnv } from './config/env.js';
import { PrismaService } from './db/prisma.service.js';
import { HealthController } from './health/health.controller.js';
import { createLlmClient } from './llm/llm.factory.js';
import { LLM_CLIENT } from './llm/llm.types.js';
import { MetricsController } from './metrics/metrics.controller.js';
import { MetricsRepository } from './metrics/metrics.repository.js';
import { PriceBook } from './pricing/pricing.js';
import { PromptStore } from './prompts/prompt-loader.js';
import { RateLimitGuard } from './rate-limit/rate-limit.guard.js';
import { RateLimiter } from './rate-limit/rate-limiter.js';
import {
  PrismaRequestLogRepository,
  REQUEST_LOG_REPOSITORY,
} from './request-log/request-log.repository.js';
import { RequestsController } from './request-log/requests.controller.js';
import { RequestsRepository } from './request-log/requests.repository.js';
import { TriageController } from './triage/triage.controller.js';
import { TriageService } from './triage/triage.service.js';

@Module({
  controllers: [HealthController, TriageController, MetricsController, RequestsController],
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    { provide: LOGGER, inject: [ENV], useFactory: (env: Env) => createLogger(env.LOG_LEVEL) },
    { provide: LLM_CLIENT, inject: [ENV], useFactory: (env: Env) => createLlmClient(env) },
    {
      provide: PromptStore,
      inject: [ENV],
      useFactory: (env: Env) => new PromptStore(env.PROMPTS_DIR),
    },
    {
      provide: PriceBook,
      inject: [ENV],
      useFactory: (env: Env) => {
        const book = PriceBook.fromFile(env.PRICE_CONFIG_PATH);
        // Fail fast on an unpriced model.
        book.priceFor(env.LLM_MODEL);
        if (env.LLM_FALLBACK_MODEL) book.priceFor(env.LLM_FALLBACK_MODEL);
        return book;
      },
    },
    {
      provide: ResponseCache,
      inject: [ENV],
      useFactory: (env: Env) =>
        new ResponseCache(env.CACHE_TTL_SECONDS * 1000, env.CACHE_MAX_ENTRIES),
    },
    PrismaService,
    MetricsRepository,
    RequestsRepository,
    PrismaApiKeyRepository,
    { provide: API_KEY_REPOSITORY, useExisting: PrismaApiKeyRepository },
    { provide: REQUEST_LOG_REPOSITORY, useClass: PrismaRequestLogRepository },
    ApiKeyGuard,
    {
      provide: RateLimiter,
      inject: [ENV],
      useFactory: (env: Env) => new RateLimiter(env.RATE_LIMIT_PER_MINUTE),
    },
    RateLimitGuard,
    TriageService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(requestIdMiddleware).forRoutes('*');
  }
}
