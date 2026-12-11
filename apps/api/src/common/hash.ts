import { createHash } from 'node:crypto';

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Normalizes ticket text before hashing and sending: Unicode NFKC, unified line
 * endings, trimmed lines and collapsed runs of spaces and blank lines.
 * Case is kept because it can carry meaning (for example shouting).
 */
export function normalizeInput(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
