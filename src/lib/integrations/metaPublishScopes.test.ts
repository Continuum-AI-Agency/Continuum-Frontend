import { describe, expect, it } from 'bun:test';
import { brandMetaPublishIssue, metaPublishIssueOf } from './metaPublishScopes';

// developers.facebook.com/docs/instagram-platform/content-publishing, Instagram API with Facebook Login.
const FULL = ['instagram_basic', 'instagram_content_publish', 'pages_read_engagement'];

describe('metaPublishIssueOf', () => {
  it('blocks an Instagram Login connection whatever it was granted', () => {
    expect(metaPublishIssueOf({ meta_auth_mode: 'instagram', granted_scopes: FULL })).toEqual({
      instagramLogin: true,
      missingScopes: [],
    });
  });

  it('blocks a connection the Backend flagged as refused for Instagram', () => {
    expect(metaPublishIssueOf({ publish_blocked: ['instagram'], granted_scopes: FULL })).toEqual({
      instagramLogin: false,
      missingScopes: [],
    });
  });

  it('names each missing Instagram publish permission', () => {
    expect(
      metaPublishIssueOf({
        meta_auth_mode: 'facebook',
        granted_scopes: ['instagram_content_publish', 'pages_manage_posts'],
      }),
    ).toEqual({ instagramLogin: false, missingScopes: ['instagram_basic', 'pages_read_engagement'] });
  });

  it('does not require pages_manage_posts, a Facebook Page permission, for Instagram', () => {
    expect(metaPublishIssueOf({ meta_auth_mode: 'facebook', granted_scopes: FULL })).toBeNull();
    expect(FULL).not.toContain('pages_manage_posts');
  });

  it('passes a full-scope Facebook Login connection', () => {
    expect(metaPublishIssueOf({ meta_auth_mode: 'facebook', granted_scopes: FULL })).toBeNull();
  });

  it('cannot vouch for a connection whose scopes were never read', () => {
    expect(metaPublishIssueOf({})).toEqual({ unverified: true });
    expect(metaPublishIssueOf({ meta_auth_mode: 'facebook' })).toEqual({ unverified: true });
    expect(metaPublishIssueOf(null)).toEqual({ unverified: true });
    expect(metaPublishIssueOf(undefined)).toEqual({ unverified: true });
  });

  it('ignores a Facebook-only refusal', () => {
    expect(metaPublishIssueOf({ publish_blocked: ['facebook'], granted_scopes: FULL })).toBeNull();
  });
});

describe('brandMetaPublishIssue', () => {
  const blocked = { meta_auth_mode: 'instagram' };
  const healthy = { meta_auth_mode: 'facebook', granted_scopes: FULL };

  it('reports an account linked only through blocked connections', () => {
    const issue = brandMetaPublishIssue(
      [{ externalAccountId: 'ig-1', providerIntegrationId: 'conn-ig' }],
      new Map([['conn-ig', blocked]]),
    );
    expect(issue).toEqual({ instagramLogin: true, missingScopes: [] });
  });

  it('stays quiet when another link of the same account can publish', () => {
    const issue = brandMetaPublishIssue(
      [
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-ig' },
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-fb' },
      ],
      new Map<string, unknown>([
        ['conn-ig', blocked],
        ['conn-fb', healthy],
      ]),
    );
    expect(issue).toBeNull();
  });

  it('reports a second account even when the first publishes', () => {
    const issue = brandMetaPublishIssue(
      [
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-fb' },
        { externalAccountId: 'ig-2', providerIntegrationId: 'conn-partial' },
      ],
      new Map<string, unknown>([
        ['conn-fb', healthy],
        ['conn-partial', { granted_scopes: ['instagram_basic', 'instagram_content_publish'] }],
      ]),
    );
    expect(issue).toEqual({ instagramLogin: false, missingScopes: ['pages_read_engagement'] });
  });

  it('does not clear an account whose only link has no metadata row', () => {
    const issue = brandMetaPublishIssue(
      [{ externalAccountId: 'ig-1', providerIntegrationId: 'conn-gone' }],
      new Map(),
    );
    expect(issue).toEqual({ unverified: true });
  });

  it('asks to verify when an account mixes blocked and unchecked links', () => {
    const issue = brandMetaPublishIssue(
      [
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-ig' },
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-old' },
      ],
      new Map<string, unknown>([
        ['conn-ig', blocked],
        ['conn-old', {}],
      ]),
    );
    expect(issue).toEqual({ unverified: true });
  });

  it('clears an account when any link is verified, even beside an unchecked one', () => {
    const issue = brandMetaPublishIssue(
      [
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-old' },
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-fb' },
      ],
      new Map<string, unknown>([
        ['conn-old', {}],
        ['conn-fb', healthy],
      ]),
    );
    expect(issue).toBeNull();
  });

  it('reports a blocked account over an unchecked one', () => {
    const issue = brandMetaPublishIssue(
      [
        { externalAccountId: 'ig-1', providerIntegrationId: 'conn-old' },
        { externalAccountId: 'ig-2', providerIntegrationId: 'conn-ig' },
      ],
      new Map<string, unknown>([
        ['conn-old', {}],
        ['conn-ig', blocked],
      ]),
    );
    expect(issue).toEqual({ instagramLogin: true, missingScopes: [] });
  });

  it('reports nothing for a brand with no Instagram link', () => {
    expect(brandMetaPublishIssue([], new Map())).toBeNull();
  });
});
