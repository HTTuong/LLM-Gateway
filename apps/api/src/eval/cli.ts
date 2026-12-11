import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadEnv } from '../config/env.js';
import { PriceBook } from '../pricing/pricing.js';
import { PromptStore } from '../prompts/prompt-loader.js';
import { loadDataset } from './dataset.js';
import { renderRun, renderSummary, type RunFile } from './report.js';
import { runEval } from './run.js';
import { score } from './score.js';

const ROOT = resolve(process.cwd(), '../..');
/** npm runs this in apps/api; paths given on the command line are relative to where npm was started. */
const fromUser = (path: string) => resolve(process.env['INIT_CWD'] ?? process.cwd(), path);
const USAGE = `Usage:
  npm run eval -- run [--provider mock|ollama] [--model NAME] [--prompt VERSION]
                      [--dataset FILE] [--limit N] [--label TEXT] [--out DIR]
                      [--no-save] [--min-category-accuracy 0.8]
  npm run eval -- summary [--out DIR]`;

const print = (text: string) => process.stdout.write(`${text}\n`);

function gitCommit(): string | null {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

async function run(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      provider: { type: 'string' },
      model: { type: 'string' },
      prompt: { type: 'string' },
      dataset: { type: 'string', default: join(ROOT, 'eval/dataset/tickets.v1.jsonl') },
      limit: { type: 'string' },
      label: { type: 'string' },
      out: { type: 'string', default: join(ROOT, 'eval/results') },
      'no-save': { type: 'boolean', default: false },
      'min-category-accuracy': { type: 'string' },
    },
  });

  const env = loadEnv({
    ...process.env,
    ...(values.provider ? { LLM_PROVIDER: values.provider } : {}),
    ...(values.model ? { LLM_MODEL: values.model } : {}),
    ...(values.prompt ? { TRIAGE_PROMPT_VERSION: values.prompt } : {}),
    CACHE_TTL_SECONDS: '0',
    LOG_LEVEL: 'silent',
  });
  const datasetPath = fromUser(values.dataset);
  const outDir = fromUser(values.out);
  const all = loadDataset(datasetPath);
  const items = values.limit ? all.slice(0, Number(values.limit)) : all;
  const prompt = new PromptStore(env.PROMPTS_DIR).get(env.TRIAGE_PROMPT_VERSION);
  const label = values.label ?? `${env.LLM_MODEL} ${env.TRIAGE_PROMPT_VERSION}`;

  print(
    `Eval "${label}": ${items.length} items, ${env.LLM_PROVIDER} ${env.LLM_MODEL}, ${prompt.version} (${prompt.output})`,
  );
  const startedAt = new Date().toISOString();
  const results = await runEval({
    env,
    items,
    onItem: (r, i) => {
      const verdict =
        r.got === null
          ? `error ${r.errorCode}`
          : r.got.category === r.expected.category
            ? 'ok'
            : `got ${r.got.category}`;
      print(
        `  ${String(i + 1).padStart(3)}/${items.length} ${r.id} ${verdict} (${r.latencyMs} ms)`,
      );
    },
  });

  const file: RunFile = {
    run: {
      label,
      startedAt,
      finishedAt: new Date().toISOString(),
      provider: env.LLM_PROVIDER,
      model: env.LLM_MODEL,
      promptVersion: prompt.version,
      promptOutput: prompt.output,
      dataset: relative(ROOT, datasetPath),
      gitCommit: gitCommit(),
      costBasis: PriceBook.fromFile(env.PRICE_CONFIG_PATH).priceFor(env.LLM_MODEL).basis,
    },
    scores: score(results),
    items: results,
  };
  const s = file.scores;
  print(
    `Category ${(s.categoryAccuracy * 100).toFixed(1)}%, priority ${(s.priorityAccuracy * 100).toFixed(1)}%, ` +
      `both ${(s.exactAccuracy * 100).toFixed(1)}%, failed ${s.failed}, p50 ${Math.round(s.latencyP50Ms ?? 0)} ms`,
  );

  if (!values['no-save']) {
    mkdirSync(outDir, { recursive: true });
    const stamp = startedAt.slice(0, 16).replace(/[-:T]/g, '');
    const base = join(
      outDir,
      `${stamp}-${env.LLM_MODEL}-${prompt.version}-${basename(datasetPath, '.jsonl')}`.replace(
        /[^\w.-]+/g,
        '_',
      ),
    );
    writeFileSync(`${base}.json`, `${JSON.stringify(file, null, 2)}\n`);
    writeFileSync(`${base}.md`, renderRun(file, all));
    print(`Saved ${relative(ROOT, base)}.json and .md`);
  }

  const min = values['min-category-accuracy'];
  if (min !== undefined && s.categoryAccuracy < Number(min)) {
    print(`FAIL: category accuracy is below ${min}`);
    return 1;
  }
  return 0;
}

function summary(args: string[]): number {
  const { values } = parseArgs({
    args,
    options: { out: { type: 'string', default: join(ROOT, 'eval/results') } },
  });
  const outDir = fromUser(values.out);
  const runs = readdirSync(outDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(outDir, f), 'utf8')) as RunFile);
  writeFileSync(join(outDir, 'README.md'), renderSummary(runs));
  print(`Wrote ${relative(ROOT, join(outDir, 'README.md'))} from ${runs.length} runs`);
  return 0;
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'run') return run(rest);
  if (command === 'summary') return summary(rest);
  print(USAGE);
  return command ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  },
);
