import { type RecentRequest } from '@llm-gateway/shared';
import { useEffect, useState } from 'react';
import { fetchRecentRequests } from '../api.js';
import { formatMs, formatUsd } from '../data.js';

interface Props {
  apiKey: string;
  /** Changes when the user asks for fresh data. */
  refresh: number;
  /** Model filter from the filter row; ALL_MODELS shows every model. */
  model: string | null;
}

type StatusFilter = 'all' | 'error';

interface Loaded {
  query: string;
  rows: RecentRequest[];
}

const LIMIT = 50;

/** "2026-12-11 14:03:22" in UTC, matching the UTC days of the charts. */
function utcTime(iso: string): string {
  return iso.slice(0, 19).replace('T', ' ');
}

function flags(r: RecentRequest): string {
  const out: string[] = [];
  if (r.cache_hit) out.push('cache');
  if (r.retries > 0) out.push(`${r.retries} ${r.retries === 1 ? 'retry' : 'retries'}`);
  if (r.fallback_used) out.push('fallback');
  if (r.repaired) out.push('repaired');
  return out.join(', ');
}

export function RecentRequests({ apiKey, refresh, model }: Props) {
  const [status, setStatus] = useState<StatusFilter>('all');
  const [data, setData] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ query: string; message: string } | null>(null);
  const query = `${status}|${refresh}`;

  useEffect(() => {
    const abort = new AbortController();
    const q = `${status}|${refresh}`;
    fetchRecentRequests(
      apiKey,
      { limit: LIMIT, ...(status === 'error' ? { status: 'error' as const } : {}) },
      abort.signal,
    )
      .then((res) => {
        setData({ query: q, rows: res.rows });
        setFailure(null);
      })
      .catch((e: unknown) => {
        if (abort.signal.aborted) return;
        setFailure({ query: q, message: e instanceof Error ? e.message : 'Loading failed.' });
      });
    return () => abort.abort();
  }, [apiKey, status, refresh]);

  const error = failure?.query === query ? failure.message : null;
  const loading = !!data && data.query !== query && !error;
  const rows = (data?.rows ?? []).filter((r) => model === null || r.model === model);

  return (
    <section className="card" aria-labelledby="recent-title" style={{ marginTop: 16 }}>
      <div className="chart-head">
        <div>
          <h2 id="recent-title">Recent requests</h2>
          <p className="small muted">
            The last {LIMIT} requests of this key, newest first. Ticket text is never shown.
          </p>
        </div>
        <div className="segmented" role="group" aria-label="Status">
          <button type="button" aria-pressed={status === 'all'} onClick={() => setStatus('all')}>
            All
          </button>
          <button
            type="button"
            aria-pressed={status === 'error'}
            onClick={() => setStatus('error')}
          >
            Errors only
          </button>
        </div>
      </div>

      {error && (
        <p className="small" role="alert" style={{ color: 'var(--critical-text)' }}>
          {error}
        </p>
      )}
      {data && rows.length === 0 && !error && (
        <p className="empty">No {status === 'error' ? 'failed ' : ''}requests to show.</p>
      )}
      {rows.length > 0 && (
        <div className={`table-wrap${loading ? ' loading' : ''}`} aria-busy={loading}>
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Time (UTC)</th>
                <th scope="col" className="text">
                  Status
                </th>
                <th scope="col" className="text">
                  Model
                </th>
                <th scope="col" className="text">
                  Endpoint
                </th>
                <th scope="col">Latency</th>
                <th scope="col">TTFT</th>
                <th scope="col">Tokens</th>
                <th scope="col">Ref. cost</th>
                <th scope="col" className="text">
                  Notes
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td title={r.id}>{utcTime(r.created_at)}</td>
                  <td className="text">
                    {r.status === 'ok' ? (
                      <span className="status ok">
                        <span aria-hidden="true">✓</span> OK
                      </span>
                    ) : (
                      <span className="status error">
                        <span aria-hidden="true">!</span> {r.error_code ?? 'Error'}
                      </span>
                    )}
                  </td>
                  <td className="text">{r.model}</td>
                  <td className="text">{r.endpoint}</td>
                  <td>{formatMs(r.latency_ms)}</td>
                  <td>{formatMs(r.ttft_ms)}</td>
                  <td>{(r.input_tokens + r.output_tokens).toLocaleString('en-US')}</td>
                  <td>{formatUsd(r.cost_usd)}</td>
                  <td className="text muted">{flags(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
