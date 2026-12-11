import { type FormEvent, useState } from 'react';

interface Props {
  onSubmit: (key: string) => void;
  error: string | null;
}

/** The dashboard shows one key's data. The key stays in this browser tab only. */
export function KeyForm({ onSubmit, error }: Props) {
  const [value, setValue] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const key = value.trim();
    if (key) onSubmit(key);
  };

  return (
    <form className="card key-form" onSubmit={submit}>
      <h1>LLM Gateway</h1>
      <p className="muted">Usage, latency and reference cost for one API key.</p>
      <label htmlFor="api-key">API key</label>
      <input
        id="api-key"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="gw_..."
        aria-describedby="api-key-help"
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <p className="small" role="alert" style={{ color: 'var(--critical-text)', marginTop: 0 }}>
          {error}
        </p>
      )}
      <button type="submit">Show dashboard</button>
      <p id="api-key-help" className="small muted">
        Kept in session storage for this tab and sent only to this gateway. With Docker Compose the
        local key is SEED_API_KEY from .env.
      </p>
    </form>
  );
}
