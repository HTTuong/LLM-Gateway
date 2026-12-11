import { type DailyMetric } from '@llm-gateway/shared';
import { formatMs, formatUsd } from '../data.js';

/** Columns align, so every count is printed in full. */
const n = (v: number) => v.toLocaleString('en-US');

/** The table view: every number the charts show, readable without hovering. */
export function DailyTable({ rows }: { rows: DailyMetric[] }) {
  const sorted = [...rows].sort(
    (a, b) => b.day.localeCompare(a.day) || a.model.localeCompare(b.model),
  );
  return (
    <details className="card">
      <summary>Daily table ({sorted.length} rows)</summary>
      <div className="table-wrap">
        <table className="data">
          <caption className="small muted" style={{ textAlign: 'left', padding: '8px 0' }}>
            Per UTC day and model. Latency and TTFT percentiles cover successful, non-cached
            requests.
          </caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className="text">
                Model
              </th>
              <th scope="col">Requests</th>
              <th scope="col">Errors</th>
              <th scope="col">Cache hits</th>
              <th scope="col">Tokens in</th>
              <th scope="col">Tokens out</th>
              <th scope="col">Ref. cost</th>
              <th scope="col">p50</th>
              <th scope="col">p95</th>
              <th scope="col">TTFT p50</th>
              <th scope="col">TTFT p95</th>
              <th scope="col">Repairs</th>
              <th scope="col">Retries</th>
              <th scope="col">Fallbacks</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={`${r.day}|${r.model}`}>
                <td>{r.day}</td>
                <td className="text">{r.model}</td>
                <td>{n(r.requests)}</td>
                <td>{n(r.errors)}</td>
                <td>{n(r.cache_hits)}</td>
                <td>{n(r.input_tokens)}</td>
                <td>{n(r.output_tokens)}</td>
                <td>{formatUsd(r.cost_usd)}</td>
                <td>{formatMs(r.latency_p50_ms)}</td>
                <td>{formatMs(r.latency_p95_ms)}</td>
                <td>{formatMs(r.ttft_p50_ms)}</td>
                <td>{formatMs(r.ttft_p95_ms)}</td>
                <td>{n(r.repairs)}</td>
                <td>{n(r.retries)}</td>
                <td>{n(r.fallbacks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
