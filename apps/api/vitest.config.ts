import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC is used instead of esbuild because NestJS dependency injection
// needs emitted decorator metadata, which esbuild does not produce.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.test.ts', 'test/*.test.ts'],
    environment: 'node',
    env: {
      LOG_LEVEL: 'silent',
      LLM_RETRY_BASE_MS: '0',
      CACHE_TTL_SECONDS: '0',
      RATE_LIMIT_PER_MINUTE: '0',
    },
  },
});
