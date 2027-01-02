import { describe, expect, it } from 'bun:test';
import en from '../../../messages/organic/en.json';
import es from '../../../messages/organic/es.json';
import ptBR from '../../../messages/organic/pt-BR.json';
import { explainPublishFailure, PUBLISH_FAILURE_COPY, readPublishDelivery } from './publishFailure';

describe('explainPublishFailure', () => {
  it.each([
    ['(#10) Application does not have permission for this action', 'instagram'],
    ['(#200) Requires pages_manage_posts permission', 'facebook'],
    ['{"error":{"message":"Permissions error","code":200}}', 'instagram'],
    [
      'PLEASE RECONNECT: this Instagram account is connected with Instagram only; connect it with the Facebook button',
      'instagram',
    ],
  ])('reads %p as a missing Meta permission', (reason, platform) => {
    expect(explainPublishFailure(reason, platform)).toMatchObject({
      kind: 'meta_permission',
      action: 'reconnect_facebook',
    });
  });

  it.each([
    '(#190) Error validating access token: Session has expired',
    'PLEASE RECONNECT: The connection for the selected account expired or was revoked.',
  ])('reads %p as an expired connection', (reason) => {
    expect(explainPublishFailure(reason, 'instagram')).toMatchObject({
      kind: 'connection_expired',
      action: 'reconnect',
    });
  });

  it.each([
    ['Instagram no longer offers this song to this account. Choose another song.', 'music_song'],
    [
      "Instagram no longer offers this Reel's song to this account, so it did not post: choose another song, or remove it, and schedule it again.",
      'music_song',
    ],
    ['Choose an available song on the selected Instagram account.', 'music_song'],
    [
      "Music is off for this brand. A brand editor turns it on in the post's platform options, under Music.",
      'music_off',
    ],
  ])('reads %p as %p and offers no retry shortcut', (reason, kind) => {
    for (const code of [undefined, 'unknown'])
      expect(explainPublishFailure(reason, 'instagram', code)).toEqual({ kind, action: null });
  });

  it('reads a TikTok format refusal and offers no retry shortcut', () => {
    expect(
      explainPublishFailure('TikTok publish failed: file_format_check_failed', 'tiktok'),
    ).toEqual({
      kind: 'tiktok_format',
      action: null,
    });
  });

  it.each([
    'Token is missing w_organization_social: this connection is Ads-only',
    '403 ACCESS_DENIED: the member only has access to the ad account',
  ])('reads %p as a LinkedIn Ads-only connection', (reason) => {
    expect(explainPublishFailure(reason, 'LinkedIn')).toMatchObject({
      kind: 'linkedin_ads_only',
      action: 'integrations',
    });
  });

  it('does not call a bare LinkedIn access_denied Ads-only', () => {
    expect(
      explainPublishFailure(
        '403 ACCESS_DENIED: Not enough permissions to access ugcPosts',
        'linkedin',
      ).kind,
    ).toBe('unknown');
  });

  it('reads an OAuth 190 that names a scope as expired, not as a missing permission', () => {
    expect(
      explainPublishFailure(
        '{"error":{"message":"Error validating access token: pages_manage_posts session invalidated","type":"OAuthException","code":190}}',
        'facebook',
      ),
    ).toMatchObject({ kind: 'connection_expired', action: 'reconnect' });
  });

  it('still reads a reconnect-with-Facebook permission refusal as a permission', () => {
    expect(
      explainPublishFailure(
        'PLEASE RECONNECT: Meta refused publishing to Instagram account 1 for permission — reconnect with the Facebook button and allow publishing',
        'instagram',
      ).kind,
    ).toBe('meta_permission');
  });

  it.each([
    ['(#10) Application does not have permission for this action', 'youtube'],
    ['403 insufficient permission: missing permission video.publish', 'tiktok'],
    ['403 Forbidden: missing permission tweet.write', 'x'],
    ['(#190) Error validating access token: Session has expired', 'youtube'],
    ['access token expired', 'tiktok'],
  ])('keeps Meta readings off %p on %s', (reason, platform) => {
    expect(explainPublishFailure(reason, platform)).toMatchObject({
      kind: 'unknown',
      action: 'support',
    });
  });

  it.each([
    'PLEASE RECONNECT: The connection for the selected account expired or was revoked.',
    'Reconnect TikTok: its connection expired or was revoked.',
  ])("reads the Backend's own reconnect sentence %p as expired on any network", (reason) => {
    expect(explainPublishFailure(reason, 'tiktok')).toMatchObject({
      kind: 'connection_expired',
      action: 'reconnect',
    });
  });

  it.each([
    ['(#4) Application request limit reached', 'instagram'],
    ['429 Too Many Requests', 'linkedin'],
  ])('reads %p as a rate limit with no shortcut', (reason, platform) => {
    expect(explainPublishFailure(reason, platform)).toEqual({ kind: 'rate_limited', action: null });
  });

  // The stream's `failed` event carries the contracts code; it outranks whatever text came along.
  it.each([
    ['token_expired', 'connection_expired', 'reconnect'],
    ['account_missing', 'account_missing', 'integrations'],
    ['account_mismatch', 'account_changed', null],
    ['confirmation_stale', 'review_changed', null],
    ['confirmation_required', 'review_changed', null],
    ['not_approved', 'review_changed', null],
    ['rate_limited', 'rate_limited', null],
    ['media_upload_failed', 'media', null],
    ['media_processing_error', 'media', null],
    ['caption_too_long', 'not_ready', null],
    ['unverified_claims', 'not_ready', null],
    ['credits_exhausted', 'credits', null],
    ['trashed', 'trashed', null],
    ['superseded', 'superseded', null],
  ] as const)('reads code %s as %s', (code, kind, action) => {
    expect(explainPublishFailure('Graph API said something', 'linkedin', code)).toEqual({
      kind,
      action,
    });
  });

  it('falls back to the text for a code that says nothing on its own', () => {
    expect(
      explainPublishFailure(
        '(#200) Requires pages_manage_posts permission',
        'facebook',
        'api_error',
      ),
    ).toMatchObject({ kind: 'meta_permission' });
  });

  it('never carries the platform message into what a customer reads', () => {
    expect(Object.keys(explainPublishFailure('(#200) pages_manage_posts', 'facebook'))).toEqual([
      'kind',
      'action',
    ]);
  });

  it.each([
    ['en', en],
    ['es', es],
    ['pt-BR', ptBR],
  ] as const)('has a reason and a next step for every kind in %s', (_locale, catalog) => {
    for (const [reasonKey, nextKey] of Object.values(PUBLISH_FAILURE_COPY)) {
      expect((catalog as Record<string, string>)[reasonKey]).toBeTruthy();
      expect((catalog as Record<string, string>)[nextKey]).toBeTruthy();
    }
  });

  it('keeps a LinkedIn match to LinkedIn posts', () => {
    expect(explainPublishFailure('ACCESS_DENIED', 'instagram').kind).toBe('unknown');
  });

  it('offers support for an unknown failure', () => {
    expect(explainPublishFailure(`Something odd ${'x'.repeat(300)}`, 'x')).toEqual({
      kind: 'unknown',
      action: 'support',
    });
  });
});

