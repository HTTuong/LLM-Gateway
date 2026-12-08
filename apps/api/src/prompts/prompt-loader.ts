import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PromptTemplate {
  /** For example "triage.v1"; read from the front matter, must match the file name. */
  version: string;
  /** "text": JSON requested in the prompt only. "json_schema": output constrained by the provider. */
  output: 'text' | 'json_schema';
  system: string;
  user: string;
}

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n/;

/**
 * Parses a prompt file: YAML-like front matter with `version`, then optional
 * "# System" and required "# User" sections.
 */
export function parsePrompt(source: string): PromptTemplate {
  const text = source.replace(/\r\n?/g, '\n');
  const fm = FRONT_MATTER.exec(text);
  const version = fm?.[1]?.match(/^version:\s*(\S+)\s*$/m)?.[1];
  if (!fm || !version) throw new Error('Prompt file is missing front matter with a version');

  const body = text.slice(fm[0].length);
  const systemMatch = /^# System\n([\s\S]*?)(?=^# User\n)/m.exec(body);
  const userMatch = /^# User\n([\s\S]*)$/m.exec(body);
  if (!userMatch?.[1]) throw new Error(`Prompt ${version} has no "# User" section`);

  const output = fm[1]?.match(/^output:\s*(\S+)\s*$/m)?.[1] ?? 'text';
  if (output !== 'text' && output !== 'json_schema') {
    throw new Error(`Prompt ${version} has invalid output mode "${output}"`);
  }
  return { version, output, system: systemMatch?.[1]?.trim() ?? '', user: userMatch[1].trim() };
}

/** Replaces {{name}} placeholders. Unknown placeholders are an error, not silently left in. */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = vars[name];
    if (value === undefined) throw new Error(`Missing template variable: ${name}`);
    return value;
  });
}

export class PromptStore {
  private readonly cache = new Map<string, PromptTemplate>();

  constructor(private readonly dir: string) {}

  get(version: string): PromptTemplate {
    const cached = this.cache.get(version);
    if (cached) return cached;
    if (!/^[a-z0-9_-]+\.v\d+$/i.test(version))
      throw new Error(`Invalid prompt version: ${version}`);
    const prompt = parsePrompt(readFileSync(join(this.dir, `${version}.md`), 'utf8'));
    if (prompt.version !== version) {
      throw new Error(`Prompt file ${version}.md declares version ${prompt.version}`);
    }
    this.cache.set(version, prompt);
    return prompt;
  }
}
