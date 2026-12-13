import { describe, expect, it } from 'bun:test';
import type { SelectableAsset, SelectableAssetsResponse } from '@/lib/schemas/integrations';
import type { BrandIntegrationSummary } from './brandProfile';
import {
  getMetaSelectableAdAccountBundles,
  getSelectableAssetsFlatList,
  mergeSelectableAssetsWithBrandSummary,
} from './selectableAssets';

function metaAdAccount(overrides: Partial<SelectableAsset>): SelectableAsset {
  return {
    asset_pk: '00000000-0000-0000-0000-000000000000',
    integration_account_id: '00000000-0000-0000-0000-000000000000',
    external_id: 'act_123',
    type: 'meta_ad_account',
    name: 'Shared Ad Account',
    business_id: 'biz-1',
    ad_account_id: '123',
    role: null,
    also_accessible_via: null,
    ...overrides,
  };
}

function responseWith(assets: SelectableAsset[]): SelectableAssetsResponse {
  return { synced_at: null, stale: false, assets, providers: {} };
}

describe('getMetaSelectableAdAccountBundles cross-login dedup (#155)', () => {
  it('collapses one ad account reached via two logins into a single bundle, keeping the highest-privilege row', () => {
    // Same ad_account_id, different local ids (two Meta logins) + different roles.
    const advertiserRow = metaAdAccount({
      asset_pk: '11111111-1111-1111-1111-111111111111',
      integration_account_id: '11111111-1111-1111-1111-111111111111',
      role: 'advertiser',
    });
    const analystRow = metaAdAccount({
      asset_pk: '22222222-2222-2222-2222-222222222222',
      integration_account_id: '22222222-2222-2222-2222-222222222222',
      role: 'analyst',
    });

    const bundles = getMetaSelectableAdAccountBundles(responseWith([analystRow, advertiserRow]));

    expect(bundles).not.toBeNull();
    // Exactly one ad-account bundle for the shared id — not two duplicate rows.
    expect(bundles!.ad_accounts).toHaveLength(1);
    const bundle = bundles!.ad_accounts[0];
    expect(bundle.ad_account_id).toBe('123');
    // The advertiser login wins over the analyst login regardless of input order.
    expect(bundle.ad_account?.role).toBe('advertiser');
    expect(bundle.ad_account?.integration_account_id).toBe('11111111-1111-1111-1111-111111111111');
  });

  it('keeps distinct ad accounts as separate bundles', () => {
    const first = metaAdAccount({
      asset_pk: '11111111-1111-1111-1111-111111111111',
      integration_account_id: '11111111-1111-1111-1111-111111111111',
      external_id: 'act_123',
      ad_account_id: '123',
      role: 'advertiser',
    });
    const second = metaAdAccount({
      asset_pk: '22222222-2222-2222-2222-222222222222',
      integration_account_id: '22222222-2222-2222-2222-222222222222',
      external_id: 'act_999',
      ad_account_id: '999',
      role: 'analyst',
    });

    const bundles = getMetaSelectableAdAccountBundles(responseWith([first, second]));
    expect(bundles!.ad_accounts.map((b) => b.ad_account_id).sort()).toEqual(['123', '999']);
  });
});

function instagram(overrides: Partial<SelectableAsset>): SelectableAsset {
  return metaAdAccount({
    type: 'meta_instagram_account',
    external_id: '17841400000000077',
    name: 'accesorios_nat77',
    business_id: null,
    ad_account_id: null,
    ...overrides,
  });
}

describe('one external account reached through two logins', () => {
  it('lists a standalone Instagram account once and keeps the logins it carried', () => {
    const kept = instagram({
      asset_pk: '11111111-1111-1111-1111-111111111111',
      integration_account_id: '11111111-1111-1111-1111-111111111111',
      also_accessible_via: [
        { integration_id: 'login-b', integration_account_id: 'acct-b', role: null },
      ],
    });
    const dropped = instagram({
      asset_pk: '22222222-2222-2222-2222-222222222222',
      integration_account_id: '22222222-2222-2222-2222-222222222222',
      also_accessible_via: [
        { integration_id: 'login-c', integration_account_id: 'acct-c', role: null },
        { integration_id: 'login-b', integration_account_id: 'acct-b', role: null },
      ],
    });

    const bundles = getMetaSelectableAdAccountBundles(responseWith([kept, dropped]));

    expect(bundles!.assets_without_ad_account).toHaveLength(1);
    const [only] = bundles!.assets_without_ad_account;
    expect(only.integration_account_id).toBe('11111111-1111-1111-1111-111111111111');
    expect(only.also_accessible_via?.map((access) => access.integration_account_id)).toEqual([
      'acct-b',
      'acct-c',
    ]);
    expect(kept.also_accessible_via).toHaveLength(1);
  });

  it('lists an Instagram account once when one login has it under an ad account and the other standalone', () => {
    const underAdAccount = instagram({
      asset_pk: '11111111-1111-1111-1111-111111111111',
      integration_account_id: '11111111-1111-1111-1111-111111111111',
      ad_account_id: '123',
    });
    const standalone = instagram({
      asset_pk: '22222222-2222-2222-2222-222222222222',
      integration_account_id: '22222222-2222-2222-2222-222222222222',
    });

    const bundles = getMetaSelectableAdAccountBundles(responseWith([underAdAccount, standalone]));
    const listed = [
      ...bundles!.ad_accounts.flatMap((bundle) => bundle.assets),
      ...bundles!.assets_without_ad_account,
    ];
    expect(listed).toHaveLength(1);
  });

  it("does not re-add a brand-linked row that is already another row's alternate login", () => {
    const collapsed = instagram({
      asset_pk: '11111111-1111-1111-1111-111111111111',
      integration_account_id: '11111111-1111-1111-1111-111111111111',
      also_accessible_via: [
        {
          integration_id: 'login-old',
          integration_account_id: '22222222-2222-2222-2222-222222222222',
          role: null,
        },
      ],
    });
    const summary = {
      instagram: {
        accounts: [
          {
            assignmentId: 'assign-1',
            integrationAccountId: '22222222-2222-2222-2222-222222222222',
            alias: null,
            name: 'accesorios_nat77',
            externalAccountId: '17841400000000077',
            status: 'active',
            linkedAt: null,
            providerIntegrationId: 'login-old',
            type: 'meta_instagram_account',
            settings: null,
            ownerUserId: 'user-naty',
          },
        ],
      },
    } as unknown as BrandIntegrationSummary;

    const merged = mergeSelectableAssetsWithBrandSummary(responseWith([collapsed]), summary);

    expect(getSelectableAssetsFlatList(merged)).toHaveLength(1);
  });
});
