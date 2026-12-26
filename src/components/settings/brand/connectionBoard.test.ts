import { describe, expect, it } from 'bun:test';
import type { LiveConnectionLight } from '@continuum/contracts';
import type {
  BrandIntegrationAccountSummary,
  BrandIntegrationSummary,
} from '@/lib/integrations/brandProfile';
import {
  boardCounts,
  buildConnectionBoard,
  CORE_ROWS,
  listedAccounts,
  pickerPlatform,
} from './connectionBoard';

const account = (
  id: string,
  type: string,
  over: Partial<BrandIntegrationAccountSummary> = {},
): BrandIntegrationAccountSummary => ({
  assignmentId: `as-${id}`,
  integrationAccountId: id,
  name: `Account ${id}`,
  alias: null,
  externalAccountId: id,
  status: 'active',
  linkedAt: '2026-01-01T00:00:00.000Z',
  providerIntegrationId: 'conn-1',
  type,
  settings: null,
  ownerUserId: 'me',
  ...over,
});

const light = (platform: string, status: LiveConnectionLight['status']): LiveConnectionLight => ({
  platform,
  label: { es: platform, en: platform },
  status,
  color: status === 'connected' ? 'green' : status === 'token_expired' ? 'yellow' : 'red',
  reconnect: null,
});

const row = (rows: ReturnType<typeof buildConnectionBoard>, id: string) => {
  const found = rows.find((r) => r.id === id);
  if (!found) throw new Error(`no row ${id}`);
  return found;
};

