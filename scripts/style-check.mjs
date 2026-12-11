// Enforces the project writing rule: no en dash, em dash or arrow characters
// in tracked text files. Mermaid and code syntax use plain ASCII and are not affected.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const BANNED = new RegExp('[\\u2013\\u2014\\u2190-\\u21FF\\u27F5-\\u27FF]');
const TEXT = /\.(md|ts|tsx|js|mjs|cjs|json|jsonl|yml|yaml|prisma|css|html|sql)$/;

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter((f) => TEXT.test(f) && f !== 'package-lock.json' && existsSync(f));

const findings = [];
for (const file of files) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (BANNED.test(line)) findings.push(`${file}:${i + 1}: long dash or arrow character`);
    });
}

if (findings.length > 0) {
  console.error('Style check failed:\n' + findings.join('\n'));
  process.exit(1);
}
console.log(`Style check passed (${files.length} files).`);
