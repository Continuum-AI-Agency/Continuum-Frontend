import type { PublishErrorCode } from '@continuum/contracts';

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
export type PublishFailureKind =
  | 'meta_permission'
  | 'connection_expired'
  | 'account_missing'
  | 'account_changed'
  | 'review_changed'
  | 'rate_limited'
  | 'media'
  | 'not_ready'
  | 'credits'
  | 'trashed'
  | 'superseded'
  | 'music_song'
  | 'music_off'
  | 'tiktok_format'
  | 'linkedin_ads_only'
  | 'unknown';

export type PublishFailureAction = 'reconnect_facebook' | 'reconnect' | 'integrations' | 'support';

export type PublishFailureExplanation = {
  kind: PublishFailureKind;
  action: PublishFailureAction | null;
};

const META_PERMISSION =
  /\(#(10|200)\)|"code"\s*:\s*(10|200)\b|does not have permission|missing permission|pages_manage_posts|instagram_content_publish|pages_read_engagement|facebook button/i;
const META_TOKEN_EXPIRED =
  /\(#190\)|"code"\s*:\s*190\b|error validating access token|session has expired|token[^.]{0,40}(expired|revoked|invalid)/i;
// The Backend's own "PLEASE RECONNECT" covers both: read after the permission markers it carries.
const RECONNECT = /please reconnect|connection[^.]{0,40}(expired|was revoked)/i;
const RATE_LIMITED = /\(#(4|17|32|613)\)|rate[- ]limit|too many requests|request limit reached/i;
const TIKTOK_FORMAT = /file_format_check_failed/i;
const MUSIC_SONG =
  /choose another song|choose an available song|this song is not available/i;
const MUSIC_OFF = /music is off for this brand/i;
const LINKEDIN_ADS_ONLY = /ads?[- ]only|ad account|w_organization_social/i;
const META_PLATFORMS = new Set(['instagram', 'facebook']);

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
  // The song and the brand's music switch are both in the post's own options.
  music_song: null,
  music_off: null,
  // Check TikTok first: a post TikTok refused can still have gone out.
  tiktok_format: null,
  linkedin_ads_only: 'integrations',
  unknown: 'support',
};

/** Codes that already say what happened, whatever text came with them. */
const KIND_BY_CODE: Partial<Record<PublishErrorCode, PublishFailureKind>> = {
  token_expired: 'connection_expired',
  account_missing: 'account_missing',
  account_mismatch: 'account_changed',
  confirmation_required: 'review_changed',
  confirmation_stale: 'review_changed',
  not_approved: 'review_changed',
  rate_limited: 'rate_limited',
  media_processing_error: 'media',
  media_staging_failed: 'media',
  media_upload_failed: 'media',
  media_missing: 'media',
  hyperframe_mp4_not_ready: 'media',
  caption_missing: 'not_ready',
  caption_too_long: 'not_ready',
  unsupported_format: 'not_ready',
  unverified_claims: 'not_ready',
  slide_copy_missing: 'not_ready',
  quality_failed: 'not_ready',
  validation_error: 'not_ready',
  credits_exhausted: 'credits',
  trashed: 'trashed',
  superseded: 'superseded',
};

function kindOfText(reason: string, platform?: string): PublishFailureKind {
  if (TIKTOK_FORMAT.test(reason)) return 'tiktok_format';
  if (platform === 'linkedin' && LINKEDIN_ADS_ONLY.test(reason)) return 'linkedin_ads_only';
  if (MUSIC_SONG.test(reason)) return 'music_song';
  if (MUSIC_OFF.test(reason)) return 'music_off';
  if (RATE_LIMITED.test(reason)) return 'rate_limited';
  if (platform && META_PLATFORMS.has(platform)) {
    // An OAuth 190 can name a scope; it is still an expired token, so it is read first.
    if (META_TOKEN_EXPIRED.test(reason)) return 'connection_expired';
    if (META_PERMISSION.test(reason)) return 'meta_permission';
  }
  if (RECONNECT.test(reason)) return 'connection_expired';
  return 'unknown';
}

export function explainPublishFailure(
  reason: string,
  platform?: string,
  code?: string,
): PublishFailureExplanation {
  const fromCode = code ? KIND_BY_CODE[code as PublishErrorCode] : undefined;
  const kind = fromCode ?? kindOfText(reason.trim(), platform?.toLowerCase());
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
  music_song: ['publishFailureMusicSongReason', 'publishFailureMusicSongNext'],
  music_off: ['publishFailureMusicOffReason', 'publishFailureMusicOffNext'],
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
  | { state: 'unconfirmed' }
  | { state: 'failed'; reason: string }
  | { state: 'none' };

export function readPublishDelivery(draft: {
  status: string;
  platform_post_id?: string | null;
  instagram_post_id?: string | null;
  publishError?: string;
}): PublishDelivery {
  if (draft.status === 'published') {
    const postId = (draft.platform_post_id ?? draft.instagram_post_id ?? '').trim();
    return postId ? { state: 'verified', postId } : { state: 'unconfirmed' };
  }
  const reason = draft.publishError?.trim();
  return reason ? { state: 'failed', reason } : { state: 'none' };
}
