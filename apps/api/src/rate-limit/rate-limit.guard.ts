import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { type Response } from 'express';
import { AppError } from '../common/errors.js';
import { type RequestWithContext } from '../common/request-id.js';
import { RateLimiter } from './rate-limiter.js';

/**
 * Per API key request rate limit. Runs after ApiKeyGuard, so only authenticated
 * callers get a bucket. Rejected requests never reach the model and are not logged.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly limiter: RateLimiter) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.limiter.enabled) return true;
    const http = context.switchToHttp();
    const req = http.getRequest<RequestWithContext>();
    const res = http.getResponse<Response>();

    const decision = this.limiter.take(req.apiKeyId ?? 'anonymous');
    res.setHeader('x-ratelimit-limit', String(decision.limit));
    res.setHeader('x-ratelimit-remaining', String(decision.remaining));
    if (decision.allowed) return true;

    const seconds = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
    throw new AppError(
      'RATE_LIMITED',
      `Rate limit of ${decision.limit} requests per minute exceeded. Retry in ${seconds} s.`,
      { 'retry-after': String(seconds) },
    );
  }
}
