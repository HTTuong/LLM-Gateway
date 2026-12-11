import { type DailyMetric } from '@llm-gateway/shared';
import { useEffect, useMemo, useState } from 'react';
import { ApiError, fetchDailyMetrics } from './api.js';
import { Charts } from './components/Charts.js';
import { DailyTable } from './components/DailyTable.js';
import { Filters } from './components/Filters.js';
import { KeyForm } from './components/KeyForm.js';
import { RecentRequests } from './components/RecentRequests.js';
import { StatTiles } from './components/StatTiles.js';
import { ALL_MODELS, dayRange, filterByModel, modelsOf, totals } from './data.js';

const KEY_STORAGE = 'llm-gateway.api-key';

interface Loaded {
  /** Which request produced this data: "<days>|<refresh count>" for the current key. */
  query: string;
  days: number;
  rows: DailyMetric[];
}

interface LoadError {
  query: string;
  message: string;
}

export function App() {
  const [apiKey, setApiKey] = useState<string | null>(() => sessionStorage.getItem(KEY_STORAGE));
  const [keyError, setKeyError] = useState<string | null>(null);
  const [days, setDays] = useState(14);
  const [model, setModel] = useState(ALL_MODELS);
  const [data, setData] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<LoadError | null>(null);
  const [refresh, setRefresh] = useState(0);
  const query = `${days}|${refresh}`;

  const signIn = (key: string) => {
    sessionStorage.setItem(KEY_STORAGE, key);
    setKeyError(null);
    setApiKey(key);
  };

  const signOut = (reason: string | null = null) => {
    sessionStorage.removeItem(KEY_STORAGE);
    setApiKey(null);
    setData(null);
    setKeyError(reason);
  };

  useEffect(() => {
    if (!apiKey) return;
    const abort = new AbortController();
    fetchDailyMetrics(apiKey, days, abort.signal)
      .then((res) => {
        setData({ query: `${days}|${refresh}`, days: res.days, rows: res.rows });
        setFailure(null);
      })
      .catch((e: unknown) => {
        if (abort.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) {
          sessionStorage.removeItem(KEY_STORAGE);
          setApiKey(null);
          setData(null);
          setKeyError('The gateway did not accept this key.');
          return;
        }
        setFailure({
          query: `${days}|${refresh}`,
          message: e instanceof Error ? e.message : 'Loading failed.',
        });
      });
    return () => abort.abort();
  }, [apiKey, days, refresh]);

  // While a new range loads, the previous render stays on screen, dimmed.
  const error = failure?.query === query ? failure.message : null;
  const loading = !!data && data.query !== query && !error;
  const models = useMemo(() => modelsOf(data?.rows ?? []), [data]);
  const selected = models.includes(model) ? model : ALL_MODELS;
  const rows = useMemo(() => filterByModel(data?.rows ?? [], selected), [data, selected]);

  if (!apiKey) return <KeyForm onSubmit={signIn} error={keyError} />;

  return (
    <main>
      <header className="top">
        <div>
          <h1>LLM Gateway</h1>
          <span className="muted small">
            Times are UTC days. Costs are reference costs from config/models.json, not invoices.
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => setRefresh((n) => n + 1)}>
            Refresh
          </button>
          <button type="button" onClick={() => signOut()}>
            Change key
          </button>
        </div>
      </header>

      <Filters days={days} onDays={setDays} model={selected} models={models} onModel={setModel} />

      {error && (
        <div className="banner error" role="alert">
          <strong>Could not load metrics.</strong> {error}
        </div>
      )}

      {data && (
        <div className={loading ? 'loading' : undefined} aria-busy={loading}>
          {rows.length === 0 ? (
            <div className="card empty">
              No requests in the last {data.days} days. Send one to POST /v1/triage.
            </div>
          ) : (
            <>
              <StatTiles totals={totals(rows)} days={data.days} />
              <Charts
                rows={rows}
                days={dayRange(data.days)}
                allModels={models}
                models={modelsOf(rows)}
              />
              <DailyTable rows={rows} />
            </>
          )}
        </div>
      )}
      {!data && !error && <p className="muted">Loading...</p>}
      <RecentRequests
        apiKey={apiKey}
        refresh={refresh}
        model={selected === ALL_MODELS ? null : selected}
      />
    </main>
  );
}
