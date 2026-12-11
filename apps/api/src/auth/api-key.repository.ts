import { Injectable } from '@nestjs/common';
import { type ApiKeyLimits } from '../budget/budget.js';
import { PrismaService } from '../db/prisma.service.js';
import { apiKeyPrefix, hashApiKey } from './api-key.js';

export const API_KEY_REPOSITORY = Symbol('API_KEY_REPOSITORY');

export interface ApiKeyRecord {
  id: string;
  name: string;
  limits?: ApiKeyLimits;
}

export interface ApiKeyRepository {
  findActiveByHash(keyHash: string): Promise<ApiKeyRecord | null>;
}

@Injectable()
export class PrismaApiKeyRepository implements ApiKeyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findActiveByHash(keyHash: string): Promise<ApiKeyRecord | null> {
    const key = await this.prisma.apiKey.findFirst({
      where: { keyHash, active: true },
      select: { id: true, name: true, dailyTokenLimit: true, dailyCostLimitUsd: true },
    });
    if (!key) return null;
    return {
      id: key.id,
      name: key.name,
      limits: {
        dailyTokenLimit: key.dailyTokenLimit,
        dailyCostLimitUsd: key.dailyCostLimitUsd === null ? null : Number(key.dailyCostLimitUsd),
      },
    };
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
