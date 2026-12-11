import { Injectable } from '@nestjs/common';
import { PrismaService } from '../db/prisma.service.js';
import { apiKeyPrefix, hashApiKey } from './api-key.js';

export const API_KEY_REPOSITORY = Symbol('API_KEY_REPOSITORY');

export interface ApiKeyRecord {
  id: string;
  name: string;
}

export interface ApiKeyRepository {
  findActiveByHash(keyHash: string): Promise<ApiKeyRecord | null>;
}

@Injectable()
export class PrismaApiKeyRepository implements ApiKeyRepository {
  constructor(private readonly prisma: PrismaService) {}

  findActiveByHash(keyHash: string): Promise<ApiKeyRecord | null> {
    return this.prisma.apiKey.findFirst({
      where: { keyHash, active: true },
      select: { id: true, name: true },
    });
  }

  /** Idempotently stores a known key (used for the dev seed key). */
  async ensure(name: string, key: string): Promise<ApiKeyRecord> {
    const keyHash = hashApiKey(key);
    return this.prisma.apiKey.upsert({
      where: { keyHash },
      update: {},
      create: { name, keyHash, keyPrefix: apiKeyPrefix(key) },
      select: { id: true, name: true },
    });
  }
}
