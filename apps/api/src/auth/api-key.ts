import { randomBytes } from 'node:crypto';
import { sha256 } from '../common/hash.js';

/** Gateway API keys look like gw_<32 url-safe chars>. Only the hash is stored. */
export function generateApiKey(): string {
  return `gw_${randomBytes(24).toString('base64url')}`;
}

export function hashApiKey(key: string): string {
  return sha256(key);
}

/** Short, non-secret prefix shown in logs and the dashboard to identify a key. */
export function apiKeyPrefix(key: string): string {
  return key.slice(0, 7);
}
