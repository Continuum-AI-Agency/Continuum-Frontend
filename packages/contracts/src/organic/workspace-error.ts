import { z } from 'zod';
import { billingPaymentRequiredSchema } from '../billing';

/**
 * Why an Organic Creative workspace request or approval step did not go through. The Backend
 * route answers with one of these and never with the internal message: the person reads a
 * localized sentence chosen by this reason, never provider text, SQL, tokens or identifiers.
 * `unsaved_canvas`, `network` and `timeout` are only ever produced by the client.
 */
export const creativeWorkspaceReasonSchema = z.enum([
  'sign_in_required',
  'access_denied',
  'plan_required',
  'insufficient_credits',
  'invalid_request',
  'room_changed',
  'proposal_changed',
  'canvas_changed',
  'drafts_changed',
  'price_changed',
  'review_in_progress',
  'outputs_not_ready',
  'step_unavailable',
  'invalid_target',
  'account_unavailable',
  'media_unavailable',
  'temporarily_unavailable',
  'outcome_unknown',
  'unknown',
  'unsaved_canvas',
  'network',
  'timeout',
]);
export type CreativeWorkspaceReason = z.infer<typeof creativeWorkspaceReasonSchema>;

/** The one next move the surface offers for a reason. */
export const creativeWorkspaceRecoverySchema = z.enum([
  'sign_in',
  'ask_for_access',
  'add_credits',
  'review_latest',
  'wait',
  'check_canvas',
  'check_planner',
  'check_canvas_and_planner',
  'fix_and_save',
  'save_canvas',
  'retry',
]);
export type CreativeWorkspaceRecovery = z.infer<typeof creativeWorkspaceRecoverySchema>;

type Guidance = {
  status: number;
  recovery: CreativeWorkspaceRecovery;
  /** False when sending the same step again could repeat paid work or a post. */
  retrySafe: boolean;
  /** Safe English for clients without a localized table; never the internal message. */
  message: string;
};

export const CREATIVE_WORKSPACE_GUIDANCE: Record<CreativeWorkspaceReason, Guidance> = {
  sign_in_required: {
    status: 401,
    recovery: 'sign_in',
    retrySafe: true,
    message: 'Your session ended. Sign in again to continue.',
  },
  access_denied: {
    status: 403,
    recovery: 'ask_for_access',
    retrySafe: false,
    message: 'You need editing access to this brand to continue.',
  },
  plan_required: {
    status: 402,
    recovery: 'add_credits',
    retrySafe: true,
    message: 'This brand’s plan does not include this step.',
  },
  insufficient_credits: {
    status: 402,
    recovery: 'add_credits',
    retrySafe: true,
    message: 'There are not enough credits to run this proposal.',
  },
  invalid_request: {
    status: 400,
    recovery: 'review_latest',
    retrySafe: false,
    message: 'This request could not be read. Reload the latest proposal.',
  },
  room_changed: {
    status: 409,
    recovery: 'review_latest',
    retrySafe: false,
    message: 'This conversation is now linked to a different Canvas room.',
  },
  proposal_changed: {
    status: 409,
    recovery: 'review_latest',
    retrySafe: false,
    message: 'The proposal changed. Review the latest version before continuing.',
  },
  canvas_changed: {
    status: 409,
    recovery: 'review_latest',
    retrySafe: false,
    message: 'The Canvas changed after this proposal was priced. Review the latest version.',
  },
  drafts_changed: {
    status: 409,
    recovery: 'review_latest',
    retrySafe: false,
    message: 'A Planner draft changed. Review the latest version before continuing.',
  },
  price_changed: {
    status: 409,
    recovery: 'fix_and_save',
    retrySafe: false,
    message: 'The price changed or expired. Save a revision to get a fresh price.',
  },
  review_in_progress: {
    status: 409,
    recovery: 'wait',
    retrySafe: false,
    message: 'Another step is still running. Wait for it to finish.',
  },
  outputs_not_ready: {
    status: 409,
    recovery: 'wait',
    retrySafe: true,
    message: 'The outputs are not ready yet. Wait for the run to finish.',
  },
  step_unavailable: {
    status: 409,
    recovery: 'review_latest',
    retrySafe: false,
    message: 'This step is no longer available for this proposal.',
  },
  invalid_target: {
    status: 422,
    recovery: 'fix_and_save',
    retrySafe: false,
    message: 'Part of this proposal cannot be used. Adjust it and save a revision.',
  },
  account_unavailable: {
    status: 422,
    recovery: 'check_planner',
    retrySafe: false,
    message: 'A destination account is no longer available. Choose another in Planner.',
  },
  media_unavailable: {
    status: 422,
    recovery: 'check_canvas',
    retrySafe: false,
    message: 'Some media is no longer available. Check the Canvas outputs.',
  },
  temporarily_unavailable: {
    status: 503,
    recovery: 'retry',
    retrySafe: true,
    message: 'The service is busy. Try again in a moment.',
  },
  outcome_unknown: {
    status: 500,
    recovery: 'check_canvas_and_planner',
    retrySafe: false,
    message:
      'We could not confirm whether this step started. Check Canvas and Planner before trying again.',
  },
  unknown: {
    status: 500,
    recovery: 'retry',
    retrySafe: true,
    message: 'Something went wrong. Try again.',
  },
  unsaved_canvas: {
    status: 0,
    recovery: 'save_canvas',
    retrySafe: true,
    message: 'Canvas changes are not saved yet. Save the Canvas, then try again.',
  },
  network: {
    status: 0,
    recovery: 'retry',
    retrySafe: true,
    message: 'No connection. Check your connection and try again.',
  },
  timeout: {
    status: 0,
    recovery: 'check_canvas_and_planner',
    retrySafe: false,
    message: 'The request took too long. Check the latest state before trying again.',
  },
};

