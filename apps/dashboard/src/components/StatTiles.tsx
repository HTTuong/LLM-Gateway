import { formatCount, formatPercent, formatUsd, type Totals } from '../data.js';

interface Props {
  totals: Totals;
  days: number;
}

export function StatTiles({ totals: t, days }: Props) {
  const tiles = [
    {
      label: 'Requests',
      value: formatCount(t.requests),
      note: `last ${days} days`,
    },
    {
      label: 'Error rate',
      value: formatPercent(t.errorRate),
      note: `${formatCount(t.errors)} failed`,
    },
    {
      label: 'Cache hit rate',
      value: formatPercent(t.cacheHitRate),
      note: `${formatCount(t.cacheHits)} served from cache`,
    },
    {
      label: 'Reference cost',
      value: formatUsd(t.costUsd),
      note: 'list-price estimate, not billed',
    },
    {
      label: 'Tokens',
      value: formatCount(t.inputTokens + t.outputTokens),
      note: `${formatCount(t.inputTokens)} in, ${formatCount(t.outputTokens)} out`,
    },
    {
      label: 'Retries',
      value: formatCount(t.retries),
      note: `${formatCount(t.fallbacks)} fallback answers`,
    },
  ];

  return (
    <section className="tiles" aria-label="Totals">
      {tiles.map((tile) => (
        <div key={tile.label} className="card tile">
          <div className="label">{tile.label}</div>
          <div className="value">{tile.value}</div>
          <div className="note">{tile.note}</div>
        </div>
      ))}
    </section>
  );
}