describe('readPublishDelivery', () => {
  it('counts a published row as delivered only with the provider post id', () => {
    expect(readPublishDelivery({ status: 'published', platform_post_id: 'ig-1' })).toEqual({
      state: 'verified',
      postId: 'ig-1',
    });
    expect(readPublishDelivery({ status: 'published', instagram_post_id: 'ig-legacy' })).toEqual({
      state: 'verified',
      postId: 'ig-legacy',
    });
  });

  // The publisher flips the row before the platform call and stamps the id after it returns;
  // TikTok confirms later still. A bare `published` is a claim, not a receipt.
  it.each([null, undefined, '', '  '])('reads published with post id %p as unconfirmed', (id) => {
    expect(readPublishDelivery({ status: 'published', platform_post_id: id })).toEqual({
      state: 'unconfirmed',
    });
  });

  it('keeps a published row free of an old failure', () => {
    expect(
      readPublishDelivery({ status: 'published', platform_post_id: 'p', publishError: '(#200)' })
        .state,
    ).toBe('verified');
  });

  it.each([
    'failed',
    'draft',
    'scheduled',
  ])('reads a stored reason on a %s row as failed', (status) => {
    expect(readPublishDelivery({ status, publishError: ' (#10) nope ' })).toEqual({
      state: 'failed',
      reason: '(#10) nope',
    });
  });

  it('reads a row with no publish trace as none', () => {
    expect(readPublishDelivery({ status: 'draft' })).toEqual({ state: 'none' });
  });
});
