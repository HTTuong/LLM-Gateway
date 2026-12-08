import { z } from 'zod';

/** The six ticket categories the triage model may return. */
export const TRIAGE_CATEGORIES = [
  'billing',
  'technical_issue',
  'account_access',
  'shipping_delivery',
  'refund_return',
  'general_inquiry',
] as const;

export const TRIAGE_PRIORITIES = ['low', 'medium', 'high'] as const;

export const TriageCategorySchema = z.enum(TRIAGE_CATEGORIES);
export const TriagePrioritySchema = z.enum(TRIAGE_PRIORITIES);

/** The structured output the model must produce for one ticket. */
export const TriageResultSchema = z
  .object({
    category: TriageCategorySchema,
    priority: TriagePrioritySchema,
    summary: z.string().min(1).max(300),
    next_action: z.string().min(1).max(300),
  })
  .strict();

export type TriageCategory = z.infer<typeof TriageCategorySchema>;
export type TriagePriority = z.infer<typeof TriagePrioritySchema>;
export type TriageResult = z.infer<typeof TriageResultSchema>;
