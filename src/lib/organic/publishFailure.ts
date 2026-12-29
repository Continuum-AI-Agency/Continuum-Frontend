import { type PublishFailureReadingKind, readPublishFailureKind } from '@continuum/contracts';

/**
 * Reads a publish failure as a plain reason, a next step and the shortcut that fixes it. Two
 * sources feed it: the live stream's `failed` event carries the contracts `PublishErrorCode`,
 * while a stored row carries only `content_json.publishError`, the platform's own message the
 * Backend keeps up to 500 characters. The platform's code rides inside that message ("(#10)
 * Application does not have permission"), so matching the text is reading the code.
 *
 * The platform's message is never shown to a customer: it names scopes, endpoints and error
 * numbers that say nothing about what to do. Every kind maps to localized copy instead.
 */
/** The shared reading's kinds (contracts `planner-failure.ts`). */
export type PublishFailureKind = PublishFailureReadingKind;

export type PublishFailureAction = 'reconnect_facebook' | 'reconnect' | 'integrations' | 'support';

export type PublishFailureExplanation = {
  kind: PublishFailureKind;
  action: PublishFailureAction | null;
};

const ACTION: Record<PublishFailureKind, PublishFailureAction | null> = {
  meta_permission: 'reconnect_facebook',
  connection_expired: 'reconnect',
  account_missing: 'integrations',
  // The review is the fix for these: the card or preview that shows the notice is where it happens.
  account_changed: null,
  review_changed: null,
  not_ready: null,
  rate_limited: null,
  media: null,
  // The toast carries the brand's own credits link; billing is not an integration.
  credits: null,
  trashed: null,
  superseded: null,
  // Check TikTok first: a post TikTok refused can still have gone out.
  tiktok_format: null,
  linkedin_ads_only: 'integrations',
  unknown: 'support',
};

export function explainPublishFailure(
  reason: string,
  platform?: string,
  code?: string,
): PublishFailureExplanation {
  const kind = readPublishFailureKind(reason, platform, code);
  return { kind, action: ACTION[kind] };
}

/** The `organic` catalog keys for each kind: a short reason, then the safe next step. */
export const PUBLISH_FAILURE_COPY = {
  meta_permission: ['publishFailureMetaPermissionReason', 'publishFailureMetaPermissionNext'],
  connection_expired: ['publishFailureTokenExpiredReason', 'publishFailureTokenExpiredNext'],
  account_missing: ['publishFailureAccountMissingReason', 'publishFailureAccountMissingNext'],
  account_changed: ['publishFailureAccountChangedReason', 'publishFailureAccountChangedNext'],
  review_changed: ['publishFailureReviewChangedReason', 'publishFailureReviewChangedNext'],
  rate_limited: ['publishFailureRateLimitedReason', 'publishFailureRateLimitedNext'],
  media: ['publishFailureMediaReason', 'publishFailureMediaNext'],
  not_ready: ['publishFailureNotReadyReason', 'publishFailureNotReadyNext'],
  credits: ['publishFailureCreditsReason', 'publishFailureCreditsNext'],
  trashed: ['publishFailureTrashedReason', 'publishFailureTrashedNext'],
  superseded: ['publishFailureSupersededReason', 'publishFailureSupersededNext'],
  tiktok_format: ['publishFailureTiktokFormatReason', 'publishFailureTiktokFormatNext'],
  linkedin_ads_only: ['publishFailureLinkedinAdsOnlyReason', 'publishFailureLinkedinAdsOnlyNext'],
  unknown: ['publishFailureUnknownReason', 'publishFailureUnknownNext'],
} as const satisfies Record<PublishFailureKind, readonly [string, string]>;

/**
 * What a row says about delivery. `published` alone is a claim, not a receipt: the publisher
 * flips the row before the platform call and stamps the provider's post id only after it
 * returns, and TikTok confirms asynchronously. Only a provider post id is evidence.
 */
export type PublishDelivery =
  | { state: 'verified'; postId: string }
  /** A send that ended unconfirmed, settled live on the person's word (no reader for it). */
  | { state: 'confirmed' }
  | { state: 'unconfirmed' }
  | { state: 'failed'; reason: string }
  | { state: 'none' };

export function readPublishDelivery(draft: {
  status: string;
  platform_post_id?: string | null;
  instagram_post_id?: string | null;
  publishError?: string;
  deliveryConfirmation?: { by: 'platform' | 'person' } | null;
}): PublishDelivery {
  if (draft.status === 'published') {
    const postId = (draft.platform_post_id ?? draft.instagram_post_id ?? '').trim();
    if (postId) return { state: 'verified', postId };
    return draft.deliveryConfirmation ? { state: 'confirmed' } : { state: 'unconfirmed' };
  }
  const reason = draft.publishError?.trim();
  return reason ? { state: 'failed', reason } : { state: 'none' };
}
