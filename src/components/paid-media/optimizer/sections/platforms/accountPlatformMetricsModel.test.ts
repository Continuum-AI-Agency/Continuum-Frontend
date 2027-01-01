import { describe, expect, it } from 'bun:test';
import { headlineText } from '../account/overviewModel';
import {
  buildMetrics,
  GOOGLE_QUIET_TOTALS,
  GOOGLE_TOTALS,
  MARCA_UNO_MP1,
  META_ONLY,
  META_ONLY_UNREAD,
  META_TOTALS,
  META_UNREAD,
  META_UNREAD_TOTALS,
  TIKTOK_TOTALS,
} from './__fixtures__/accountPlatformMetrics';
import {
  accountSpendDeltaPct,
  allPlatformsHeadlineSegments,
  connectedFromMetrics,
  coverageNote,
  kindPlatformSplit,
  kindPriorMove,
  kindTileLabel,
  kindTileSub,
  metaUnreadReason,
  platformCountLabel,
  platformKindSub,
  platformSpendFigure,
  platformSpendSub,
  rankedKinds,
  readPlatforms,
  spendByCurrencyLabel,
  spendSplitLabel,
  spendTileLabel,
  topSpendLabel,
  unreadPlatforms,
  windowDaysLabel,
} from './accountPlatformMetricsModel';

