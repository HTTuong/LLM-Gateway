import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { type ErrorResponse, TriageRequestSchema, type TriageResponse } from '@llm-gateway/shared';
import { type Response } from 'express';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { AppError } from '../common/errors.js';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard.js';
import { type RequestWithContext } from '../common/request-id.js';
import { TriageService } from './triage.service.js';

function parseBody(body: unknown): string {
  const parsed = TriageRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('INVALID_INPUT', 'Body must be a JSON object with a string "ticket" field.');
  }
  return parsed.data.ticket;
}

@Controller('v1/triage')
@UseGuards(ApiKeyGuard, RateLimitGuard)
export class TriageController {
  constructor(private readonly triage: TriageService) {}

  @Post()
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: RequestWithContext): Promise<TriageResponse> {
    return this.triage.triage(parseBody(body), {
      requestId: req.requestId ?? 'unknown',
      apiKeyId: req.apiKeyId ?? null,
      ...(req.apiKeyLimits ? { limits: req.apiKeyLimits } : {}),
    });
  }

  /**
   * Streaming variant (Server-Sent Events): `token` events carry text deltas of the
   * model reply, then one `result` event with the validated result and meta, or one
   * `error` event. Errors raised before the first event use a normal JSON error response.
   */
  @Post('stream')
  async stream(
    @Body() body: unknown,
    @Req() req: RequestWithContext,
    @Res() res: Response,
  ): Promise<void> {
    const ticket = parseBody(body);
    const requestId = req.requestId ?? 'unknown';
    let open = false;
    const send = (event: string, data: unknown) => {
      if (res.destroyed || res.writableEnded) return; // client already gone
      if (!open) {
        res.status(200).set({
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        res.flushHeaders();
        open = true;
      }
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Stop generating (and paying for) tokens nobody will read.
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });

    try {
      const out = await this.triage.triage(ticket, {
        requestId,
        apiKeyId: req.apiKeyId ?? null,
        ...(req.apiKeyLimits ? { limits: req.apiKeyLimits } : {}),
        endpoint: '/v1/triage/stream',
        signal: abort.signal,
        onToken: (delta) => send('token', { delta }),
      });
      send('result', out);
    } catch (e) {
      if (!open) throw e;
      const err =
        e instanceof AppError ? e : new AppError('INTERNAL_ERROR', 'An internal error occurred.');
      const payload: ErrorResponse = {
        error: { code: err.code, message: err.message, request_id: requestId },
      };
      send('error', payload);
    }
    if (!res.destroyed) res.end();
  }
}
