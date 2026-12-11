import { randomUUID } from 'node:crypto';
import { type NextFunction, type Request, type Response } from 'express';
import { type ApiKeyLimits } from '../budget/budget.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RequestWithContext extends Request {
  requestId?: string;
  apiKeyId?: string;
  apiKeyLimits?: ApiKeyLimits;
}

/** Accepts a caller-supplied UUID in x-request-id, otherwise generates one, and echoes it back. */
export function requestIdMiddleware(req: RequestWithContext, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const id = incoming && UUID.test(incoming) ? incoming.toLowerCase() : randomUUID();
  req.requestId = id;
  res.setHeader('x-request-id', id);
  next();
}
