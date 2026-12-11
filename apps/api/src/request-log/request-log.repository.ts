import { Injectable } from '@nestjs/common';
import { type Usage } from '../budget/budget.js';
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
  /** Tokens and reference cost a key has used since `since`. */
  usageSince(apiKeyId: string, since: Date): Promise<Usage>;
}

@Injectable()
export class PrismaRequestLogRepository implements RequestLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async insert(entry: RequestLogEntry): Promise<void> {
    await this.prisma.requestLog.create({ data: entry });
  }

  async usageSince(apiKeyId: string, since: Date): Promise<Usage> {
    const sum = await this.prisma.requestLog.aggregate({
      where: { apiKeyId, createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true, costUsd: true },
    });
    return {
      tokens: (sum._sum.inputTokens ?? 0) + (sum._sum.outputTokens ?? 0),
      costUsd: Number(sum._sum.costUsd ?? 0),
    };
  }
}
