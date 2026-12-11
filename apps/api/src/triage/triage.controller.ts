import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { TriageRequestSchema, type TriageResponse } from '@llm-gateway/shared';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { AppError } from '../common/errors.js';
import { type RequestWithContext } from '../common/request-id.js';
import { TriageService } from './triage.service.js';

@Controller('v1/triage')
@UseGuards(ApiKeyGuard)
export class TriageController {
  constructor(private readonly triage: TriageService) {}

  @Post()
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: RequestWithContext): Promise<TriageResponse> {
    const parsed = TriageRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(
        'INVALID_INPUT',
        'Body must be a JSON object with a string "ticket" field.',
      );
    }
    return this.triage.triage(parsed.data.ticket, {
      requestId: req.requestId ?? 'unknown',
      apiKeyId: req.apiKeyId ?? null,
    });
  }
}
