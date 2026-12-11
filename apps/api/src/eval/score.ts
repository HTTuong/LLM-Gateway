import { TRIAGE_CATEGORIES, type TriageCategory, type TriagePriority } from '@llm-gateway/shared';
import { type EvalItem } from './dataset.js';

/** What happened to one dataset item. Usage comes from the request log entry. */
export interface ItemResult {
  id: string;
  lang: EvalItem['lang'];
  tags: string[];
  expected: { category: TriageCategory; priority: TriagePriority };
  /** Null when the gateway returned an error. */
  got: { category: TriageCategory; priority: TriagePriority } | null;
  errorCode: string | null;
  latencyMs: number;
  ttftMs: number | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  llmCalls: number;
  retries: number;
  schemaFailed: boolean;
  repaired: boolean;
}

export interface ClassStats {
  support: number;
  predicted: number;
  correct: number;
  precision: number | null;
  recall: number | null;
}

export interface EvalScores {
  items: number;
  answered: number;
  failed: number;
  categoryAccuracy: number;
  priorityAccuracy: number;
  /** Category and priority both right. */
  exactAccuracy: number;
  /** Share answered on the first call, without a repair. */
  validFirstTry: number;
  repairRate: number;
  /** Of the tickets labeled high, the share the model also marked high. */
  highPriorityRecall: number | null;
  /** Priority two steps off: low for high or high for low. */
  priorityOffByTwo: number;
  perCategory: Record<TriageCategory, ClassStats>;
  /** confusion[expected][predicted]; failed items count under "failed". */
  confusion: Record<TriageCategory, Record<TriageCategory | 'failed', number>>;
  byLang: Record<string, { items: number; categoryAccuracy: number }>;
  byTag: Record<string, { items: number; categoryAccuracy: number; exactAccuracy: number }>;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
  ttftP50Ms: number | null;
  ttftP95Ms: number | null;
  meanInputTokens: number;
  meanOutputTokens: number;
  totalCostUsd: number;
  /** Reference cost divided by items with the right category; null if none were right. */
  costPerCorrectUsd: number | null;
  retries: number;
}

const share = (n: number, d: number) => (d > 0 ? n / d : 0);

/** Linear interpolation between closest ranks, the same rule as Postgres percentile_cont. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = p * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? 0;
  return a + (b - a) * (rank - lo);
}

const PRIORITY_RANK: Record<TriagePriority, number> = { low: 0, medium: 1, high: 2 };

export function score(results: ItemResult[]): EvalScores {
  const n = results.length;
  const answered = results.filter((r) => r.got !== null);
  const catOk = (r: ItemResult) => r.got?.category === r.expected.category;
  const priOk = (r: ItemResult) => r.got?.priority === r.expected.priority;
  const categoryCorrect = results.filter(catOk).length;

  const perCategory = {} as Record<TriageCategory, ClassStats>;
  const confusion = {} as EvalScores['confusion'];
  for (const c of TRIAGE_CATEGORIES) {
    const support = results.filter((r) => r.expected.category === c).length;
    const predicted = results.filter((r) => r.got?.category === c).length;
    const correct = results.filter((r) => r.expected.category === c && catOk(r)).length;
    perCategory[c] = {
      support,
      predicted,
      correct,
      precision: predicted > 0 ? correct / predicted : null,
      recall: support > 0 ? correct / support : null,
    };
    const row = Object.fromEntries([...TRIAGE_CATEGORIES, 'failed'].map((k) => [k, 0])) as Record<
      TriageCategory | 'failed',
      number
    >;
    for (const r of results.filter((x) => x.expected.category === c)) {
      row[r.got?.category ?? 'failed'] += 1;
    }
    confusion[c] = row;
  }

  const group = (key: (r: ItemResult) => string[]) => {
    const out = new Map<string, ItemResult[]>();
    for (const r of results) for (const k of key(r)) out.set(k, [...(out.get(k) ?? []), r]);
    return out;
  };
  const byLang = Object.fromEntries(
    [...group((r) => [r.lang])].map(([k, rs]) => [
      k,
      { items: rs.length, categoryAccuracy: share(rs.filter(catOk).length, rs.length) },
    ]),
  );
  const byTag = Object.fromEntries(
    [...group((r) => r.tags)].map(([k, rs]) => [
      k,
      {
        items: rs.length,
        categoryAccuracy: share(rs.filter(catOk).length, rs.length),
        exactAccuracy: share(rs.filter((r) => catOk(r) && priOk(r)).length, rs.length),
      },
    ]),
  );

  const high = results.filter((r) => r.expected.priority === 'high');
  // Latency describes answered requests only, like the gateway's daily metrics.
  const latencies = answered.map((r) => r.latencyMs);
  const ttfts = answered.flatMap((r) => (r.ttftMs === null ? [] : [r.ttftMs]));
  const totalCostUsd = results.reduce((s, r) => s + r.costUsd, 0);

  return {
    items: n,
    answered: answered.length,
    failed: n - answered.length,
    categoryAccuracy: share(categoryCorrect, n),
    priorityAccuracy: share(results.filter(priOk).length, n),
    exactAccuracy: share(results.filter((r) => catOk(r) && priOk(r)).length, n),
    validFirstTry: share(answered.filter((r) => !r.schemaFailed).length, n),
    repairRate: share(results.filter((r) => r.repaired).length, n),
    highPriorityRecall: high.length > 0 ? share(high.filter(priOk).length, high.length) : null,
    priorityOffByTwo: share(
      answered.filter(
        (r) =>
          r.got !== null &&
          Math.abs(PRIORITY_RANK[r.got.priority] - PRIORITY_RANK[r.expected.priority]) === 2,
      ).length,
      n,
    ),
    perCategory,
    confusion,
    byLang,
    byTag,
    latencyP50Ms: percentile(latencies, 0.5),
    latencyP95Ms: percentile(latencies, 0.95),
    ttftP50Ms: percentile(ttfts, 0.5),
    ttftP95Ms: percentile(ttfts, 0.95),
    meanInputTokens: share(
      results.reduce((s, r) => s + r.inputTokens, 0),
      n,
    ),
    meanOutputTokens: share(
      results.reduce((s, r) => s + r.outputTokens, 0),
      n,
    ),
    totalCostUsd,
    costPerCorrectUsd: categoryCorrect > 0 ? totalCostUsd / categoryCorrect : null,
    retries: results.reduce((s, r) => s + r.retries, 0),
  };
}
