import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { type RecentRequestsResponse } from '@llm-gateway/shared';
import { z } from 'zod';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { AppError } from '../common/errors.js';
import { type RequestWithContext } from '../common/request-id.js';
import { RequestsRepository } from './requests.repository.js';

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  status: z.enum(['ok', 'error']).optional(),
});

/** The calling key's most recent requests, newest first. */
@Controller('v1/requests')
@UseGuards(ApiKeyGuard)
export class RequestsController {
  constructor(private readonly requests: RequestsRepository) {}

  @Get()
  async list(
    @Query() query: Record<string, unknown>,
    @Req() req: RequestWithContext,
  ): Promise<RecentRequestsResponse> {
    const parsed = QuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new AppError(
        'INVALID_INPUT',
        'limit must be an integer from 1 to 200 and status must be "ok" or "error".',
      );
    }
    const { limit, status } = parsed.data;
    return { rows: await this.requests.recent(req.apiKeyId ?? '', limit, status) };
  }
}
