// The weekly experiment loop (plan 078, P3): a slate of single-variable hypotheses, one row per
// drafted slot in organic.creative_experiments, and the learner's verdict on each.
//
// A slot changes exactly ONE variable. Every other axis it names is held at the brand's champion
// value, so a verdict on the post is a verdict on that variable and nothing else.

import { z } from 'zod';

/** repeat = re-run a measured winner; adjacent = hold the champion, move the axis the trial engine
 *  picks next; wild = an untried value on another axis. The slate is 70/20/10. */
export const experimentArmSchema = z.enum(['repeat', 'adjacent', 'wild']);
export type ExperimentArm = z.infer<typeof experimentArmSchema>;

/** pending until measured: no post, too young, or under the reach floor is never a loss. */
export const experimentVerdictSchema = z.enum(['win', 'loss', 'noise', 'pending']);
export type ExperimentVerdict = z.infer<typeof experimentVerdictSchema>;

/** The brain's dimensions a slot can move (trial_hook is a verdict, not something to post). */
export const experimentDimensionSchema = z.enum([
  'hook',
  'cta',
  'content_format',
  'angle_id',
  'media_type',
  /** `hour:HH-HH`, a 3-hour block in the brand's timezone. */
  'post_time',
]);
export type ExperimentDimension = z.infer<typeof experimentDimensionSchema>;

export const experimentCoordinateSchema = z.object({
  dimension: experimentDimensionSchema,
  value: z.string().min(1),
});
export type ExperimentCoordinate = z.infer<typeof experimentCoordinateSchema>;

export const experimentSlotSchema = z.object({
  arm: experimentArmSchema,
  /** One sentence a person can check against the result. Never post text. */
  hypothesis: z.string().min(1),
  /** The one variable under test. */
  variable: experimentCoordinateSchema,
  /** Every other axis the slot pins, at the champion's value. Never the variable's dimension. */
  hold: z.array(experimentCoordinateSchema),
  /** The learning id this slot repeats or varies from; null for a wild slot with no champion. */
  variantOf: z.string().nullable(),
  /** Every learning id the slot stands on (the variable's own, if measured, and each hold's). */
  learningIds: z.array(z.string()),
});
export type ExperimentSlot = z.infer<typeof experimentSlotSchema>;

export const weeklySlateSchema = z.object({
  brandId: z.string(),
  slots: z.array(experimentSlotSchema),
  mix: z.object({
    repeat: z.number().int().nonnegative(),
    adjacent: z.number().int().nonnegative(),
    wild: z.number().int().nonnegative(),
  }),
  /** The avoid learning ids no slot may use, as variable or hold. */
  excluded: z.array(z.string()),
});
export type WeeklySlate = z.infer<typeof weeklySlateSchema>;

/** One organic.creative_experiments row, as the Backend reads it. */
export const creativeExperimentSchema = z.object({
  id: z.string(),
  draftId: z.string(),
  brandId: z.string(),
  hypothesis: z.string(),
  variable: experimentDimensionSchema,
  value: z.string(),
  arm: experimentArmSchema,
  variantOf: z.string().nullable(),
  learningIds: z.array(z.string()),
  verdict: experimentVerdictSchema,
  verdictAt: z.string().nullable(),
  /** The post's engagement rate over the account median at judging time; null while pending. */
  lift: z.number().nonnegative().nullable(),
  /** Why the verdict is what it is: the trial-engine citations, or why it is still pending. */
  verdictReason: z.string().nullable(),
  createdAt: z.string(),
});
export type CreativeExperiment = z.infer<typeof creativeExperimentSchema>;
