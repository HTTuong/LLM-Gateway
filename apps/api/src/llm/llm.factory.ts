import { type Env } from '../config/env.js';
import { type LlmClient } from './llm.types.js';
import { MockLlmClient } from './mock-llm.client.js';

export function createLlmClient(env: Env): LlmClient {
  switch (env.LLM_PROVIDER) {
    case 'mock':
      return new MockLlmClient();
  }
}
