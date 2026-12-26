import { describe, expect, it } from 'bun:test';
import {
  type JainaAccountOption,
  jainaAccountForPlatform,
  jainaAccountOptions,
  jainaTurnAccounts,
} from './accountOptions';

const META: JainaAccountOption = { id: 'act_1', label: 'Marca Uno', platform: 'meta' };
const META_2: JainaAccountOption = { id: 'act_2', label: 'Marca Uno 2', platform: 'meta' };
const GOOGLE: JainaAccountOption = {
  id: '7000001004',
  label: 'Marca Uno 2026',
  platform: 'google_ads',
};
const TIKTOK: JainaAccountOption = {
  id: '7301234567890123456',
  label: 'Marca Uno TikTok',
  platform: 'tiktok_ads',
};
const OPTIONS = [META, META_2, GOOGLE];

const account = (over: {
  externalAccountId: string;
  name: string;
  type: string;
  alias?: string | null;
}) => ({
  integrationAccountId: `ia-${over.externalAccountId}`,
  alias: over.alias ?? null,
  ...over,
});

describe('jainaAccountOptions', () => {
  it("lists the brand's TikTok ad accounts beside Meta and Google", () => {
    const options = jainaAccountOptions('act_1', {
      facebook: {
        accounts: [
          account({ externalAccountId: 'act_1', name: 'Marca Uno', type: 'meta_ad_account' }),
        ],
      },
      googleAds: {
        accounts: [
          account({
            externalAccountId: '700-000-1004',
            name: 'Marca Uno 2026',
            type: 'google_ads_account',
          }),
        ],
      },
      tiktokAds: {
        accounts: [
          account({
            externalAccountId: '7301234567890123456',
            name: 'Marca Uno TikTok',
            type: 'tiktok_advertiser',
          }),
          account({
            externalAccountId: '7301234567890123456',
            name: 'Marca Uno TikTok (again)',
            type: 'tiktok_advertiser',
          }),
        ],
      },
    });
    expect(options.map((option) => [option.platform, option.id])).toEqual([
      ['meta', 'act_1'],
      ['google_ads', '700-000-1004'],
      ['tiktok_ads', '7301234567890123456'],
    ]);
    expect(options[2]?.label).toBe('Marca Uno TikTok');
  });

  it('never offers an organic TikTok profile as an ad account', () => {
    const options = jainaAccountOptions(null, {
      tiktokAds: {
        accounts: [
          account({ externalAccountId: 'creator_1', name: '@marcauno', type: 'tiktok_account' }),
        ],
      },
    });
    expect(options).toEqual([]);
  });
});

describe('jainaTurnAccounts', () => {
  it('keeps the legacy request for one Meta account', () => {
    expect(jainaTurnAccounts(OPTIONS, ['act_1'])).toBeNull();
    expect(jainaTurnAccounts(OPTIONS, [])).toBeNull();
  });

  it("says a Google account's platform even when it is the only one selected", () => {
    expect(jainaTurnAccounts(OPTIONS, ['7000001004'])).toEqual([
      { platform: 'google_ads', accountId: '7000001004' },
    ]);
  });

  it("says a TikTok account's platform even when it is the only one selected", () => {
    expect(jainaTurnAccounts([...OPTIONS, TIKTOK], ['7301234567890123456'])).toEqual([
      { platform: 'tiktok', accountId: '7301234567890123456' },
    ]);
  });

  it('says every platform when more than one account is selected', () => {
    expect(jainaTurnAccounts(OPTIONS, ['act_1', 'act_2'])).toEqual([
      { platform: 'meta', accountId: 'act_1' },
      { platform: 'meta', accountId: 'act_2' },
    ]);
  });
});

describe('jainaAccountForPlatform', () => {
  it("points a Google deep link at the brand's Google account", () => {
    expect(jainaAccountForPlatform(OPTIONS, 'google_ads')).toBe(GOOGLE);
  });

  it("points a TikTok deep link at the brand's TikTok account", () => {
    expect(jainaAccountForPlatform([...OPTIONS, TIKTOK], 'tiktok_ads')).toBe(TIKTOK);
  });

  it('leaves the primary alone for Meta, no platform, or a platform the brand has no account on', () => {
    expect(jainaAccountForPlatform(OPTIONS, 'meta')).toBeNull();
    expect(jainaAccountForPlatform(OPTIONS, null)).toBeNull();
    expect(jainaAccountForPlatform(OPTIONS, 'tiktok_ads')).toBeNull();
    expect(jainaAccountForPlatform([META], 'google_ads')).toBeNull();
  });
});

// PP-DT-C-ad-account-names-indistinguishable: Marca Uno's picker offered "Marca uno (Read-Only)"
// twice and "Marca Uno (Read-Only)" once, with nothing to tell act_7000000000001008,
// act_7000000000001012 and act_7000000000001011 apart.
describe('jainaAccountOptions — accounts that share a name', () => {
  it('tell same-named accounts apart by the end of their id, and leave unique names alone', () => {
    const options = jainaAccountOptions('act_700000000001009', {
      facebook: {
        accounts: [
          account({
            externalAccountId: 'act_700000000001009',
            name: 'Marcauno',
            type: 'meta_ad_account',
          }),
          account({
            externalAccountId: 'act_7000000000001008',
            name: 'Marca uno (Read-Only)',
            type: 'meta_ad_account',
          }),
          account({
            externalAccountId: 'act_7000000000001012',
            name: 'Marca uno (Read-Only)',
            type: 'meta_ad_account',
          }),
          account({
            externalAccountId: 'act_7000000000001011',
            name: 'Marca Uno (Read-Only)',
            type: 'meta_ad_account',
          }),
        ],
      },
    });
    const labels = options.map((option) => option.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain('Marcauno');
    expect(labels).toContain('Marca uno (Read-Only) · …1008');
    expect(labels).toContain('Marca uno (Read-Only) · …1012');
    expect(labels).toContain('Marca Uno (Read-Only) · …1011');
  });
});
