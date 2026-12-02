import { describe, expect, it } from 'bun:test';
import { brandMetaPublishIssue, metaPublishIssueOf } from './metaPublishScopes';

const FULL = ['instagram_content_publish', 'pages_read_engagement', 'pages_manage_posts'];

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

  it('names a missing pages_read_engagement', () => {
    expect(
      metaPublishIssueOf({
        meta_auth_mode: 'facebook',
        granted_scopes: ['instagram_content_publish', 'pages_manage_posts'],
      }),
    ).toEqual({ instagramLogin: false, missingScopes: ['pages_read_engagement'] });
  });

  it('passes a full-scope Facebook Login connection', () => {
    expect(metaPublishIssueOf({ meta_auth_mode: 'facebook', granted_scopes: FULL })).toBeNull();
  });

  it('passes a connection whose scopes were never read', () => {
    expect(metaPublishIssueOf({})).toBeNull();
    expect(metaPublishIssueOf(null)).toBeNull();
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
        ['conn-partial', { granted_scopes: ['instagram_content_publish', 'pages_manage_posts'] }],
      ]),
    );
    expect(issue).toEqual({ instagramLogin: false, missingScopes: ['pages_read_engagement'] });
  });

  it('reports nothing for a brand with no Instagram link', () => {
    expect(brandMetaPublishIssue([], new Map())).toBeNull();
  });
});