/** The body every refused workspace request carries (except 402, which keeps the billing body). */
export const creativeWorkspaceErrorSchema = z
  .object({
    error: creativeWorkspaceReasonSchema,
    recovery: creativeWorkspaceRecoverySchema,
    retrySafe: z.boolean(),
    message: z.string().max(300),
  })
  .strict();
export type CreativeWorkspaceError = z.infer<typeof creativeWorkspaceErrorSchema>;

export function creativeWorkspaceError(reason: CreativeWorkspaceReason): CreativeWorkspaceError {
  const { recovery, retrySafe, message } = CREATIVE_WORKSPACE_GUIDANCE[reason];
  return { error: reason, recovery, retrySafe, message };
}

/**
 * The reason behind a failed workspace response. A typed body wins; a billing 402 keeps its own
 * body (it drives the buy-credits control) and is read here as plan or credits; any other answer
 * (a gateway page, an older Backend's generic 409) falls back on its HTTP status.
 */
export function creativeWorkspaceErrorFrom(status: number, body: unknown): CreativeWorkspaceError {
  const typed = creativeWorkspaceErrorSchema.safeParse(body);
  if (typed.success) return typed.data;
  if (status === 402) {
    const billing = billingPaymentRequiredSchema.safeParse(body);
    return creativeWorkspaceError(
      billing.success && billing.data.error === 'product_required'
        ? 'plan_required'
        : 'insufficient_credits',
    );
  }
  if (status === 401) return creativeWorkspaceError('sign_in_required');
  if (status === 403) return creativeWorkspaceError('access_denied');
  if (status === 400) return creativeWorkspaceError('invalid_request');
  if (status === 409) return creativeWorkspaceError('proposal_changed');
  if (status === 422) return creativeWorkspaceError('invalid_target');
  if (status === 502 || status === 503 || status === 504)
    return creativeWorkspaceError('temporarily_unavailable');
  return creativeWorkspaceError('unknown');
}

/**
 * A step that failed after approval. The Backend persists the English sentence on the proposal
 * (the agent reads it); the surface localizes by the kind this sentence maps back to.
 */
export const creativeStepFailureSchema = z.enum([
  'approval_interrupted',
  'run_interrupted',
  'run_stopped',
  'placement_check_failed',
  'placement_partial',
  'campaign_not_filed',
  'step_stopped',
]);
export type CreativeStepFailure = z.infer<typeof creativeStepFailureSchema>;

export const CREATIVE_STEP_FAILURE_TEXT: Record<CreativeStepFailure, string> = {
  approval_interrupted:
    'Approval interrupted. Check Canvas and Planner for completed work before starting another review.',
  run_interrupted: 'Run interrupted before dispatch. Review the saved Canvas.',
  run_stopped: 'Run stopped. Inspect outputs in Canvas.',
  placement_check_failed: 'Check the finished media, account and time in Planner.',
  placement_partial: 'Some Planner drafts could not be saved. Review the remaining placements.',
  campaign_not_filed: 'The ads were not sent to Ejecutar. Nothing was created in the campaign.',
  step_stopped: 'Stopped. Check the saved results before starting another review.',
};

export const CREATIVE_STEP_FAILURE_GUIDANCE: Record<
  CreativeStepFailure,
  Pick<Guidance, 'recovery' | 'retrySafe'>
> = {
  approval_interrupted: { recovery: 'check_canvas_and_planner', retrySafe: false },
  run_interrupted: { recovery: 'check_canvas', retrySafe: true },
  run_stopped: { recovery: 'check_canvas', retrySafe: false },
  placement_check_failed: { recovery: 'check_planner', retrySafe: true },
  // Placement resumes only the unfinished slots under the same per-slot key.
  placement_partial: { recovery: 'check_planner', retrySafe: true },
  // Filing is keyed by the proposal: sending again returns the plan already filed, if any.
  campaign_not_filed: { recovery: 'check_canvas', retrySafe: true },
  step_stopped: { recovery: 'check_canvas_and_planner', retrySafe: false },
};

/** The failure kind a persisted proposal error names; an unrecognized sentence reads as stopped. */
export function creativeStepFailureOf(error: string | undefined): CreativeStepFailure | null {
  if (!error) return null;
  const known = Object.entries(CREATIVE_STEP_FAILURE_TEXT).find(([, text]) => text === error);
  return known ? (known[0] as CreativeStepFailure) : 'step_stopped';
}
