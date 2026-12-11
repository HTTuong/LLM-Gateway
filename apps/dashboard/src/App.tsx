import { TRIAGE_CATEGORIES } from '@llm-gateway/shared';

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>LLM Gateway</h1>
      <p>Dashboard placeholder. Metrics arrive in milestone M5.</p>
      <p>Known categories: {TRIAGE_CATEGORIES.join(', ')}</p>
    </main>
  );
}