describe('buildConnectionBoard', () => {
  it('always lists the core platforms in order, each with a connect fix when nothing is linked', () => {
    const rows = buildConnectionBoard({ summary: null, currentUserId: 'me', salesSources: [] });
    expect(rows.map((r) => r.id)).toEqual([...CORE_ROWS]);
    for (const r of rows.filter((r) => r.id !== 'crm')) {
      expect(r).toMatchObject({ status: 'off', problem: 'not_linked', fix: 'connect' });
    }
    expect(row(rows, 'crm')).toMatchObject({ status: 'off', problem: 'crm_none', fix: 'crm_setup' });
  });

  it('splits Meta ad accounts from Facebook pages and merges TikTok advertisers into TikTok', () => {
    const summary = {
      facebook: {
        accounts: [account('ad1', 'meta_ad_account'), account('pg1', 'facebook_page')],
      },
      tiktokAds: { accounts: [account('tt1', 'tiktok_advertiser')] },
    } as unknown as BrandIntegrationSummary;
    const rows = buildConnectionBoard({ summary, currentUserId: 'me' });
    expect(row(rows, 'metaAds').accounts.map((a) => a.id)).toEqual(['ad1']);
    expect(row(rows, 'facebookPage').accounts.map((a) => a.id)).toEqual(['pg1']);
    expect(row(rows, 'tiktok').accounts).toEqual([
      expect.objectContaining({ id: 'tt1', isAds: true }),
    ]);
    expect(row(rows, 'metaAds')).toMatchObject({ status: 'connected', problem: null, fix: null });
  });

  it('flags an expired permission from the health light with a reconnect', () => {
    const summary = {
      instagram: { accounts: [account('ig1', 'instagram_business_account')] },
    } as unknown as BrandIntegrationSummary;
    const rows = buildConnectionBoard({
      summary,
      currentUserId: 'me',
      lights: [light('instagram', 'token_expired')],
    });
    expect(row(rows, 'instagram')).toMatchObject({
      status: 'attention',
      problem: 'token_expired',
      fix: 'reconnect',
    });
  });

  it('flags a broken account by its stored status or by the caller’s dead connection', () => {
    const summary = {
      googleAds: {
        accounts: [
          account('g1', 'ads_customer', { status: 'disabled' }),
          account('g2', 'ads_customer', { providerIntegrationId: 'conn-dead' }),
          account('g3', 'ads_customer'),
        ],
      },
    } as unknown as BrandIntegrationSummary;
    const rows = buildConnectionBoard({
      summary,
      currentUserId: 'me',
      ownedConnections: [{ id: 'conn-dead', status: 'expired' }],
    });
    expect(row(rows, 'googleAds')).toMatchObject({
      status: 'attention',
      problem: 'account_broken',
      brokenCount: 2,
      fix: 'reconnect',
    });
  });

  it('reads the newest sync time, falls back to the link date, and names a teammate’s link', () => {
    const summary = {
      googleAnalytics: {
        accounts: [
          account('ga1', 'ga4_property'),
          account('ga2', 'ga4_property', {
            ownerUserId: 'mate',
            linkedAt: '2026-02-01T00:00:00.000Z',
          }),
        ],
      },
    } as unknown as BrandIntegrationSummary;
    const withTimes = buildConnectionBoard({
      summary,
      currentUserId: 'me',
      syncTimes: { ga1: '2026-03-01T00:00:00.000Z' },
    });
    const ga = row(withTimes, 'googleAnalytics');
    expect(ga.lastSyncAt).toBe('2026-03-01T00:00:00.000Z');
    expect(ga.linkedAt).toBe('2026-02-01T00:00:00.000Z');
    expect(ga.accounts.map((a) => a.viaUserId)).toEqual([null, 'mate']);
    expect(row(buildConnectionBoard({ summary, currentUserId: 'me' }), 'googleAnalytics').lastSyncAt).toBeNull();
  });

  it('judges the sales sources: loading, unreadable, paused, silent, receiving', () => {
    const base = { summary: null, currentUserId: 'me' };
    const src = (over: Partial<{ enabled: boolean; lastReceivedAt: string | null }>) => ({
      id: 's1',
      name: 'Sheet',
      enabled: true,
      lastReceivedAt: null,
      ...over,
    });
    expect(row(buildConnectionBoard(base), 'crm')).toMatchObject({ status: 'loading', fix: null });
    expect(row(buildConnectionBoard({ ...base, salesSources: null }), 'crm')).toMatchObject({
      problem: 'crm_unreadable',
      fix: 'crm_review',
    });
    expect(
      row(buildConnectionBoard({ ...base, salesSources: [src({ enabled: false })] }), 'crm'),
    ).toMatchObject({ status: 'attention', problem: 'crm_paused' });
    expect(row(buildConnectionBoard({ ...base, salesSources: [src({})] }), 'crm')).toMatchObject({
      status: 'attention',
      problem: 'crm_silent',
    });
    expect(
      row(
        buildConnectionBoard({
          ...base,
          salesSources: [src({ lastReceivedAt: '2026-04-01T00:00:00.000Z' })],
        }),
        'crm',
      ),
    ).toMatchObject({ status: 'connected', lastSyncAt: '2026-04-01T00:00:00.000Z', problem: null });
  });

  it('keeps every account of a platform, and folds a long list with the broken ones first', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `g${i}`);
    const summary = {
      googleAds: {
        accounts: ids.map((id) =>
          account(id, 'ads_customer', id === 'g11' ? { status: 'disabled' } : {}),
        ),
      },
    } as unknown as BrandIntegrationSummary;
    const { accounts } = row(buildConnectionBoard({ summary, currentUserId: 'me' }), 'googleAds');
    expect(accounts).toHaveLength(12);
    expect(accounts[0].externalId).toBe('g0');
    expect(listedAccounts(accounts, false, 5).map((a) => a.id)).toEqual([
      'g11',
      'g0',
      'g1',
      'g2',
      'g3',
    ]);
    expect(listedAccounts(accounts, true, 5)).toHaveLength(12);
  });

  it('opens the account picker on the platform of the row', () => {
    expect(pickerPlatform('metaAds')).toBe('facebook');
    expect(pickerPlatform('facebookPage')).toBe('facebook');
    expect(pickerPlatform('googleAds')).toBe('googleAds');
    expect(pickerPlatform('crm')).toBeNull();
  });

  it('adds a further platform only when the brand has an account on it, and counts states', () => {
    const summary = {
      youtube: { accounts: [account('yt1', 'youtube_channel')] },
    } as unknown as BrandIntegrationSummary;
    const rows = buildConnectionBoard({ summary, currentUserId: 'me', salesSources: [] });
    expect(rows.map((r) => r.id)).toEqual([...CORE_ROWS, 'youtube']);
    expect(rows.some((r) => r.id === 'linkedin')).toBe(false);
    expect(boardCounts(rows)).toEqual({ connected: 1, attention: 0, off: 7 });
  });
});
