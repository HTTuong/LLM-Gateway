// Minimal secret scanner. Runs as a pre-commit hook (--staged) and in CI (--all).
// It is a safety net, not a replacement for a dedicated tool such as gitleaks.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const PATTERNS = [
  { name: 'Anthropic API key', re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'OpenAI-style API key', re: /\bsk-[A-Za-z0-9]{32,}\b/ },
  { name: 'AWS access key id', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: 'Private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

const SKIP = [
  /^package-lock\.json$/,
  /\.(png|jpg|jpeg|gif|ico|woff2?)$/,
  /^scripts\/secret-scan\.mjs$/,
];

const mode = process.argv[2] ?? '--staged';
const git = (args) => execFileSync('git', args, { encoding: 'utf8' });
const files = (
  mode === '--all'
    ? git(['ls-files'])
    : git(['diff', '--cached', '--name-only', '--diff-filter=ACM'])
)
  .split('\n')
  .filter((f) => f && !SKIP.some((s) => s.test(f)) && existsSync(f));

const findings = [];
for (const file of files) {
  const content = mode === '--all' ? readFileSync(file, 'utf8') : git(['show', `:${file}`]);
  content.split('\n').forEach((line, i) => {
    for (const p of PATTERNS) {
      if (p.re.test(line)) findings.push(`${file}:${i + 1}: possible ${p.name}`);
    }
  });
}

if (findings.length > 0) {
  console.error('Secret scan failed:\n' + findings.join('\n'));
  process.exit(1);
}
console.log(`Secret scan passed (${files.length} files).`);
