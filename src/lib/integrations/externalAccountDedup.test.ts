import { describe, expect, it } from 'bun:test';
import type { UserIntegrationAssetRow } from '@/lib/api/integrations';
import {
  alternateAccessOf,
  collapseByExternalAccount,
  collapseUserIntegrationAssets,
  externalAccountKey,
} from './externalAccountDedup';

const row = (overrides: Partial<UserIntegrationAssetRow>): UserIntegrationAssetRow => ({
  id: 'row',
  integration_id: 'login',
  type: 'meta_instagram_account',
  name: 'accesorios_nat77',
  status: 'active',
  external_account_id: '17841400000000001',
  ad_account_id: null,
  role: null,
  login_status: 'active',
  login_connected_at: '2026-10-01T00:00:00.000Z',
  ...overrides,
});

// Naty Axesorios: two live Meta logins, both synced the same Instagram account.
const OLD_LOGIN = row({ id: 'ig-old', integration_id: 'login-old' });
const NEW_LOGIN = row({
  id: 'ig-new',
  integration_id: 'login-new',
  login_connected_at: '2026-12-01T00:00:00.000Z',
});

describe('externalAccountKey', () => {
  it('needs both a type and an external id', () => {
    expect(externalAccountKey('meta_page', '1')).toBe('meta_page:1');
    expect(externalAccountKey(null, '1')).toBeNull();
    expect(externalAccountKey('meta_page', null)).toBeNull();
  });
});

describe('collapseUserIntegrationAssets', () => {
  it('lists an account reached through two live logins once, through the newest login', () => {
    const collapsed = collapseUserIntegrationAssets([OLD_LOGIN, NEW_LOGIN]);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0].primary.id).toBe('ig-new');
    expect(collapsed[0].members.map((member) => member.id)).toEqual(['ig-new', 'ig-old']);
  });

  it('prefers a live login over a newer one Meta stopped accepting', () => {
    const deadNewest = row({
      id: 'ig-dead',
      integration_id: 'login-dead',
      login_status: 'needs_reauth',
      login_connected_at: '2026-12-10T00:00:00.000Z',
    });
    for (const status of ['expired', 'error', 'revoked', 'disconnected', 'token_expired']) {
      const collapsed = collapseUserIntegrationAssets([
        { ...deadNewest, login_status: status },
        OLD_LOGIN,
      ]);
      expect(collapsed[0].primary.id).toBe('ig-old');
    }
    expect(collapseUserIntegrationAssets([deadNewest, OLD_LOGIN])[0].primary.id).toBe('ig-old');
  });

  it('keeps the row already linked to the brand when its login is live', () => {
    const collapsed = collapseUserIntegrationAssets([OLD_LOGIN, NEW_LOGIN], new Set(['ig-old']));
    expect(collapsed[0].primary.id).toBe('ig-old');
  });

  it('moves off a linked row whose login is dead', () => {
    const deadLinked = { ...OLD_LOGIN, login_status: 'needs_reauth' };
    const collapsed = collapseUserIntegrationAssets([deadLinked, NEW_LOGIN], new Set(['ig-old']));
    expect(collapsed[0].primary.id).toBe('ig-new');
  });

  it('falls back to the linked row when every login is dead', () => {
    const collapsed = collapseUserIntegrationAssets(
      [
        { ...OLD_LOGIN, login_status: 'needs_reauth' },
        { ...NEW_LOGIN, login_status: 'needs_reauth' },
      ],
      new Set(['ig-old']),
    );
    expect(collapsed[0].primary.id).toBe('ig-old');
  });

  it('keeps distinct accounts and different types apart', () => {
    const page = row({ id: 'page', type: 'meta_page', external_account_id: '17841400000000001' });
    const otherIg = row({ id: 'ig-2', external_account_id: '17841400000000002' });
    const collapsed = collapseUserIntegrationAssets([OLD_LOGIN, page, otherIg]);
    expect(collapsed.map((group) => group.primary.id)).toEqual(['ig-old', 'page', 'ig-2']);
  });

  it('never merges rows it cannot match', () => {
    const a = row({ id: 'a', external_account_id: null });
    const b = row({ id: 'b', external_account_id: null });
    expect(collapseUserIntegrationAssets([a, b])).toHaveLength(2);
  });

  it('leaves Meta ad accounts to the privilege rule (#155)', () => {
    const adOld = row({ id: 'ad-old', type: 'meta_ad_account', external_account_id: 'act_1' });
    const adNew = row({
      id: 'ad-new',
      type: 'meta_ad_account',
      external_account_id: 'act_1',
      login_connected_at: '2026-12-01T00:00:00.000Z',
    });
    expect(collapseUserIntegrationAssets([adOld, adNew])).toHaveLength(2);
  });

  it('treats a row without login fields (an older cached payload) as live', () => {
    const legacyA = row({ id: 'a', login_status: undefined, login_connected_at: undefined });
    const legacyB = row({ id: 'b', login_status: undefined, login_connected_at: undefined });
    const collapsed = collapseUserIntegrationAssets([legacyA, legacyB]);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0].primary.id).toBe('a');
  });
});

describe('alternateAccessOf', () => {
  it('records the other logins in the also_accessible_via shape', () => {
    const [collapsed] = collapseUserIntegrationAssets([OLD_LOGIN, NEW_LOGIN]);
    expect(alternateAccessOf(collapsed)).toEqual([
      { integration_id: 'login-old', integration_account_id: 'ig-old', role: null },
    ]);
  });
});

describe('collapseByExternalAccount', () => {
  it('keeps first-seen order of groups', () => {
    const rows = [
      { id: '1', k: 'x' },
      { id: '2', k: 'y' },
      { id: '3', k: 'x' },
    ];
    const collapsed = collapseByExternalAccount(rows, (r) => ({
      id: r.id,
      type: 't',
      externalId: r.k,
      loginStatus: null,
      loginConnectedAt: null,
    }));
    expect(collapsed.map((group) => group.members.map((m) => m.id))).toEqual([['1', '3'], ['2']]);
  });
});
