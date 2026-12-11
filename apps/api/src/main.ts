import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { PrismaApiKeyRepository } from './auth/api-key.repository.js';
import { LOGGER } from './common/logger.js';
import { ENV, type Env } from './config/env.js';
import { type Logger } from 'pino';

/** Shared HTTP setup, also used by the HTTP tests so they exercise the same pipeline. */
export function configureApp(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: '64kb' });
  app.enableShutdownHooks();
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn'],
    bodyParser: false,
  });
  configureApp(app);
  const env = app.get<Env>(ENV);
  const logger = app.get<Logger>(LOGGER);

  if (env.SEED_API_KEY) {
    await app.get(PrismaApiKeyRepository).ensure('dev-seed', env.SEED_API_KEY);
    logger.info('seed API key ensured');
  }

  await app.listen(env.PORT, '0.0.0.0');
  logger.info(
    { port: env.PORT, provider: env.LLM_PROVIDER, model: env.LLM_MODEL },
    'gateway started',
  );
}

if (process.env['NODE_ENV'] !== 'test' && !process.env['VITEST']) {
  void bootstrap();
}
