import { describe, expect, it } from 'bun:test';
import { explainPublishFailure } from './publishFailure';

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
      kind: 'meta_token_expired',
      action: 'reconnect',
    });
  });

  it('reads a TikTok format refusal and offers no retry shortcut', () => {
    expect(explainPublishFailure('TikTok publish failed: file_format_check_failed', 'tiktok')).toEqual({
      kind: 'tiktok_format',
      action: null,
      raw: 'TikTok publish failed: file_format_check_failed',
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
      explainPublishFailure('403 ACCESS_DENIED: Not enough permissions to access ugcPosts', 'linkedin')
        .kind,
    ).toBe('unknown');
  });

  it('reads an OAuth 190 that names a scope as expired, not as a missing permission', () => {
    expect(
      explainPublishFailure(
        '{"error":{"message":"Error validating access token: pages_manage_posts session invalidated","type":"OAuthException","code":190}}',
        'facebook',
      ),
    ).toMatchObject({ kind: 'meta_token_expired', action: 'reconnect' });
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

  it('keeps a LinkedIn match to LinkedIn posts', () => {
    expect(explainPublishFailure('ACCESS_DENIED', 'instagram').kind).toBe('unknown');
  });

  it('shows an unknown message raw, truncated, with support', () => {
    const reason = `Something odd ${'x'.repeat(300)}`;
    const failure = explainPublishFailure(reason, 'x');
    expect(failure.kind).toBe('unknown');
    expect(failure.action).toBe('support');
    expect(failure.raw.length).toBe(200);
    expect(failure.raw.endsWith('…')).toBe(true);
  });
});
