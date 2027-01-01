// What the OAuth popup tells the user on its way back from a provider.
//
// Both messages are driven by the `reason` query param the backend puts on the
// redirect. On success it is an optional non-fatal warning; on failure it is the
// provider's own OAuth error code, which is developer-facing wording that has to
// be translated before a user sees it.

type PresentCallbackMessage = (source: string, values?: { v0: string }) => string;
const presentMessage = (source: string, present?: PresentCallbackMessage) =>
  present ? present(source) : source;

export function successMessage(reason?: string | null, present?: PresentCallbackMessage): string {
  if (reason === 'no_ads_accounts' || reason === 'ads_enrichment_failed') {
    return presentMessage('Connected, but no Google Ads accounts were found.', present);
  }
  // `mine: true` only sees channels the Google account owns directly, so a
  // channel held as a Brand Account syncs nothing. Naming the fix is the whole
  // point — the old silent success left YouTube simply absent.
  if (reason === 'no_youtube_channels') {
    return presentMessage(
      'Connected, but no YouTube channel is owned by this Google account. If your channel is a Brand Account, reconnect and pick it at the Google account chooser.',
      present,
    );
  }
  if (reason === 'youtube_enrichment_failed') {
    return presentMessage(
      "Connected, but we could not load your YouTube channels. We'll retry on the next sync.",
      present,
    );
  }
  // A Google Ads connect asked for the Data Manager permission and the person unticked it: the
  // connection reads fine, but the brand's funnel conversions cannot reach Google Ads.
  if (reason === 'datamanager_scope_missing') {
    return presentMessage(
      'Connected, but without permission to send conversions. Reconnect Google and keep the “customer data in Google Ads” box ticked.',
      present,
    );
  }
  // The user switched off Meta's publish permissions on the consent screen: the
  // connection works for reading, but every publish would fail.
  if (reason === 'meta_missing_publish_permission') {
    return presentMessage(
      'Connected, but this connection cannot publish. To publish, reconnect with Facebook, choose the Page linked to your Instagram business account, and keep every permission switched on.',
      present,
    );
  }
  if (reason === 'meta_partial_sync') {
    return presentMessage(
      "Connected, but some Meta accounts may be missing. We'll keep trying to load them.",
      present,
    );
  }
  // LinkedIn publishes as a Page only for its Super admins and Content admins. A personal
  // profile named after the business holds no Page role at all; an Analyst or Curator holds
  // one that cannot post. Both connect fine and leave nothing to publish to, so name the role.
  if (reason === 'linkedin_no_admin_pages') {
    return presentMessage(
      "Connected, but this LinkedIn profile isn't a Super admin or Content admin of any Company Page. Ask a Page Super admin to give it one of those roles, then reconnect.",
      present,
    );
  }
  if (reason === 'linkedin_no_posting_role') {
    return presentMessage(
      "Connected, but this LinkedIn profile's role on the Page can't post. Ask a Page Super admin to make it a Super admin or Content admin, then reconnect.",
      present,
    );
  }
  return presentMessage('Integration connected.', present);
}

const OAUTH_CODE = /^[a-z][a-z0-9_]{0,63}$/;

// Legacy non-UI callers retain diagnostics. Presented UI messages name an unknown code as the reason.
export function errorMessage(reason?: string | null, present?: PresentCallbackMessage): string {
  switch (reason) {
    case 'access_denied':
    case 'user_cancelled':
      return presentMessage('You cancelled the connection.', present);
    case 'invalid_scope_error':
    case 'unauthorized_scope_error':
      return presentMessage(
        'This app is not approved for the permissions it asked for. Contact support.',
        present,
      );
    case 'missing_code':
      return presentMessage('The provider did not return an authorization code.', present);
    // The Backend's own codes (integrations-ts callbacks), not the provider's.
    case 'internal_error':
    case 'connection_failed':
      return presentMessage(
        'Something went wrong on our side while saving the connection. Try again, and contact support if it keeps failing.',
        present,
      );
    case 'invalid_state':
    case 'state_not_found':
    case 'missing_state':
      return presentMessage(
        'This connection attempt expired or was already used. Start the connection again.',
        present,
      );
    case 'missing_user':
    case 'user_unresolved':
      return presentMessage(
        "We couldn't confirm which Continuum account is connecting. Sign in again, then reconnect.",
        present,
      );
    case 'server_error':
    case 'temporarily_unavailable':
    case 'provider_unavailable':
      return presentMessage('The platform did not respond. Try again in a few minutes.', present);
    default:
      if (!present) return reason || 'Connection failed.';
      // An unmapped code still names itself: "Connection failed." alone told nobody anything. Only
      // a code's shape, though: `reason` is a URL parameter anyone can write into a link.
      return reason && OAUTH_CODE.test(reason)
        ? present('Connection failed. Reason: {v0}', { v0: reason })
        : present('Connection failed.');
  }
}
