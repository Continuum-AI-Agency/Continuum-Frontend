// The DirectionSpec (plan 078, P2): how a reel is directed before any media exists: the copy pick's
// best hook, the attention window of the brand's measured reels, and the risk per beat. Produced by directionSpecFromWinners
// (Continuum-Backend/App/creative-direction/winners/); the reel makers (scenePlanner, storyboard,
// agentReel, imageBrief) compile from it.
//
// Field names follow the plan's wording (snake_case) because both sides quote them in prompts and
// receipts. `learning_ids` cite the brain's hook AVOID rows the spec enforces, and never reach post
// text.

import { z } from 'zod';

/** What breaks the scroll in the first 1.5 s. */
export const patternInterruptSchema = z.enum([
  'cold_open_action',
  'bold_text_card',
  'direct_address',
  'visual_contrast',
  'question',
  'prop_reveal',
]);
export type PatternInterrupt = z.infer<typeof patternInterruptSchema>;

/** Target-length bands, [lo, hi) seconds. */
export const directionLengthBandSchema = z.enum(['0-8', '8-15', '15-30', '30-60', '60+']);
export type DirectionLengthBand = z.infer<typeof directionLengthBandSchema>;

export const retentionRiskSchema = z.enum(['low', 'medium', 'high']);
export type RetentionRisk = z.infer<typeof retentionRiskSchema>;

export const directionHookSchema = z.object({
  /** What is on screen in the first 1.5 s. */
  visual: z.string().min(1),
  /** The spoken or written opening line. */
  line: z.string().min(1),
  interrupt: patternInterruptSchema,
  /** The hook class the line belongs to (elementVocabulary HOOK_CRITERIA); null = none proven. */
  hook_class: z.string().nullable(),
});
export type DirectionHook = z.infer<typeof directionHookSchema>;

export const directionBeatSchema = z.object({
  /** Start second. beats[0].t = 0 and is the hook; ascending, each < length_s. */
  t: z.number().nonnegative(),
  /** The shot direction. */
  shot: z.string().min(1),
  /** Null = the maker writes it from the caption. */
  on_screen_text: z.string().nullable(),
  /** Null = the maker writes it from the caption. */
  line: z.string().nullable(),
  /** 'high' once the beat starts after the attention window; inside 3 s, the winners' skip rate. */
  retention_risk: retentionRiskSchema,
});
export type DirectionBeat = z.infer<typeof directionBeatSchema>;

export const directionSpecSchema = z
  .object({
    hook: directionHookSchema,
    beats: z.array(directionBeatSchema).min(2),
    /** Cuts per 10 s: 10 × (beats − 1) / length_s. */
    cut_rate: z.number().nonnegative(),
    length_s: z.number().positive(),
    length_band: directionLengthBandSchema,
    /** The slot's format as the brief set it (REELS); null = not given. */
    format: z.string().nullable(),
    audio: z.string().min(1),
    cta: z.string().min(1),
    /** `lrn_…` of the brain's hook avoid rows (hook, trial_hook) the spec enforces: none leads. */
    learning_ids: z.array(z.string()),
    basis: z.object({
      /** Measured reels the attention window came from (the top half by retention); 0 = none. */
      winners: z.number().int().nonnegative(),
      /**
       * Only a measured video DURATION may set the length, and none is ingested yet, so 'default'.
       * Watch time is an outcome and never sets it (a reel cut to its watch time shrinks each cycle).
       */
      length_from: z.enum(['default']),
      /**
       * Median reels_avg_watch_time (s) of the reels that retained best: the hook and the payoff
       * promise end inside it, and every beat that starts after it is high risk. Null when unmeasured.
       */
      attention_window_s: z.number().positive().nullable(),
      /** Median (100 − reels_skip_rate) of those reels; null when none was measured. */
      retention_proxy: z.number().min(0).max(100).nullable(),
    }),
  })
  .superRefine((spec, ctx) => {
    if (spec.beats[0]?.t !== 0)
      ctx.addIssue({ code: 'custom', path: ['beats', 0, 't'], message: 'beats[0] starts at 0' });
    spec.beats.forEach((beat, i) => {
      const previous = spec.beats[i - 1];
      if (beat.t >= spec.length_s || (previous && beat.t <= previous.t))
        ctx.addIssue({
          code: 'custom',
          path: ['beats', i, 't'],
          message: 'beats ascend and start before length_s',
        });
    });
  });
export type DirectionSpec = z.infer<typeof directionSpecSchema>;

export function directionLengthBand(seconds: number): DirectionLengthBand {
  if (seconds < 8) return '0-8';
  if (seconds < 15) return '8-15';
  if (seconds < 30) return '15-30';
  if (seconds < 60) return '30-60';
  return '60+';
}
