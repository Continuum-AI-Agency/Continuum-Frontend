import { describe, expect, it } from 'bun:test';
import {
  brandMetaConnectionIssue,
  brandMetaReauthNotice,
  type MetaConnectionRow,
  metaReauthDetailOf,
} from './metaConnectionIssue';

const FULL = ['instagram_basic', 'instagram_content_publish', 'pages_read_engagement'];
const VIEWER = 'user-viewer';

const rejected = (id: string, overrides: Partial<MetaConnectionRow> = {}): MetaConnectionRow => ({
  id,
  userId: VIEWER,
  status: 'needs_reauth',
  metadata: {
    meta_auth_mode: 'facebook',
    granted_scopes: FULL,
    reauth: {
      reason: 'token_rejected',
      message: 'Error validating access token: The user has changed their password.',
      code: 190,
      subcode: 460,
      source: 'organic_metrics',
      at: '2026-12-11T09:00:00.000Z',
    },
  },
  ...overrides,
});

const live = (id: string, overrides: Partial<MetaConnectionRow> = {}): MetaConnectionRow => ({
  id,
  userId: VIEWER,
  status: 'active',
  metadata: { meta_auth_mode: 'facebook', granted_scopes: FULL },
  ...overrides,
});

const rows = (...list: MetaConnectionRow[]) => new Map(list.map((row) => [row.id, row]));
const ig = (externalAccountId: string, providerIntegrationId: string) => ({
  externalAccountId,
  providerIntegrationId,
});

describe('metaReauthDetailOf', () => {
  it("reads Meta's message and time from metadata.reauth", () => {
    expect(metaReauthDetailOf(rejected('a').metadata)).toEqual({
      message: 'Error validating access token: The user has changed their password.',
      at: '2026-12-11T09:00:00.000Z',
    });
  });

  it('returns nothing for metadata without a reauth record', () => {
    expect(metaReauthDetailOf({})).toEqual({ message: null, at: null });
    expect(metaReauthDetailOf(null)).toEqual({ message: null, at: null });
    expect(metaReauthDetailOf({ reauth: 'yes' })).toEqual({ message: null, at: null });
    expect(metaReauthDetailOf({ reauth: { message: '   ' } })).toEqual({ message: null, at: null });
  });

  it('shortens a very long message', () => {
    const detail = metaReauthDetailOf({ reauth: { message: 'x'.repeat(600) } });
    expect(detail.message?.length).toBe(280);
    expect(detail.message?.endsWith('…')).toBe(true);
  });
});

describe('brandMetaReauthNotice', () => {
  it("flags an Instagram account reachable only through a rejected login, with Meta's words", () => {
    const notice = brandMetaReauthNotice(
      { facebook: [], instagram: [ig('ig-1', 'conn-a')] },
      rows(rejected('conn-a')),
      VIEWER,
    );
    expect(notice).toEqual({
      message: 'Error validating access token: The user has changed their password.',
      at: '2026-12-11T09:00:00.000Z',
      ownedByViewer: true,
    });
  });

  it('flags a Facebook Page too', () => {
    const notice = brandMetaReauthNotice(
      { facebook: [ig('page-1', 'conn-a')], instagram: [] },
      rows(rejected('conn-a')),
      VIEWER,
    );
    expect(notice?.ownedByViewer).toBe(true);
  });

  it('stays quiet when another live login reaches the same account', () => {
    const notice = brandMetaReauthNotice(
      { facebook: [], instagram: [ig('ig-1', 'conn-dead'), ig('ig-1', 'conn-live')] },
      rows(rejected('conn-dead'), live('conn-live')),
      VIEWER,
    );
    expect(notice).toBeNull();
  });

  it('does not guess when a login row could not be read', () => {
    const notice = brandMetaReauthNotice(
      { facebook: [], instagram: [ig('ig-1', 'conn-missing')] },
      rows(),
      VIEWER,
    );
    expect(notice).toBeNull();
  });

  it("says when the rejected login is a teammate's", () => {
    const notice = brandMetaReauthNotice(
      { facebook: [], instagram: [ig('ig-1', 'conn-a')] },
      rows(rejected('conn-a', { userId: 'teammate' })),
      VIEWER,
    );
    expect(notice?.ownedByViewer).toBe(false);
  });

  it('treats an expired token like a rejected one', () => {
    const notice = brandMetaReauthNotice(
      { facebook: [], instagram: [ig('ig-1', 'conn-a')] },
      rows(rejected('conn-a', { status: 'token_expired', metadata: {} })),
      null,
    );
    expect(notice).toEqual({ message: null, at: null, ownedByViewer: false });
  });

  it('quotes the latest refusal when several logins are dead', () => {
    const older = rejected('conn-a', {
      metadata: { reauth: { message: 'old', at: '2026-12-01T00:00:00.000Z' } },
    });
    const newer = rejected('conn-b', {
      metadata: { reauth: { message: 'new', at: '2026-12-10T00:00:00.000Z' } },
    });
    const notice = brandMetaReauthNotice(
      { facebook: [ig('page-1', 'conn-a')], instagram: [ig('ig-1', 'conn-b')] },
      rows(older, newer),
      VIEWER,
    );
    expect(notice?.message).toBe('new');
  });

  it('prefers a recorded message over a newer refusal without one', () => {
    const withMessage = rejected('conn-a', {
      metadata: { reauth: { message: 'said something', at: '2026-12-01T00:00:00.000Z' } },
    });
    const silent = rejected('conn-b', { metadata: {} });
    const notice = brandMetaReauthNotice(
      { facebook: [ig('page-1', 'conn-b')], instagram: [ig('ig-1', 'conn-a')] },
      rows(withMessage, silent),
      VIEWER,
    );
    expect(notice?.message).toBe('said something');
  });
});

describe('brandMetaConnectionIssue', () => {
  it('returns null for a healthy brand', () => {
    expect(
      brandMetaConnectionIssue(
        { facebook: [ig('page-1', 'conn-a')], instagram: [ig('ig-1', 'conn-a')] },
        rows(live('conn-a')),
        VIEWER,
      ),
    ).toBeNull();
  });

  it('carries the publish problem of a live login', () => {
    const issue = brandMetaConnectionIssue(
      { facebook: [], instagram: [ig('ig-1', 'conn-a')] },
      rows(live('conn-a', { metadata: { meta_auth_mode: 'instagram' } })),
      VIEWER,
    );
    expect(issue).toEqual({ reauth: null, publish: { instagramLogin: true, missingScopes: [] } });
  });

  it('carries the reauth notice for a rejected login', () => {
    const issue = brandMetaConnectionIssue(
      { facebook: [], instagram: [ig('ig-1', 'conn-a')] },
      rows(rejected('conn-a')),
      VIEWER,
    );
    expect(issue?.reauth?.ownedByViewer).toBe(true);
    expect(issue?.publish).toBeNull();
  });
});
