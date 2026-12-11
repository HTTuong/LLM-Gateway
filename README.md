# LLM Gateway

A small TypeScript service that sits between an application and an LLM, with token, latency and cost control. Work in progress.

## Reliability and cost controls

Every triage request goes through these steps, in order:

1. **API key** (`x-api-key`): unknown or inactive keys get `401`.
2. **Rate limit**: a token bucket per key, `RATE_LIMIT_PER_MINUTE` (default 60, `0` disables). Responses carry `x-ratelimit-limit` and `x-ratelimit-remaining`; a rejected request gets `429 RATE_LIMITED` with `Retry-After` and is not logged.
3. **Response cache**: an exact match on the normalized ticket, per key, model and prompt version, kept in process memory for `CACHE_TTL_SECONDS` (default 3600, `0` disables) with at most `CACHE_MAX_ENTRIES` entries. A hit costs no tokens and returns `meta.cache_hit: true`.
4. **Daily budget**: if the key has a limit and its tokens or reference cost since 00:00 UTC reached it, the gateway answers `429 BUDGET_EXCEEDED` with `Retry-After` set to the next UTC midnight. The check runs before the call, so the request that crosses the limit is still answered.
5. **Retries**: rate limits, 5xx and connection failures are retried up to `LLM_MAX_RETRIES` times (default 2) with full-jitter exponential backoff (`LLM_RETRY_BASE_MS`, `LLM_RETRY_MAX_MS`). Timeouts are not retried, and neither is a call that has already streamed tokens to the caller.
6. **Fallback model**: if `LLM_FALLBACK_MODEL` is set and the primary model still fails, the fallback answers. `meta.model` names the model that answered and `meta.fallback_used` is `true`. Fallback answers are not cached.

Limits are stored on the key. There is no admin API yet; set them in SQL:

```sql
UPDATE api_keys
SET daily_token_limit = 200000, daily_cost_limit_usd = 0.50
WHERE name = 'dev-seed';
```

The cache and the rate limiter live in process memory, which suits a single instance. Several instances would need a shared store such as Redis.

## Dashboard

A small React page over `GET /v1/metrics/daily` and `GET /v1/requests`, scoped to one API key:

- totals for the chosen range (requests, error rate, cache hit rate, reference cost, tokens, retries and fallbacks);
- requests per day by outcome, reference cost per day, and latency or TTFT p50/p95 per model;
- a daily table with every charted number, and the last 50 requests (ticket text is never shown).

Open it at http://localhost:8080 with Docker Compose, or run `npm run dev -w @llm-gateway/dashboard` (http://localhost:5173, proxied to the API on port 3000). Sign in with an API key, for example `SEED_API_KEY` from `.env`. The key stays in the tab's session storage.
