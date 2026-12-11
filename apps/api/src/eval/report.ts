import { basename } from 'node:path';
import { TRIAGE_CATEGORIES } from '@llm-gateway/shared';
import { type EvalItem } from './dataset.js';
import { type EvalScores, type ItemResult } from './score.js';

export interface RunInfo {
  label: string;
  startedAt: string;
  finishedAt: string;
  provider: string;
  model: string;
  promptVersion: string;
  promptOutput: string;
  dataset: string;
  gitCommit: string | null;
  costBasis: string;
}

export interface RunFile {
  run: RunInfo;
  scores: EvalScores;
  items: ItemResult[];
}

const pct = (x: number | null) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const ms = (x: number | null) => (x === null ? 'n/a' : `${Math.round(x)} ms`);
const usd = (x: number | null) => (x === null ? 'n/a' : `$${x.toPrecision(3)}`);
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function table(head: string[], rows: string[][], align?: string[]): string {
  const sep = align ?? head.map((_, i) => (i === 0 ? '---' : '---:'));
  return [head, sep, ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
}

/** A Markdown report for one run, written next to its JSON file. */
export function renderRun({ run, scores: s, items }: RunFile, dataset: EvalItem[]): string {
  const byId = new Map(dataset.map((d) => [d.id, d]));
  const wrong = items.filter(
    (r) =>
      r.got === null ||
      r.got.category !== r.expected.category ||
      r.got.priority !== r.expected.priority,
  );

  return [
    `# Eval: ${run.label}`,
    '',
    `${run.provider} \`${run.model}\`, prompt \`${run.promptVersion}\` (${run.promptOutput} output), ` +
      `${s.items} items from \`${run.dataset}\`, commit ${run.gitCommit ?? 'unknown'}, ${run.startedAt}.`,
    `Costs are reference costs (${run.costBasis}), not spend.`,
    '',
    '## Headline',
    '',
    table(
      ['Measure', 'Value'],
      [
        ['Category accuracy', pct(s.categoryAccuracy)],
        ['Priority accuracy', pct(s.priorityAccuracy)],
        ['Category and priority both right', pct(s.exactAccuracy)],
        ['High-priority recall', pct(s.highPriorityRecall)],
        ['Priority two steps off (low vs high)', pct(s.priorityOffByTwo)],
        ['Valid JSON on the first call', pct(s.validFirstTry)],
        ['Needed a repair call', pct(s.repairRate)],
        ['Failed (no valid result)', `${s.failed} of ${s.items}`],
        ['Latency p50 / p95', `${ms(s.latencyP50Ms)} / ${ms(s.latencyP95Ms)}`],
        ['TTFT p50 / p95', `${ms(s.ttftP50Ms)} / ${ms(s.ttftP95Ms)}`],
        [
          'Mean tokens in / out',
          `${Math.round(s.meanInputTokens)} / ${Math.round(s.meanOutputTokens)}`,
        ],
        ['Reference cost, whole run', usd(s.totalCostUsd)],
        ['Reference cost per correct category', usd(s.costPerCorrectUsd)],
      ],
      ['---', '---:'],
    ),
    '',
    '## Per category',
    '',
    table(
      ['Category', 'Items', 'Predicted', 'Correct', 'Precision', 'Recall'],
      TRIAGE_CATEGORIES.map((c) => {
        const x = s.perCategory[c];
        return [
          c,
          `${x.support}`,
          `${x.predicted}`,
          `${x.correct}`,
          pct(x.precision),
          pct(x.recall),
        ];
      }),
    ),
    '',
    '## Confusion matrix',
    '',
    'Rows are the labels, columns the model answers.',
    '',
    table(
      ['Label', ...TRIAGE_CATEGORIES, 'failed'],
      TRIAGE_CATEGORIES.map((c) => [
        c,
        ...[...TRIAGE_CATEGORIES, 'failed' as const].map((k) => `${s.confusion[c][k]}`),
      ]),
    ),
    '',
    '## By language and tag',
    '',
    table(
      ['Group', 'Items', 'Category accuracy'],
      [
        ...Object.entries(s.byLang).map(([k, v]) => [
          `lang: ${k}`,
          `${v.items}`,
          pct(v.categoryAccuracy),
        ]),
        ...Object.entries(s.byTag).map(([k, v]) => [
          `tag: ${k}`,
          `${v.items}`,
          pct(v.categoryAccuracy),
        ]),
      ],
    ),
    '',
    `## Items with a wrong or missing answer (${wrong.length})`,
    '',
    wrong.length === 0
      ? 'None.'
      : table(
          ['Id', 'Expected', 'Got', 'Ticket'],
          wrong.map((r) => {
            const ticket = byId.get(r.id)?.ticket ?? '';
            return [
              r.id,
              `${r.expected.category}, ${r.expected.priority}`,
              r.got ? `${r.got.category}, ${r.got.priority}` : `error ${r.errorCode ?? ''}`,
              cell(ticket.length > 90 ? `${ticket.slice(0, 87)}...` : ticket),
            ];
          }),
          ['---', '---', '---', '---'],
        ),
    '',
  ].join('\n');
}

/** One comparison table over every saved run, newest last. */
export function renderSummary(runs: RunFile[]): string {
  // Grouped by dataset, then model, then prompt, so comparable runs sit together.
  const sorted = [...runs].sort(
    (a, b) =>
      b.run.dataset.localeCompare(a.run.dataset) ||
      a.run.model.localeCompare(b.run.model) ||
      a.run.promptVersion.localeCompare(b.run.promptVersion) ||
      a.run.startedAt.localeCompare(b.run.startedAt),
  );
  return [
    '# Eval results',
    '',
    'Generated by `npm run eval -- summary` from the JSON files in this folder; see ../README.md for the dataset and the findings. Each run sends the whole dataset through the gateway pipeline (prompt, model call, validation, one repair, retries) with the cache off. Costs are reference costs, not spend.',
    '',
    table(
      [
        'Run',
        'Dataset',
        'Model',
        'Prompt',
        'Items',
        'Category',
        'Priority',
        'Both',
        'High recall',
        'Valid 1st call',
        'Failed',
        'p50',
        'p95',
        'Tokens in/out',
        'Cost per correct',
      ],
      sorted.map(({ run, scores: s }) => [
        run.label,
        basename(run.dataset, '.jsonl'),
        `\`${run.model}\``,
        `${run.promptVersion} (${run.promptOutput})`,
        `${s.items}`,
        pct(s.categoryAccuracy),
        pct(s.priorityAccuracy),
        pct(s.exactAccuracy),
        pct(s.highPriorityRecall),
        pct(s.validFirstTry),
        `${s.failed}`,
        ms(s.latencyP50Ms),
        ms(s.latencyP95Ms),
        `${Math.round(s.meanInputTokens)}/${Math.round(s.meanOutputTokens)}`,
        usd(s.costPerCorrectUsd),
      ]),
    ),
    '',
  ].join('\n');
}
