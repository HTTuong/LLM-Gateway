import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/errors.js';
import { type RequestWithContext } from '../common/request-id.js';
import { hashApiKey } from './api-key.js';
import { API_KEY_REPOSITORY, type ApiKeyRepository } from './api-key.repository.js';

/** Requires a valid, active key in the x-api-key header and attaches its id to the request. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(@Inject(API_KEY_REPOSITORY) private readonly keys: ApiKeyRepository) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithContext>();
    const key = req.header('x-api-key');
    if (!key) throw new AppError('UNAUTHORIZED', 'Missing x-api-key header.');

    const record = await this.keys.findActiveByHash(hashApiKey(key));
    if (!record) throw new AppError('UNAUTHORIZED', 'Invalid or inactive API key.');

    req.apiKeyId = record.id;
    if (record.limits) req.apiKeyLimits = record.limits;
    return true;
  }
}
