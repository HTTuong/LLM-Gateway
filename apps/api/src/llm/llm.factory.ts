import { type Env } from '../config/env.js';
import { type LlmClient } from './llm.types.js';
import { MockLlmClient } from './mock-llm.client.js';
import { OllamaLlmClient } from './ollama-llm.client.js';

export function createLlmClient(env: Env): LlmClient {
  switch (env.LLM_PROVIDER) {
    case 'mock':
      return new MockLlmClient();
    case 'ollama':
      return new OllamaLlmClient({ baseUrl: env.OLLAMA_BASE_URL, timeoutMs: env.LLM_TIMEOUT_MS });
  }
}