describe('the All frame', () => {
  it('says the window the producer read, never an assumed seven days', () => {
    expect(windowDaysLabel(MARCA_UNO_MP1)).toBe('7 days');
    expect(platformCountLabel(MARCA_UNO_MP1)).toBe('across three platforms');
    expect(platformCountLabel(META_ONLY)).toBe('on Meta');
  });

  it('splits spend by platform share in one currency', () => {
    expect(spendByCurrencyLabel(MARCA_UNO_MP1)).toBe('$38,411 MXN');
    expect(spendSplitLabel(MARCA_UNO_MP1)).toBe('Meta 62% · Google 29% · TikTok 9%');
    expect(topSpendLabel(MARCA_UNO_MP1)).toBe('Meta takes 62% of the spend');
  });

  it('names no top spender when one platform is connected', () => {
    const frame = buildMetrics([{ ...META_TOTALS, share_of_spend: 1 }]);
    expect(frame.headline_facts.top_spend).not.toBeNull();
    expect(topSpendLabel(frame)).toBeNull();
  });

  it('never adds two currencies: each platform keeps its own figure and no share', () => {
    const usdGoogle = {
      ...GOOGLE_TOTALS,
      currency: 'USD',
      share_of_spend: null,
      accounts: [{ account_id: '7000001004', currency: 'USD', ingested: true }],
    };
    const frame = buildMetrics([{ ...META_TOTALS, share_of_spend: null }, usdGoogle]);
    expect(spendByCurrencyLabel(frame)).toBe('$23,911 MXN and $11,200 USD');
    expect(spendSplitLabel(frame)).toBe('Meta $23,911 MXN · Google $11,200 USD');
    expect(topSpendLabel(frame)).toBeNull();
  });

  it('keeps result kinds apart and names who buys each cheapest', () => {
    const kinds = rankedKinds(MARCA_UNO_MP1).map((kind) => kind.kind);
    expect(kinds).toEqual(['conversations', 'leads', 'purchases']);
    const leads = rankedKinds(MARCA_UNO_MP1).find((kind) => kind.kind === 'leads');
    if (!leads) throw new Error('leads missing');
    expect(kindTileLabel(MARCA_UNO_MP1, leads)).toBe('Leads · 3 platforms');
    expect(kindTileSub(MARCA_UNO_MP1, leads)).toBe(
      '$36.83 MXN each · no target · Google cheapest at $31.40 MXN',
    );
    const conversations = rankedKinds(MARCA_UNO_MP1)[0];
    if (!conversations) throw new Error('conversations missing');
    expect(kindTileLabel(MARCA_UNO_MP1, conversations)).toBe('Conversations · Meta');
    expect(kindTileSub(MARCA_UNO_MP1, conversations)).toBe('$39.95 MXN each · no target');
  });

  it('says a kind with spend and no results instead of a cost of zero', () => {
    const purchases = rankedKinds(MARCA_UNO_MP1).find((kind) => kind.kind === 'purchases');
    if (!purchases) throw new Error('purchases missing');
    expect(kindTileSub(MARCA_UNO_MP1, purchases)).toBe('$75.60 MXN spent, no results');
  });

  it('says a kind with no spend has no target either', () => {
    const purchases = rankedKinds(MARCA_UNO_MP1).find((kind) => kind.kind === 'purchases');
    if (!purchases) throw new Error('purchases missing');
    expect(kindTileSub(MARCA_UNO_MP1, { ...purchases, spend: 0 })).toBe('no spend · no target');
  });

  it('gives the headline spend, window and decisions — one sentence, no per-kind costs', () => {
    const segments = allPlatformsHeadlineSegments(MARCA_UNO_MP1, 6);
    expect(headlineText(segments)).toBe(
      'The account spent $38,411 MXN in 7 days across three platforms. 6 decisions waiting.',
    );
    const figure = segments.find((segment) => segment.kind === 'figure');
    expect(figure?.kind === 'figure' ? figure.figure['data-figure'] : null).toBe(
      'overview.spend.MXN',
    );
    expect(segments.at(-1)).toMatchObject({ kind: 'decisions', count: 6, figure: '6' });
  });

  it('moves the account spend against the prior window only when every platform read has one', () => {
    // Google carries no prior, so a sum without it would invent growth.
    expect(accountSpendDeltaPct(MARCA_UNO_MP1)).toBeNull();
    // Meta alone: 23,911 against 22,000.
    expect(accountSpendDeltaPct(META_ONLY)).toBe(9);
    expect(accountSpendDeltaPct({ ...META_ONLY, prior_window: null })).toBeNull();
  });

  it("moves a kind's cost against the prior window from each platform's own prior", () => {
    const kinds = rankedKinds(MARCA_UNO_MP1);
    const conversations = kinds.find((kind) => kind.kind === 'conversations');
    const leads = kinds.find((kind) => kind.kind === 'leads');
    if (!conversations || !leads) throw new Error('kind missing');
    // Meta alone buys conversations: 39.95 against 41.34.
    expect(kindPriorMove(MARCA_UNO_MP1, conversations)).toEqual({
      priorCostPerResult: 41.34,
      pct: -3,
    });
    // Meta's leads carry no prior, so the account's prior for leads is unknown.
    expect(kindPriorMove(MARCA_UNO_MP1, leads)).toBeNull();
    // Google and TikTok together: (33.10×100 + 44.20×20) / 120 = 34.95 prior; 33.95 now.
    const frame = buildMetrics([GOOGLE_TOTALS, TIKTOK_TOTALS]);
    const both = rankedKinds(frame).find((kind) => kind.kind === 'leads');
    if (!both) throw new Error('leads missing');
    const move = kindPriorMove(frame, both);
    expect(move?.priorCostPerResult).toBeCloseTo(34.95, 2);
    expect(move?.pct).toBe(Math.round(((both.cost_per_result ?? 0) / 34.95 - 1) * 100));
  });

  it('reads connection from the producer, TikTok included', () => {
    expect(connectedFromMetrics(MARCA_UNO_MP1)).toEqual({
      meta: true,
      google_ads: true,
      tiktok_ads: true,
    });
    expect(connectedFromMetrics(META_ONLY)).toEqual({
      meta: true,
      google_ads: false,
      tiktok_ads: false,
    });
  });

  it('names the portfolios the frame left out, by reason', () => {
    expect(coverageNote(MARCA_UNO_MP1)).toBeNull();
    const frame = buildMetrics([META_TOTALS, GOOGLE_TOTALS, TIKTOK_TOTALS], {
      portfolios: {
        counted: 3,
        excluded: [
          { portfolio_id: '0d9c4a5e-1111-4a5e-9c4a-5e0d9c4a5e11', reason: 'no_cycle' },
          { portfolio_id: '0d9c4a5e-2222-4a5e-9c4a-5e0d9c4a5e22', reason: 'window' },
        ],
      },
    });
    expect(coverageNote(frame)).toBe(
      '2 Meta portfolios not counted: 1 without a cycle yet, 1 on a different window',
    );
  });
});

