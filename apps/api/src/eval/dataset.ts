import { readFileSync } from 'node:fs';
import { TriageCategorySchema, TriagePrioritySchema } from '@llm-gateway/shared';
import { z } from 'zod';

export const EvalItemSchema = z
  .object({
    id: z.string().min(1),
    lang: z.enum(['en', 'fi', 'mixed']),
    category: TriageCategorySchema,
    priority: TriagePrioritySchema,
    tags: z.array(z.string()),
    ticket: z.string().min(1),
  })
  .strict();

export type EvalItem = z.infer<typeof EvalItemSchema>;

/** Reads a JSONL dataset; any invalid line or duplicate id stops the run with its line number. */
export function loadDataset(path: string): EvalItem[] {
  const items: EvalItem[] = [];
  const ids = new Set<string>();
  readFileSync(path, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (!line.trim()) return;
      const parsed = EvalItemSchema.safeParse(JSON.parse(line));
      if (!parsed.success) {
        throw new Error(`${path}:${i + 1}: ${parsed.error.issues[0]?.message ?? 'invalid item'}`);
      }
      if (ids.has(parsed.data.id))
        throw new Error(`${path}:${i + 1}: duplicate id ${parsed.data.id}`);
      ids.add(parsed.data.id);
      items.push(parsed.data);
    });
  return items;
}
