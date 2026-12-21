import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { organicAccountScopeSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { type PublishAccount, publishAccountsKey } from '@/lib/organic/publishTargets';
import {
  accountScopeLabel,
  accountScopeStorageKey,
  buildAccountScopeRequest,
  destinationIssue,
  readStoredAccountScope,
  resetAccountScopeStore,
  resolveContextAccounts,
  resolveDestination,
  resolveDestinations,
  saveAccountScope,
  seedContextAccounts,
  useOrganicAccountScope,
} from './useOrganicAccountScope';

const account = (
  id: string,
  platform: PublishAccount['platform'],
  handle: string | null,
  overrides: Partial<PublishAccount> = {},
): PublishAccount => ({
  id,
  platform,
  handle,
  displayName: handle ? handle.toUpperCase() : 'Acme Page',
  avatarUrl: null,
  needsReauth: false,
  isDefault: false,
  ...overrides,
});

const igMain = account('ig-main', 'instagram', 'acme', { isDefault: true });
const igAlt = account('ig-alt', 'instagram', 'acme.alt', {
  aliases: [{ id: 'ig-alt-twin', needsReauth: false }],
});
const fbPage = account('fb-page', 'facebook', null);
const ttExpired = account('tt-1', 'tiktok', 'acme.tt', { needsReauth: true });
const ACCOUNTS = [igMain, igAlt, fbPage, ttExpired];

beforeEach(() => {
  window.localStorage.clear();
  resetAccountScopeStore();
});
afterEach(cleanup);

describe('resolveDestination', () => {
  it('resolves an exact id, or a twin of it, on the same network to a ready handle', () => {
    expect(resolveDestination(ACCOUNTS, 'instagram', 'ig-alt')).toMatchObject({
      status: 'ready',
      label: '@acme.alt',
    });
    expect(resolveDestination(ACCOUNTS, 'instagram', 'ig-alt-twin')).toMatchObject({
      status: 'ready',
      account: { id: 'ig-alt' },
    });
    expect(resolveDestination(ACCOUNTS, 'facebook', 'fb-page')).toMatchObject({
      status: 'ready',
      label: 'Acme Page',
    });
  });

  it('never accepts an id from another network or brand', () => {
    expect(resolveDestination(ACCOUNTS, 'facebook', 'ig-main').status).toBe('not_reviewed');
    expect(resolveDestination(ACCOUNTS, 'instagram', 'other-brand-ig').status).toBe('not_reviewed');
  });

  it('names an unchosen network ambiguous with several accounts, missing with one', () => {
    expect(resolveDestination(ACCOUNTS, 'instagram', null)).toEqual({
      platform: 'instagram',
      status: 'ambiguous',
      candidates: 2,
    });
    expect(resolveDestination(ACCOUNTS, 'facebook', undefined).status).toBe('missing');
  });

  it('flags an account that needs reconnecting', () => {
    expect(resolveDestination(ACCOUNTS, 'tiktok', 'tt-1').status).toBe('reconnect');
  });
});

describe('destinationIssue', () => {
  it('is missing when nothing is chosen, null when everything is ready', () => {
    expect(destinationIssue([])).toBe('missing');
    expect(destinationIssue(resolveDestinations(ACCOUNTS, { instagram: 'ig-main' }))).toBeNull();
  });

  it('reports the most serious reason first', () => {
    const rows = resolveDestinations(ACCOUNTS, {
      instagram: 'gone',
      tiktok: 'tt-1',
    });
    expect(destinationIssue(rows)).toBe('reconnect');
  });
});

describe('buildAccountScopeRequest', () => {
  it('keeps a research account and a different posting account on the same network apart', () => {
    const request = buildAccountScopeRequest(
      resolveContextAccounts(ACCOUNTS, { instagram: 'ig-alt' }),
      resolveDestinations(ACCOUNTS, { instagram: 'ig-main' }),
    );
    expect(request).toEqual({
      platformAccountIds: { instagram: 'ig-alt' },
      postingAccountIds: { instagram: 'ig-main' },
      accountLabels: { 'ig-alt': '@acme.alt · Instagram', 'ig-main': '@acme · Instagram' },
    });
    expect(organicAccountScopeSchema.safeParse(request).success).toBe(true);
  });

  it('sends {} for no destination and never sends one that is not ready', () => {
    const request = buildAccountScopeRequest(
      [],
      resolveDestinations(ACCOUNTS, { instagram: 'gone', tiktok: 'tt-1' }),
    );
    expect(request.postingAccountIds).toEqual({});
    expect(request.platformAccountIds).toEqual({});
  });

  it('sends the canonical id when a twin was stored', () => {
    const request = buildAccountScopeRequest(
      [],
      resolveDestinations(ACCOUNTS, { instagram: 'ig-alt-twin' }),
    );
    expect(request.postingAccountIds).toEqual({ instagram: 'ig-alt' });
  });
});

describe('accountScopeLabel', () => {
  it('is one line the contract accepts', () => {
    expect(accountScopeLabel('instagram', 'Acme\nShop\u0085')).toBe('Acme Shop · Instagram');
    expect(accountScopeLabel('facebook', 'x'.repeat(200)).length).toBeLessThanOrEqual(80);
  });
});

describe('seedContextAccounts', () => {
  it('uses what the page resolved, else each network’s usable default, never an expired one', () => {
    expect(seedContextAccounts(ACCOUNTS, { instagram: 'ig-alt', facebook: 'not-ours' })).toEqual({
      instagram: 'ig-alt',
      facebook: 'fb-page',
    });
  });
});

describe('stored scope', () => {
  it('ignores a malformed entry instead of trusting it', () => {
    window.localStorage.setItem(accountScopeStorageKey('brand-a'), '{"postingAccountIds":5}');
    expect(readStoredAccountScope('brand-a')).toBeNull();
  });

  it('keeps each brand’s choice to itself', () => {
    saveAccountScope('brand-a', {
      platformAccountIds: {},
      postingAccountIds: { instagram: 'ig-main' },
    });
    expect(readStoredAccountScope('brand-b')).toBeNull();
    expect(readStoredAccountScope('brand-a')?.postingAccountIds).toEqual({ instagram: 'ig-main' });
  });
});

describe('useOrganicAccountScope', () => {
  const setup = (accountsByBrand: Record<string, PublishAccount[]>) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    for (const [brandId, accounts] of Object.entries(accountsByBrand)) {
      client.setQueryData(publishAccountsKey(brandId), { accounts });
    }
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    return wrapper;
  };
  const PAGE = { instagram: 'ig-main' };

  it('starts with context seeded and no destination, so nothing can be placed yet', () => {
    const { result } = renderHook(() => useOrganicAccountScope('brand-a', PAGE), {
      wrapper: setup({ 'brand-a': ACCOUNTS }),
    });
    expect(result.current.request.platformAccountIds).toEqual({
      instagram: 'ig-main',
      facebook: 'fb-page',
    });
    expect(result.current.request.postingAccountIds).toEqual({});
    expect(result.current.issue).toBe('missing');
    expect(result.current.platforms).toEqual(['instagram', 'facebook', 'tiktok']);
  });

  it('changing context never moves a destination, and the reverse', () => {
    const { result } = renderHook(() => useOrganicAccountScope('brand-a', PAGE), {
      wrapper: setup({ 'brand-a': ACCOUNTS }),
    });
    act(() => result.current.setDestination('instagram', 'ig-main'));
    act(() => result.current.setContextAccount('instagram', 'ig-alt'));
    expect(result.current.request.postingAccountIds).toEqual({ instagram: 'ig-main' });
    expect(result.current.request.platformAccountIds.instagram).toBe('ig-alt');
    act(() => result.current.setDestination('instagram', null));
    expect(result.current.request.platformAccountIds.instagram).toBe('ig-alt');
    expect(result.current.issue).toBe('missing');
  });

  it('reads each brand’s own choice on a brand switch and never carries ids across', () => {
    const otherBrandIg = account('ig-b', 'instagram', 'bravo');
    const wrapper = setup({ 'brand-a': ACCOUNTS, 'brand-b': [otherBrandIg] });
    const { result, rerender } = renderHook(
      ({ brandId }: { brandId: string }) => useOrganicAccountScope(brandId, {}),
      { wrapper, initialProps: { brandId: 'brand-a' } },
    );
    act(() => result.current.setDestination('instagram', 'ig-main'));
    rerender({ brandId: 'brand-b' });
    expect(result.current.request.postingAccountIds).toEqual({});
    act(() => result.current.setDestination('instagram', 'ig-b'));
    rerender({ brandId: 'brand-a' });
    expect(result.current.request.postingAccountIds).toEqual({ instagram: 'ig-main' });
  });

  it('a stored id the brand no longer has blocks instead of posting somewhere else', () => {
    saveAccountScope('brand-a', {
      platformAccountIds: {},
      postingAccountIds: { instagram: 'removed-account' },
    });
    const { result } = renderHook(() => useOrganicAccountScope('brand-a', PAGE), {
      wrapper: setup({ 'brand-a': ACCOUNTS }),
    });
    expect(result.current.issue).toBe('not_reviewed');
    expect(result.current.request.postingAccountIds).toEqual({});
  });
});
