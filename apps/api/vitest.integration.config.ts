import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/** Integration tests need a real Postgres at DATABASE_URL with migrations applied. */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/integration/**/*.test.ts'],
    environment: 'node',
    env: { LOG_LEVEL: 'silent' },
    fileParallelism: false,
  },
});
