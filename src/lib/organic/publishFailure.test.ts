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

  it('reads a LinkedIn Ads-only connection', () => {
    expect(
      explainPublishFailure('403 ACCESS_DENIED: Not enough permissions to access ugcPosts', 'LinkedIn'),
    ).toMatchObject({ kind: 'linkedin_ads_only', action: 'integrations' });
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
