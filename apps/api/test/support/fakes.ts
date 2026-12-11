import { type ApiKeyRecord, type ApiKeyRepository } from '../../src/auth/api-key.repository.js';
import { hashApiKey } from '../../src/auth/api-key.js';
import {
  type RequestLogEntry,
  type RequestLogRepository,
} from '../../src/request-log/request-log.repository.js';

export class InMemoryRequestLog implements RequestLogRepository {
  readonly entries: RequestLogEntry[] = [];
  failNext = false;

  insert(entry: RequestLogEntry): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('db down'));
    }
    this.entries.push(entry);
    return Promise.resolve();
  }
}

export class InMemoryApiKeys implements ApiKeyRepository {
  private readonly byHash = new Map<string, ApiKeyRecord>();

  add(key: string, record: ApiKeyRecord): void {
    this.byHash.set(hashApiKey(key), record);
  }

  findActiveByHash(keyHash: string): Promise<ApiKeyRecord | null> {
    return Promise.resolve(this.byHash.get(keyHash) ?? null);
  }
}

export const VALID_RESULT = {
  category: 'billing',
  priority: 'high',
  summary: 'Customer was charged twice for one order.',
  next_action: 'Refund the duplicate charge and confirm by email.',
} as const;
