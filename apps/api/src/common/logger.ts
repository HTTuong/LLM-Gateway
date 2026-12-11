import { pino, type Logger } from 'pino';

export const LOGGER = Symbol('LOGGER');

/**
 * Structured JSON logs. Ticket text is never logged; callers log the input hash instead.
 */
export function createLogger(level: string): Logger {
  return pino({
    level,
    base: { service: 'llm-gateway' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: ['req.headers["x-api-key"]', 'ticket', 'inputText'], remove: true },
  });
}
