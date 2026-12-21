import { describe, expect, it } from 'bun:test';
import { resolveInitialMetaAdAccountId } from './accountId';

describe('resolveInitialMetaAdAccountId', () => {
  it('opens on the first brand-assigned Meta account', () => {
    expect(
      resolveInitialMetaAdAccountId([
        { accountId: 'act_000000000000000', platform: 'meta_ads' },
        { accountId: 'act_111111111111111', platform: 'meta_ads' },
      ]),
    ).toBe('act_000000000000000');
  });

  it('skips non-Meta assignments ahead of the first Meta one', () => {
    expect(
      resolveInitialMetaAdAccountId([
        { accountId: 'google-customer-1', platform: 'google_ads' },
        { accountId: '123', platform: 'meta_ads' },
      ]),
    ).toBe('123');
  });

  it('seeds nothing when no account is assigned or the lookup failed', () => {
    expect(resolveInitialMetaAdAccountId([])).toBeNull();
  });

  it('never binds Meta-only Jaina to a Google Ads assignment', () => {
    expect(
      resolveInitialMetaAdAccountId([{ accountId: 'google-customer-1', platform: 'google_ads' }]),
    ).toBeNull();
  });
});
