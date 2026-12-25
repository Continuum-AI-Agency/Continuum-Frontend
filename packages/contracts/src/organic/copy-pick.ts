// The copy picker's wire shapes (plan 078 P1): one structured call writes N candidates, hard gates
// reject the ones that cannot ship, the brain scores the rest, the winner ships and the runner-up is
// kept as a variant. Backend: App/organic/creation/copy/pickCopy.ts.

import { z } from 'zod';
import { numericClaimSchema } from '../streaming/organic-pipeline';
import { publishPlatformSchema } from './publishing';

/** One candidate as the model writes it. The post text is hook, caption and cta, in that order. */
export const copyCandidateSchema = z.object({
  /** The opening line, the part a feed shows before "more". */
  hook: z.string().min(1),
  /** The body after the hook. */
  caption: z.string().min(1),
  /** The closing ask; empty when the post asks nothing. */
  cta: z.string(),
  /** The model's own tag for its hook, in the element vocabulary (HOOK_CRITERIA keys). */
  hookClass: z.string(),
  /** The model's own tag for its cta, in the element vocabulary (CTA_CRITERIA keys). */
  ctaClass: z.string(),
  /** Numbers the model cites, each against an evidence refId. */
  claims: z.array(numericClaimSchema).default([]),
});
export type CopyCandidate = z.infer<typeof copyCandidateSchema>;

/** What one slot asks the picker for. Everything but platform and brief is optional context. */
export const copySlotSchema = z.object({
  platform: publishPlatformSchema,
  /** What the post is about: the placement brief or the concept, in prose. */
  brief: z.string().min(1),
  contentFormat: z.string().nullable().default(null),
  angleId: z.string().nullable().default(null),
  /** IMAGE | VIDEO | CAROUSEL_ALBUM | REELS, as the ranking cuts media_type. */
  mediaType: z.string().nullable().default(null),
  /** ISO time the post goes out; null leaves the post_time buckets out of the score. */
  scheduledAt: z.string().nullable().default(null),
  /** The brand's voice block (buildCopyVoiceGrounding), verbatim. */
  voice: z.string().nullable().default(null),
  /** BCP-47 language the post is written in; null lets the brief decide. */
  language: z.string().nullable().default(null),
});
export type CopySlot = z.input<typeof copySlotSchema>;

/** A candidate that passed every gate, with the score that ranked it. */
export const scoredCopySchema = copyCandidateSchema.extend({
  /** hook + caption + cta as it will be posted. */
  postText: z.string(),
  /** predictPostLift's lift (1 = the account median) after avoid penalties. Higher wins. */
  score: z.number().nonnegative(),
  /** The brain learnings that moved the score (repeat and avoid). */
  learningIds: z.array(z.string()),
});
export type ScoredCopy = z.infer<typeof scoredCopySchema>;

/** Stable gate codes: `length:<field>`, `ai_slop_phrase:<p>`, `avoided_learning:<lrn>`, `ungrounded_numeric_claim:<t>`, `internal_reference:<t>`. */
export const copyRejectionSchema = z.object({
  candidate: copyCandidateSchema,
  reasons: z.array(z.string()).min(1),
});
export type CopyRejection = z.infer<typeof copyRejectionSchema>;

export const copyPickSchema = z.object({
  /** Null when every candidate failed a gate: the caller falls back or retries. */
  winner: scoredCopySchema.nullable(),
  /** The runner-up, kept as a variant; null with fewer than two survivors. */
  variant: scoredCopySchema.nullable(),
  rejected: z.array(copyRejectionSchema),
  /** The model that wrote the candidates. */
  model: z.string(),
});
export type CopyPick = z.infer<typeof copyPickSchema>;
