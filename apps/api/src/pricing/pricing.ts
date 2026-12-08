import { readFileSync } from 'node:fs';
import { z } from 'zod';

const PriceSchema = z.object({
  inputPerMTok: z.number().nonnegative(),
  outputPerMTok: z.number().nonnegative(),
  /** Higher prices for requests whose prompt exceeds a token threshold. */
  longContext: z
    .object({
      thresholdInputTokens: z.number().int().positive(),
      inputPerMTok: z.number().nonnegative(),
      outputPerMTok: z.number().nonnegative(),
    })
    .optional(),
});

export const PriceConfigSchema = z
  .object({
    currency: z.literal('USD'),
    lastChecked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    source: z.url(),
    note: z.string(),
    prices: z.record(z.string(), PriceSchema),
    models: z.record(z.string(), z.object({ provider: z.string(), referencePricing: z.string() })),
  })
  .superRefine((cfg, ctx) => {
    for (const [model, m] of Object.entries(cfg.models)) {
      if (!cfg.prices[m.referencePricing]) {
        ctx.addIssue({
          code: 'custom',
          path: ['models', model],
          message: `unknown referencePricing "${m.referencePricing}"`,
        });
      }
    }
  });

export type PriceConfig = z.infer<typeof PriceConfigSchema>;
export type Price = z.infer<typeof PriceSchema>;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

const PER_MILLION = 1_000_000;

/**
 * Cost of one model call in USD, rounded to 8 decimals (the column precision).
 * The long-context tier applies to the whole request when the prompt exceeds the threshold.
 */
export function computeCostUsd(price: Price, usage: Usage): number {
  if (!Number.isInteger(usage.inputTokens) || usage.inputTokens < 0) {
    throw new Error(`Invalid input token count: ${usage.inputTokens}`);
  }
  if (!Number.isInteger(usage.outputTokens) || usage.outputTokens < 0) {
    throw new Error(`Invalid output token count: ${usage.outputTokens}`);
  }
  const tier =
    price.longContext && usage.inputTokens > price.longContext.thresholdInputTokens
      ? price.longContext
      : price;
  const cost =
    (usage.inputTokens * tier.inputPerMTok + usage.outputTokens * tier.outputPerMTok) / PER_MILLION;
  return Math.round(cost * 1e8) / 1e8;
}

export class PriceBook {
  constructor(readonly config: PriceConfig) {}

  static fromFile(path: string): PriceBook {
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const parsed = PriceConfigSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`Invalid price config ${path}: ${parsed.error.issues[0]?.message ?? ''}`);
    }
    return new PriceBook(parsed.data);
  }

  /** Throws for an unconfigured model, so a typo in LLM_MODEL fails at startup, not silently at $0. */
  priceFor(model: string): { price: Price; basis: string } {
    const entry = this.config.models[model];
    if (!entry) throw new Error(`Model "${model}" has no entry in the price config`);
    const price = this.config.prices[entry.referencePricing];
    if (!price) throw new Error(`Missing price "${entry.referencePricing}"`);
    return { price, basis: `reference:${entry.referencePricing}@${this.config.lastChecked}` };
  }

  cost(model: string, usage: Usage): number {
    return computeCostUsd(this.priceFor(model).price, usage);
  }
}
