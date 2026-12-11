import { Injectable } from '@nestjs/common';
import { type ErrorCode, type RecentRequest } from '@llm-gateway/shared';
import { PrismaService } from '../db/prisma.service.js';

/** Read side of the request log for the dashboard. Never selects ticket text or hash. */
@Injectable()
export class RequestsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async recent(
    apiKeyId: string,
    limit: number,
    status: 'ok' | 'error' | undefined,
  ): Promise<RecentRequest[]> {
    const rows = await this.prisma.requestLog.findMany({
      where: { apiKeyId, ...(status ? { status } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: limit,
      select: {
        id: true,
        createdAt: true,
        endpoint: true,
        model: true,
        promptVersion: true,
        status: true,
        errorCode: true,
        inputTokens: true,
        outputTokens: true,
        costUsd: true,
        latencyMs: true,
        ttftMs: true,
        cacheHit: true,
        schemaFailed: true,
        repaired: true,
        llmCalls: true,
        retryCount: true,
        fallbackUsed: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      created_at: r.createdAt.toISOString(),
      endpoint: r.endpoint,
      model: r.model,
      prompt_version: r.promptVersion,
      status: r.status === 'error' ? 'error' : 'ok',
      error_code: r.errorCode as ErrorCode | null,
      input_tokens: r.inputTokens,
      output_tokens: r.outputTokens,
      cost_usd: Number(r.costUsd),
      latency_ms: r.latencyMs,
      ttft_ms: r.ttftMs,
      cache_hit: r.cacheHit,
      schema_failed: r.schemaFailed,
      repaired: r.repaired,
      llm_calls: r.llmCalls,
      retries: r.retryCount,
      fallback_used: r.fallbackUsed,
    }));
  }
}
