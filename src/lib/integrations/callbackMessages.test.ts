import { describe, expect, it } from 'bun:test';

import { errorMessage, successMessage } from './callbackMessages';

describe('successMessage', () => {
  it('reports a clean connection when there is no warning', () => {
    expect(successMessage(null)).toBe('Integration connected.');
    expect(successMessage(undefined)).toBe('Integration connected.');
  });

  it('surfaces the non-fatal warnings a successful connect can still carry', () => {
    expect(successMessage('no_ads_accounts')).toBe(
      'Connected, but no Google Ads accounts were found.',
    );
    expect(successMessage('ads_enrichment_failed')).toBe(
      'Connected, but no Google Ads accounts were found.',
    );
    expect(successMessage('meta_partial_sync')).toContain('some Meta accounts may be missing');
    expect(successMessage('datamanager_scope_missing')).toContain(
      'keep the “customer data in Google Ads” box ticked',
    );
    expect(successMessage('linkedin_no_admin_pages')).toContain(
      "isn't a Super admin or Content admin of any Company Page",
    );
  });

  // A Content admin can post as the Page, so the fix named must include it, not Super admin only.
  it('names the LinkedIn Page roles that can post when the member holds a weaker one', () => {
    const message = successMessage('linkedin_no_posting_role');
    expect(message).toContain("role on the Page can't post");
    expect(message).toContain('Super admin or Content admin');
  });

  // A connection that cannot publish: an Instagram Login connection (Instagram publishes through
  // Facebook Login only), or a Meta user who switched off the publish permissions.
  it('tells a Meta user whose connection cannot publish to reconnect with Facebook', () => {
    const message = successMessage('meta_missing_publish_permission');
    expect(message).toContain('cannot publish');
    expect(message).toContain('reconnect with Facebook');
  });

  it('presents the declined-publishing warning through the translated copy', () => {
    const present = (source: string) => `translated:${source}`;
    expect(successMessage('meta_missing_publish_permission', present)).toStartWith(
      'translated:Connected, but this connection cannot publish.',
    );
  });
});

describe('errorMessage', () => {
  it('translates a scope rejection instead of showing the raw OAuth code', () => {
    const expected = 'This app is not approved for the permissions it asked for. Contact support.';
    expect(errorMessage('invalid_scope_error')).toBe(expected);
    expect(errorMessage('unauthorized_scope_error')).toBe(expected);
  });

  it('reads a denied consent as the user cancelling', () => {
    expect(errorMessage('access_denied')).toBe('You cancelled the connection.');
    expect(errorMessage('user_cancelled')).toBe('You cancelled the connection.');
  });

  it('explains a callback that arrived with no authorization code', () => {
    expect(errorMessage('missing_code')).toBe('The provider did not return an authorization code.');
  });

  it('names the Backend\'s own failure codes instead of a bare "Connection failed."', () => {
    expect(errorMessage('internal_error')).toContain('on our side');
    expect(errorMessage('connection_failed')).toContain('on our side');
    expect(errorMessage('invalid_state')).toContain('expired or was already used');
    expect(errorMessage('state_not_found')).toContain('expired or was already used');
    expect(errorMessage('user_unresolved')).toContain('Sign in again');
    expect(errorMessage('temporarily_unavailable')).toContain('did not respond');
  });

  it('names an unmapped code in the presented copy, but never free text from the URL', () => {
    const present = (source: string, values?: { v0: string }) =>
      values ? source.replace('{v0}', values.v0) : source;
    expect(errorMessage('some_new_provider_error', present)).toBe(
      'Connection failed. Reason: some_new_provider_error',
    );
    expect(errorMessage('Call us at +1 555 0100', present)).toBe('Connection failed.');
  });

  it("passes an unrecognized reason through so support sees the provider's own wording", () => {
    expect(errorMessage('some_new_provider_error')).toBe('some_new_provider_error');
  });

  it('falls back to a generic failure when there is no reason at all', () => {
    expect(errorMessage(null)).toBe('Connection failed.');
    expect(errorMessage(undefined)).toBe('Connection failed.');
    expect(errorMessage('')).toBe('Connection failed.');
  });
});

describe('successMessage — YouTube outcomes', () => {
  it('tells a Brand Account user how to actually get their channel', () => {
    const message = successMessage('no_youtube_channels');
    expect(message).toContain('Brand Account');
    expect(message).toContain('reconnect');
  });

  it('distinguishes a failed channel load from an empty account', () => {
    expect(successMessage('youtube_enrichment_failed')).toContain('could not load');
  });

  it('still reports a clean connect when nothing is wrong', () => {
    expect(successMessage(null)).toBe('Integration connected.');
  });
});

describe('presented callbacks', () => {
  it('never forwards an unknown provider diagnostic into UI copy', () => {
    const present = (source: string) => `translated:${source}`;
    expect(errorMessage('provider sent private detail', present)).toBe(
      'translated:Connection failed.',
    );
    expect(errorMessage('missing_code', present)).toBe(
      'translated:The provider did not return an authorization code.',
    );
    expect(successMessage(null, present)).toBe('translated:Integration connected.');
  });
});
