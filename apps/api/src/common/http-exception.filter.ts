import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
} from '@nestjs/common';
import { type ErrorCode, type ErrorResponse } from '@llm-gateway/shared';
import { type Response } from 'express';
import { type Logger } from 'pino';
import { AppError } from './errors.js';
import { LOGGER } from './logger.js';
import { type RequestWithContext } from './request-id.js';

function fromStatus(status: number): ErrorCode {
  if (status === 401 || status === 403) return 'UNAUTHORIZED';
  if (status === 404) return 'NOT_FOUND';
  if (status === 413) return 'INPUT_TOO_LARGE';
  if (status === 429) return 'RATE_LIMITED';
  if (status >= 400 && status < 500) return 'INVALID_INPUT';
  return 'INTERNAL_ERROR';
}

/**
 * Turns every error into the stable ErrorResponse shape. Unknown errors become
 * INTERNAL_ERROR with a generic message, so internal or provider details never leak.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@Inject(LOGGER) private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithContext>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? 'unknown';

    let status = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let message = 'An internal error occurred.';

    if (exception instanceof AppError) {
      status = exception.status;
      code = exception.code;
      message = exception.message;
      res.set(exception.headers);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = fromStatus(status);
      message = status === 404 ? 'Route not found.' : 'The request could not be processed.';
    } else if (isHttpLike(exception)) {
      // Errors raised by Express middleware such as the JSON body parser.
      status = exception.status;
      code = fromStatus(status);
      message = status === 413 ? 'Request body is too large.' : 'The request body is invalid.';
    }

    if (status >= 500) {
      this.logger.error({ request_id: requestId, err: exception }, 'request failed');
    }

    const body: ErrorResponse = { error: { code, message, request_id: requestId } };
    res.status(status).json(body);
  }
}

function isHttpLike(e: unknown): e is { status: number } {
  return (
    typeof e === 'object' &&
    e !== null &&
    'status' in e &&
    typeof (e as { status: unknown }).status === 'number' &&
    (e as { status: number }).status >= 400 &&
    (e as { status: number }).status < 500
  );
}