describe('one platform', () => {
  it('states share and change on the period before', () => {
    expect(platformSpendSub(TIKTOK_TOTALS)).toBe('9% of the account · +10% on the period before');
    expect(platformSpendSub(GOOGLE_TOTALS)).toBe('29% of the account · no prior period to compare');
  });

  it('refuses one spend figure across accounts billing in two currencies', () => {
    const mixed = {
      ...GOOGLE_TOTALS,
      currency: null,
      share_of_spend: null,
      accounts: [
        { account_id: 'a', currency: 'MXN', ingested: true },
        { account_id: 'b', currency: 'USD', ingested: true },
      ],
    };
    expect(platformSpendFigure(mixed)).toBeNull();
    expect(platformSpendSub(mixed)).toBe('accounts bill in MXN and USD — not added up');
  });

  it('prints cost and the prior cost per kind', () => {
    const leads = GOOGLE_TOTALS.results_by_kind[0];
    if (!leads) throw new Error('leads missing');
    expect(platformKindSub(leads, 'MXN')).toBe('$31.40 MXN each · prev. $33.10 MXN');
  });
});

describe("kindPlatformSplit — a result tile's per-platform line", () => {
  const kind = (name: string) => {
    const found = rankedKinds(MARCA_UNO_MP1).find((row) => row.kind === name);
    if (!found) throw new Error(`no kind ${name}`);
    return found;
  };

  it('names each contributing platform and its count, Meta then Google then TikTok', () => {
    expect(kindPlatformSplit(kind('leads'))).toBe('Meta · 78 · Google · 118 · TikTok · 18');
  });

  it('keeps the canonical order whatever order the producer listed the platforms in', () => {
    const leads = kind('leads');
    const reversed = { ...leads, platforms: [...leads.platforms].reverse() };
    expect(kindPlatformSplit(reversed)).toBe('Meta · 78 · Google · 118 · TikTok · 18');
  });

  it('is omitted when only one platform contributes', () => {
    expect(kindPlatformSplit(kind('conversations'))).toBeNull();
    expect(kindPlatformSplit(kind('purchases'))).toBeNull();
  });

  it('counts two platforms and leaves out the one that bought none of the kind', () => {
    const frame = buildMetrics([META_TOTALS, GOOGLE_TOTALS]);
    const leads = rankedKinds(frame).find((row) => row.kind === 'leads');
    expect(leads && kindPlatformSplit(leads)).toBe('Meta · 78 · Google · 118');
  });
});

