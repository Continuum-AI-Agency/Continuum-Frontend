/**
 * Reads a stored publish failure (`content_json.publishError`, the platform's own message the
 * Backend keeps up to 500 characters) as a plain reason, a next step and the shortcut that fixes
 * it. The platform's code rides inside that message ("(#10) Application does not have
 * permission"), so matching the text is reading the code, not guessing at prose.
 */
export type PublishFailureKind =
  | 'meta_permission'
  | 'meta_token_expired'
  | 'tiktok_format'
  | 'linkedin_ads_only'
  | 'unknown';

export type PublishFailureAction = 'reconnect_facebook' | 'reconnect' | 'integrations' | 'support';

export type PublishFailureExplanation = {
  kind: PublishFailureKind;
  action: PublishFailureAction | null;
  /** The platform's message, trimmed for display. Shown only for an unknown failure. */
  raw: string;
};

const RAW_LIMIT = 200;

const META_PERMISSION =
  /\(#(10|200)\)|"code"\s*:\s*(10|200)\b|does not have permission|missing permission|pages_manage_posts|instagram_content_publish|pages_read_engagement|facebook button/i;
const META_TOKEN_EXPIRED =
  /\(#190\)|"code"\s*:\s*190\b|error validating access token|session has expired|token[^.]{0,40}(expired|revoked|invalid)/i;
// The Backend's own "PLEASE RECONNECT" covers both: read after the permission markers it carries.
const META_RECONNECT = /please reconnect/i;
const TIKTOK_FORMAT = /file_format_check_failed/i;
const LINKEDIN_ADS_ONLY = /ads?[- ]only|ad account|w_organization_social/i;
const META_PLATFORMS = new Set(['instagram', 'facebook']);

const ACTION: Record<PublishFailureKind, PublishFailureAction | null> = {
  meta_permission: 'reconnect_facebook',
  meta_token_expired: 'reconnect',
  // Check TikTok first: a post TikTok refused can still have gone out.
  tiktok_format: null,
  linkedin_ads_only: 'integrations',
  unknown: 'support',
};

function kindOf(reason: string, platform?: string): PublishFailureKind {
  if (TIKTOK_FORMAT.test(reason)) return 'tiktok_format';
  if (platform === 'linkedin' && LINKEDIN_ADS_ONLY.test(reason)) return 'linkedin_ads_only';
  if (!platform || !META_PLATFORMS.has(platform)) return 'unknown';
  // An OAuth 190 can name a scope; it is still an expired token, so it is read first.
  if (META_TOKEN_EXPIRED.test(reason)) return 'meta_token_expired';
  if (META_PERMISSION.test(reason)) return 'meta_permission';
  if (META_RECONNECT.test(reason)) return 'meta_token_expired';
  return 'unknown';
}

export function explainPublishFailure(
  reason: string,
  platform?: string,
): PublishFailureExplanation {
  const trimmed = reason.trim();
  const kind = kindOf(trimmed, platform?.toLowerCase());
  return {
    kind,
    action: ACTION[kind],
    raw: trimmed.length > RAW_LIMIT ? `${trimmed.slice(0, RAW_LIMIT - 1)}…` : trimmed,
  };
}
