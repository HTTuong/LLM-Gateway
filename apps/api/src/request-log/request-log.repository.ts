import { Injectable } from '@nestjs/common';
import { PrismaService } from '../db/prisma.service.js';

export const REQUEST_LOG_REPOSITORY = Symbol('REQUEST_LOG_REPOSITORY');

export interface RequestLogEntry {
  id: string;
  apiKeyId: string | null;
  endpoint: string;
  provider: string;
  model: string;
  promptVersion: string;
  inputHash: string;
  inputText: string | null;
  status: 'ok' | 'error';
  errorCode: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  ttftMs: number | null;
  cacheHit: boolean;
  schemaFailed: boolean;
  repaired: boolean;
  llmCalls: number;
  retryCount: number;
  fallbackUsed: boolean;
}

export interface RequestLogRepository {
  insert(entry: RequestLogEntry): Promise<void>;
}

@Injectable()
export class PrismaRequestLogRepository implements RequestLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async insert(entry: RequestLogEntry): Promise<void> {
    await this.prisma.requestLog.create({ data: entry });
  }
}
