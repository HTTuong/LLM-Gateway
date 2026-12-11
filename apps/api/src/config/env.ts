import { resolve } from 'node:path';
import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

/** Environment variables are validated once at startup; the process exits on invalid config. */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  DATABASE_URL: z.string().default('postgresql://gateway:gateway@localhost:5432/gateway'),
  PROMPTS_DIR: z.string().default(resolve(process.cwd(), '../../prompts')),
  PRICE_CONFIG_PATH: z.string().default(resolve(process.cwd(), '../../config/models.json')),
  LLM_PROVIDER: z.enum(['mock', 'ollama']).default('mock'),
  OLLAMA_BASE_URL: z.url().default('http://localhost:11434'),
  /** Per-call timeout for the model, in milliseconds. */
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  /** Retries per model call for rate limits, 5xx and connection failures. 0 disables. */
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  /** Backoff cap for the first retry, doubled per retry (full jitter). */
  LLM_RETRY_BASE_MS: z.coerce.number().int().min(0).default(250),
  LLM_RETRY_MAX_MS: z.coerce.number().int().min(0).default(2000),
  LLM_MODEL: z.string().min(1).default('mock-triage-1'),
  /** Optional second model on the same provider, used when LLM_MODEL fails after retries. */
  LLM_FALLBACK_MODEL: z.string().min(1).optional(),
  /** triage.v3 won the eval in eval/README.md (json_schema output, priority rubric). */
  TRIAGE_PROMPT_VERSION: z.string().default('triage.v3'),
  /** Requests per minute per API key on the triage endpoints (token bucket). 0 disables. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(0).default(60),
  /** Exact-match response cache lifetime. 0 disables the cache. */
  CACHE_TTL_SECONDS: z.coerce.number().int().min(0).default(3600),
  CACHE_MAX_ENTRIES: z.coerce.number().int().min(0).default(1000),
  REDACT_INPUT: bool.default(false),
  MAX_INPUT_CHARS: z.coerce.number().int().positive().default(4000),
  MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(300),
  /** Optional dev key created at startup so the quick start works without a manual step. */
  SEED_API_KEY: z.string().min(16).optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export const ENV = Symbol('ENV');

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}
