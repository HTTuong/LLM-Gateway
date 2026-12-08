import { type TriageResult, TriageResultSchema } from '@llm-gateway/shared';

export type ParseOutcome = { ok: true; value: TriageResult } | { ok: false; error: string };

/**
 * Extracts the JSON object from a model reply (tolerating code fences or stray text
 * around it) and validates it with Zod. The error string is fed to the repair prompt,
 * so it is short and specific.
 */
export function parseTriageOutput(text: string): ParseOutcome {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return { ok: false, error: 'Reply contains no JSON object.' };

  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch (e) {
    return { ok: false, error: `Reply is not valid JSON: ${(e as Error).message}` };
  }

  const parsed = TriageResultSchema.safeParse(data);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    return { ok: false, error: `Schema validation failed: ${issues}` };
  }
  return { ok: true, value: parsed.data };
}