describe('a connected platform the producer did not read', () => {
  it('marks Meta unread when the producer counted no portfolio, and only then', () => {
    expect(unreadPlatforms(META_UNREAD)).toEqual(['meta']);
    expect(readPlatforms(META_UNREAD)).toEqual(['google_ads']);
    expect(unreadPlatforms(META_ONLY_UNREAD)).toEqual(['meta']);
    expect(readPlatforms(META_ONLY_UNREAD)).toEqual([]);
    expect(unreadPlatforms(MARCA_UNO_MP1)).toEqual([]);
    expect(readPlatforms(MARCA_UNO_MP1)).toEqual(['meta', 'google_ads', 'tiktok_ads']);
  });

  it('marks another platform unread only when it has no spend and no ingested account', () => {
    const neverIngested = {
      ...GOOGLE_QUIET_TOTALS,
      currency: null,
      spend: null,
      prior_spend: null,
      spend_delta_pct: null,
      unclassified_spend: null,
      results_by_kind: [],
      accounts: [{ account_id: '7000002009', currency: 'MXN', ingested: false }],
    };
    const frame = buildMetrics([META_TOTALS, neverIngested], {
      spend_by_currency: [{ currency: 'MXN', spend: 23911 }],
    });
    expect(unreadPlatforms(frame)).toEqual(['google_ads']);
    // No spend figure but an ingested account: read, in a currency the frame keeps apart.
    const ingested = {
      ...neverIngested,
      accounts: [{ ...neverIngested.accounts[0], ingested: true }],
    };
    const mixed = buildMetrics([META_TOTALS, ingested], {
      spend_by_currency: [{ currency: 'MXN', spend: 23911 }],
    });
    expect(unreadPlatforms(mixed)).toEqual([]);
  });

  it("never calls the read platforms' spend the account's", () => {
    const text = headlineText(allPlatformsHeadlineSegments(META_UNREAD, 0));
    expect(text).toBe(
      'Google spent $0.00 MXN in 7 days. Meta was not read in that window. No decisions waiting.',
    );
    expect(text).not.toContain('The account spent');
    expect(text).not.toContain('across two platforms');
  });

  it('says there are no figures yet when nothing was read, with no $0.00', () => {
    const text = headlineText(allPlatformsHeadlineSegments(META_ONLY_UNREAD, 2));
    expect(text).toBe(
      'No figures for the last 7 days yet: Meta was not read in that window. 2 decisions waiting.',
    );
    expect(text).not.toContain('$0.00');
  });

  it('leaves the sentence of a fully read account as it was', () => {
    expect(headlineText(allPlatformsHeadlineSegments(MARCA_UNO_MP1, 6))).toBe(
      'The account spent $38,411 MXN in 7 days across three platforms. 6 decisions waiting.',
    );
  });

  it('keeps the figure stamp on the read spend', () => {
    const segments = allPlatformsHeadlineSegments(META_UNREAD, 0);
    const figure = segments.find((segment) => segment.kind === 'figure');
    expect(figure?.kind === 'figure' ? figure.figure['data-figure'] : null).toBe(
      'overview.spend.MXN',
    );
  });

  it('names the read platforms on the spend tile, and the unread one under it', () => {
    expect(spendTileLabel(META_UNREAD)).toBe('Spend · Google · 7 days');
    expect(spendTileLabel(MARCA_UNO_MP1)).toBe('Spend · 7 days');
    expect(spendTileLabel(META_ONLY_UNREAD)).toBe('Spend · 7 days');
    expect(spendSplitLabel(META_UNREAD)).toBe('Google: no spend in the window · Meta not read');
    expect(spendSplitLabel(META_ONLY_UNREAD)).toBe('Meta not read');
    expect(spendSplitLabel(MARCA_UNO_MP1)).toBe('Meta 62% · Google 29% · TikTok 9%');
  });

  it('keeps the spend move to the read platforms, the ones the tile names', () => {
    // Google alone: 1,200 the week before, 0 this week. Meta has no prior to add.
    expect(accountSpendDeltaPct(META_UNREAD)).toBe(-100);
    expect(accountSpendDeltaPct(META_ONLY_UNREAD)).toBeNull();
  });

  it('says why Meta is not in the figures', () => {
    expect(metaUnreadReason(META_UNREAD)).toBe(
      'Meta is read from active portfolios that cycled in the window, and none did',
    );
    expect(metaUnreadReason(MARCA_UNO_MP1)).toBeNull();
    expect(metaUnreadReason(buildMetrics([GOOGLE_TOTALS]))).toBeNull();
  });

  it('reads the fixture the way the producer wrote it', () => {
    expect(META_UNREAD.totals_by_platform[0]).toEqual(META_UNREAD_TOTALS);
    expect(META_UNREAD.spend_by_currency).toEqual([{ currency: 'MXN', spend: 0 }]);
  });
});
