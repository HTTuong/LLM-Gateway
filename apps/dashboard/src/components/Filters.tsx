import { ALL_MODELS } from '../data.js';

export const RANGES = [7, 14, 30, 90] as const;

interface Props {
  days: number;
  onDays: (days: number) => void;
  model: string;
  models: string[];
  onModel: (model: string) => void;
}

/** One row above everything it scopes: date range first, then model. */
export function Filters({ days, onDays, model, models, onModel }: Props) {
  return (
    <div className="filters" role="group" aria-label="Filters">
      <div className="segmented" role="group" aria-label="Date range">
        {RANGES.map((n) => (
          <button key={n} type="button" aria-pressed={days === n} onClick={() => onDays(n)}>
            Last {n} days
          </button>
        ))}
      </div>
      <label className="small muted" htmlFor="model-filter">
        Model
      </label>
      <select id="model-filter" value={model} onChange={(e) => onModel(e.target.value)}>
        <option value={ALL_MODELS}>All models</option>
        {models.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );
}
