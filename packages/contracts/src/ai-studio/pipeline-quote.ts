import { z } from 'zod';

/**
 * What a pipeline run will charge, priced before anything is spent (plan 073 step 2b).
 *
 * Amounts are minor units of `currency` as BILLED — 1 credit = USD $0.01, markup included —
 * because that is what the brand pays and what the run receipt later records as measured.
 * A node whose cost cannot be stated is listed in `unknown` with the reason, never priced at 0.
 */

/** A quote and the confirm token minted with it stay valid this long (FLORA's `quote:true`). */
export const PIPELINE_QUOTE_TTL_SECONDS = 300;

export const pipelineQuoteLineSchema = z
  .object({
    node_id: z.string().min(1),
    kind: z.enum(['image', 'video']),
    model: z.string().min(1),
    quantity: z.number().nonnegative(),
    unit: z.enum(['image', 'second']),
    /** Null when no price row exists for this model and tier: see `unknown`. */
    amount_minor: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type PipelineQuoteLine = z.infer<typeof pipelineQuoteLineSchema>;

export const pipelineQuoteUnknownSchema = z
  .object({ node_id: z.string().min(1), reason: z.string().min(1) })
  .strict();
export type PipelineQuoteUnknown = z.infer<typeof pipelineQuoteUnknownSchema>;

export const pipelineQuoteRunSchema = z
  .object({
    lines: z.array(pipelineQuoteLineSchema),
    /** One attempt of every priced line. */
    expected_minor: z.number().int().nonnegative(),
    /** Every attempt the quality judge may take, each charged again. */
    worst_case_minor: z.number().int().nonnegative(),
    attempts_max: z.number().int().positive(),
  })
  .strict();
export type PipelineQuoteRun = z.infer<typeof pipelineQuoteRunSchema>;

export const pipelineQuoteSchema = z
  .object({
    currency: z.literal('USD'),
    runs: z.array(pipelineQuoteRunSchema).min(1),
    expected_minor: z.number().int().nonnegative(),
    worst_case_minor: z.number().int().nonnegative(),
    /** Costs that cannot be stated up front. A cap cannot be proven while any remain. */
    unknown: z.array(pipelineQuoteUnknownSchema),
    /** What the numbers assume, in sentences a person can check. */
    assumptions: z.array(z.string().min(1)),
    quoted_at: z.string().datetime(),
    expires_at: z.string().datetime(),
  })
  .strict();
export type PipelineQuote = z.infer<typeof pipelineQuoteSchema>;
