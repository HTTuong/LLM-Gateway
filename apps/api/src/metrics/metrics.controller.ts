import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { type DailyMetricsResponse } from '@llm-gateway/shared';
import { z } from 'zod';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { AppError } from '../common/errors.js';
import { type RequestWithContext } from '../common/request-id.js';
import { MetricsRepository } from './metrics.repository.js';

const DaysSchema = z.coerce.number().int().min(1).max(90).default(14);

/** Metrics are scoped to the calling API key. */
@Controller('v1/metrics')
@UseGuards(ApiKeyGuard)
export class MetricsController {
  constructor(private readonly metrics: MetricsRepository) {}

  @Get('daily')
  async daily(
    @Query('days') daysParam: string | undefined,
    @Req() req: RequestWithContext,
  ): Promise<DailyMetricsResponse> {
    const days = DaysSchema.safeParse(daysParam);
    if (!days.success) throw new AppError('INVALID_INPUT', 'days must be an integer from 1 to 90.');
    const rows = await this.metrics.daily(req.apiKeyId ?? '', days.data);
    return { days: days.data, rows };
  }
}
