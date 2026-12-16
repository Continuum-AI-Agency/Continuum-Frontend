// Continuum Live — context: what Continuum has learned about the brand, and what it still needs.
//
// A LearnedFact is one sentence the brand's agents may rely on ("Leads only count when the form
// is submitted"). Facts come from answers to the context questionnaire, from agents, or from the
// user, and are stored in `public.live_facts`; answers are also written to brand knowledge.
// The ContextMeter scores how complete the brand's context is; each criterion says what raises it.

import { z } from 'zod';
import { liveLocalizedSchema } from './catalog';

export const learnedFactSourceSchema = z.enum([
  'answer',
  'jaina',
  'organic',
  'mcp',
  'onboarding',
  'user',
  'call',
]);
export type LearnedFactSource = z.infer<typeof learnedFactSourceSchema>;

export const learnedFactSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  text: z.string().min(1).max(2000),
  /** Free category key: `goal`, `audience`, `offer`, `measurement`, `voice`, `constraint`, … */
  category: z.string().min(1),
  source: learnedFactSourceSchema,
  /** The context question this fact answers, when it came from one. */
  questionKey: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archived: z.boolean(),
});
export type LearnedFact = z.infer<typeof learnedFactSchema>;

export const contextQuestionSchema = z.object({
  key: z.string().min(1),
  question: liveLocalizedSchema,
  options: z.array(liveLocalizedSchema),
  /** Why Continuum is asking (what it could not determine). */
  why: z.string().min(1),
  /** What it found (or did not) while reading the connected platforms. */
  foundWhileReading: z.string(),
  /** How an answer becomes a fact; `{answer}` is replaced by the chosen option or text. */
  factTemplate: z.string().min(1),
});
export type ContextQuestion = z.infer<typeof contextQuestionSchema>;

export const contextMeterCriterionSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  met: z.boolean(),
  /** What would meet it (a question key, a route, or a short instruction). */
  fix: z.string().optional(),
});
export type ContextMeterCriterion = z.infer<typeof contextMeterCriterionSchema>;

export const contextMeterSchema = z.object({
  score: z.number().min(0).max(100),
  criteria: z.array(contextMeterCriterionSchema),
});
export type ContextMeter = z.infer<typeof contextMeterSchema>;
