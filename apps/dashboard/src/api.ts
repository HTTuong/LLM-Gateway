import {
  type DailyMetricsResponse,
  type ErrorResponse,
  type RecentRequestsResponse,
} from '@llm-gateway/shared';

/** The dashboard calls the gateway through the /api proxy (Vite in dev, nginx in Docker). */
const BASE = '/api';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function get<T>(path: string, apiKey: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: { 'x-api-key': apiKey },
      ...(signal ? { signal } : {}),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK', 'The gateway is not reachable.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ErrorResponse | null;
    throw new ApiError(
      res.status,
      body?.error.code ?? 'HTTP_ERROR',
      body?.error.message ?? `The gateway answered ${res.status}.`,
    );
  }
  return (await res.json()) as T;
}

export function fetchDailyMetrics(apiKey: string, days: number, signal?: AbortSignal) {
  return get<DailyMetricsResponse>(`/v1/metrics/daily?days=${days}`, apiKey, signal);
}

export function fetchRecentRequests(
  apiKey: string,
  options: { limit: number; status?: 'ok' | 'error' },
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ limit: String(options.limit) });
  if (options.status) query.set('status', options.status);
  return get<RecentRequestsResponse>(`/v1/requests?${query.toString()}`, apiKey, signal);
}
