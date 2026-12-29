// Continuum Live — what every module read answers with.
//
// A module exists only if a real read backs it. The envelope says, honestly, which of four states
// that read is in:
//   ready       — `data` holds the archetype payload, read just now (or as of `asOf`).
//   missing     — the read ran and the brand lacks what it needs (no ad account, no data in the
//                 window, no goal set). `fix` says how to get it ("Connect Meta").
//   unavailable — the read could not run (not deployed, the platform refused, plan not active).
//   pending     — a job producing the data is running; the module re-reads when it lands.
// A renderer never shows a spinner forever and never draws a figure the envelope does not carry.
//
// Aligned with the Home read envelope (home/reads/envelope.ts): `liveEnvelopeFromHomeRead` maps a
// Home read onto this shape so the absorbed Home tiles answer in Live without a second read.

import { z } from 'zod';
import type { HomeReadEnvelope, HomeReadMissingReason } from '../home/reads/envelope';

export const liveEnvelopeStatusSchema = z.enum(['ready', 'missing', 'unavailable', 'pending']);
export type LiveEnvelopeStatus = z.infer<typeof liveEnvelopeStatusSchema>;

/** Machine-readable cause behind a non-ready envelope; the Frontend picks es/en copy from it. */
export const liveReasonCodeSchema = z.enum([
  'no_ad_account',
  'no_organic_account',
  'no_portfolio',
  'no_data',
  'no_goal_target',
  'not_deployed',
  'needs_plan',
  /** The brand is locked for non-payment: paid modules wait until it pays (billing.payment_lock). */
  'payment_required',
  'needs_integration',
  'needs_input',
  'platform_error',
  'permission_denied',
  'job_running',
  'read_failed',
]);
export type LiveReasonCode = z.infer<typeof liveReasonCodeSchema>;

/** Where the data came from: the surface and the tool/action or endpoint that produced it. */
export const liveSourceSchema = z.object({
  surface: z.enum(['mcp', 'http', 'rpc']),
  tool: z.string().optional(),
  action: z.string().optional(),
  endpoint: z.string().optional(),
});
export type LiveSource = z.infer<typeof liveSourceSchema>;

/** The one thing that would turn a missing envelope into a ready one. */
export const liveFixSchema = z.object({
  label: z.string().min(1),
  /** A route (`/settings/integrations`), a catalog type to open, or `ask:<prompt>`. */
  action: z.string().min(1),
});
export type LiveFix = z.infer<typeof liveFixSchema>;

export const liveEnvelopeSchema = z.object({
  status: liveEnvelopeStatusSchema,
  /** The archetype payload; present only when `status` is `ready`. */
  data: z.unknown().optional(),
  reason: z.string().optional(),
  reasonCode: liveReasonCodeSchema.optional(),
  fix: liveFixSchema.optional(),
  /** ISO datetime the data is true as of. */
  asOf: z.string().optional(),
  source: liveSourceSchema,
  /**
   * The fixed words the read wrote, each as its [es, en] pair, so a reader in the other language
   * is served the same module in their words (Backend catalog/wordsRecorded.ts). Stored, never
   * served: the serve step turns the text and drops it.
   */
  words: z
    .array(z.tuple([z.string(), z.string()]))
    .max(400)
    .optional(),
});

export type LiveEnvelope<T = unknown> = {
  status: LiveEnvelopeStatus;
  data?: T;
  reason?: string;
  reasonCode?: LiveReasonCode;
  fix?: LiveFix;
  asOf?: string;
  source: LiveSource;
  words?: Array<[string, string]>;
};

/** The envelope schema with `data` checked against an archetype schema when ready. */
export function liveEnvelopeSchemaOf<T extends z.ZodTypeAny>(data: T) {
  return liveEnvelopeSchema.extend({ data: data.optional() }).superRefine((value, ctx) => {
    if (value.status === 'ready' && value.data === undefined) {
      ctx.addIssue({ code: 'custom', message: 'a ready envelope carries data', path: ['data'] });
    }
    if (value.status !== 'ready' && value.data !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'only a ready envelope carries data',
        path: ['data'],
      });
    }
  });
}

export function liveReady<T>(
  source: LiveSource,
  data: T,
  asOf: string = new Date().toISOString(),
): LiveEnvelope<T> {
  return { status: 'ready', data, asOf, source };
}

export function liveMissing<T = never>(
  source: LiveSource,
  reasonCode: LiveReasonCode,
  reason: string,
  fix?: LiveFix,
): LiveEnvelope<T> {
  return fix
    ? { status: 'missing', reasonCode, reason, fix, source }
    : { status: 'missing', reasonCode, reason, source };
}

export function liveUnavailable<T = never>(
  source: LiveSource,
  reasonCode: LiveReasonCode,
  reason: string,
): LiveEnvelope<T> {
  return { status: 'unavailable', reasonCode, reason, source };
}

export function livePending<T = never>(source: LiveSource, reason: string): LiveEnvelope<T> {
  return { status: 'pending', reasonCode: 'job_running', reason, source };
}

/** The fix each Home missing reason points at. Routes are app-relative (locale added by the FE). */
const HOME_REASON_FIX: Partial<Record<HomeReadMissingReason, LiveFix>> = {
  no_ad_account: { label: 'Connect an ad account', action: '/settings/integrations' },
  no_organic_account: { label: 'Connect a social account', action: '/settings/integrations' },
  no_portfolio: { label: 'Set up the Optimizer', action: '/paid-media/optimizer' },
  no_goal_target: { label: 'Set a goal', action: 'live:goal-targets' },
};

/**
 * Maps a Home read onto a Live envelope: `ready` carries `toData(homeData)`, a Home `missing`
 * becomes `missing` (or `unavailable` when the read is not deployed), with the Home's own
 * sentence as the reason. `toData` returning null means the read held nothing to draw.
 */
export function liveEnvelopeFromHomeRead<H, T>(
  home: HomeReadEnvelope<H>,
  source: LiveSource,
  toData: (data: H) => T | null,
): LiveEnvelope<T> {
  if (home.state === 'missing') {
    const { reason, detail } = home.missing;
    if (reason === 'not_deployed') return liveUnavailable(source, 'not_deployed', detail);
    return liveMissing(source, reason, detail, HOME_REASON_FIX[reason]);
  }
  const data = toData(home.data);
  if (data === null)
    return liveMissing(source, 'no_data', 'The read returned nothing to show for this window.');
  return liveReady(source, data, home.generatedAt);
}
