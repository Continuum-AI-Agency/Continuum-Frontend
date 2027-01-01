import { describe, expect, it } from 'bun:test';
import { AccountPlatformMetricsSchema, type PaidAccountOverview } from '@continuum/contracts';
import { MARCA_UNO_MP1 } from './__fixtures__/accountPlatformMetrics';
import {
  RECORDED_FRAME,
  RECORDED_META_ACCOUNT,
  RECORDED_META_OVERVIEW,
  RECORDED_PORTFOLIOS,
  RECORDED_TRUTH,
} from './__fixtures__/metaAccountRead.recorded';
import {
  accountSpendDeltaPct,
  coverageNote,
  oneCurrency,
  readPlatforms,
  unreadPlatforms,
} from './accountPlatformMetricsModel';
import {
  type MetaPortfolioRef,
  metaAccountKey,
  metaAccountsToRead,
  metaKindOf,
  needsMetaAccountRead,
  pausedMetaPortfolios,
  withMetaAccountRead,
} from './metaAccountRead';

const READ = [{ accountId: RECORDED_META_ACCOUNT, overview: RECORDED_META_OVERVIEW }];
const folded = () => withMetaAccountRead(RECORDED_FRAME, READ, metaKindOf(RECORDED_PORTFOLIOS));
const meta = (frame = folded()) => {
  const row = frame.totals_by_platform.find((p) => p.platform === 'meta');
  if (!row) throw new Error('no Meta row');
  return row;
};

function overview(patch: Partial<PaidAccountOverview>): PaidAccountOverview {
  return { ...RECORDED_META_OVERVIEW, ...patch };
}

describe('metaAccountKey', () => {
  it('drops Graph’s act_ prefix and spaces, as the producer keys Meta accounts', () => {
    expect(metaAccountKey('act_123')).toBe('123');
    expect(metaAccountKey(' 123 ')).toBe('123');
  });
});

describe('needsMetaAccountRead', () => {
  it('is true when Meta is connected and no portfolio was counted', () => {
    expect(needsMetaAccountRead(RECORDED_FRAME)).toBe(true);
  });

  it('is false when the producer counted a portfolio', () => {
    expect(needsMetaAccountRead(MARCA_UNO_MP1)).toBe(false);
  });

  it('is false once Meta was read from the account', () => {
    expect(needsMetaAccountRead(folded())).toBe(false);
  });

  it('is false when Meta is not connected', () => {
    const frame = {
      ...RECORDED_FRAME,
      totals_by_platform: RECORDED_FRAME.totals_by_platform.map((row) =>
        row.platform === 'meta'
          ? {
              ...row,
              connected: false,
              currency: null,
              accounts: [],
              spend: null,
              prior_spend: null,
              unclassified_spend: null,
            }
          : row,
      ),
    };
    expect(needsMetaAccountRead(frame)).toBe(false);
  });
});

describe('metaAccountsToRead', () => {
  it('reads the account of the paused and the new Meta portfolio once, and no Google account', () => {
    expect(metaAccountsToRead(RECORDED_FRAME, RECORDED_PORTFOLIOS)).toEqual([
      RECORDED_META_ACCOUNT,
    ]);
  });

  it('skips archived portfolios and portfolios without an account', () => {
    const portfolios: MetaPortfolioRef[] = [
      { ...RECORDED_PORTFOLIOS[0], status: 'archived', ad_account_id: 'act_1' } as MetaPortfolioRef,
      { ...RECORDED_PORTFOLIOS[1], ad_account_id: null } as MetaPortfolioRef,
      { ...RECORDED_PORTFOLIOS[1], ad_account_id: 'act_2' } as MetaPortfolioRef,
      { ...RECORDED_PORTFOLIOS[0], ad_account_id: '2' } as MetaPortfolioRef,
    ];
    expect(metaAccountsToRead(RECORDED_FRAME, portfolios)).toEqual(['act_2']);
  });

  it('reads nothing when the producer already read Meta', () => {
    expect(metaAccountsToRead(MARCA_UNO_MP1, RECORDED_PORTFOLIOS)).toEqual([]);
  });
});

describe('metaKindOf', () => {
  it('is the one kind the Meta portfolios count', () => {
    expect(metaKindOf(RECORDED_PORTFOLIOS)).toBe('purchases');
  });

  it('is null when the Meta portfolios count two kinds', () => {
    const portfolios = [
      RECORDED_PORTFOLIOS[0],
      { ...RECORDED_PORTFOLIOS[1], objective: 'lead', target_metric: null },
    ] as MetaPortfolioRef[];
    expect(metaKindOf(portfolios)).toBeNull();
  });
});

describe('pausedMetaPortfolios', () => {
  it('names the paused Meta portfolio the producer leaves out', () => {
    expect(pausedMetaPortfolios(RECORDED_PORTFOLIOS)).toEqual(['Tours // Meta B']);
  });
});

describe('the recorded account: Meta spending, its portfolios paused or new', () => {
  it('the producer alone reports Google’s $0 as the account and −100% against the week before', () => {
    expect(unreadPlatforms(RECORDED_FRAME)).toEqual(['meta']);
    expect(RECORDED_FRAME.spend_by_currency).toEqual([{ currency: 'MXN', spend: 0 }]);
    expect(accountSpendDeltaPct(RECORDED_FRAME)).toBe(-100);
  });

  it('with the account read, the spend is the truth calculator’s, and Meta is read', () => {
    const frame = folded();
    expect(unreadPlatforms(frame)).toEqual([]);
    expect(readPlatforms(frame)).toEqual(['meta', 'google_ads']);
    expect(oneCurrency(frame)).toBe('MXN');
    expect(frame.spend_by_currency).toEqual([{ currency: 'MXN', spend: RECORDED_TRUTH.spend }]);
    expect(meta(frame)).toMatchObject({
      coverage: 'account',
      currency: 'MXN',
      spend: RECORDED_TRUTH.spend,
      prior_spend: RECORDED_TRUTH.priorSpend,
      share_of_spend: 1,
      unclassified_spend: 0,
    });
  });

  it('moves the account against both platforms’ prior week, not Google’s alone', () => {
    expect(accountSpendDeltaPct(folded())).toBe(RECORDED_TRUTH.accountDeltaPct);
    expect(Math.round((meta().spend_delta_pct ?? 0) * 100)).toBe(RECORDED_TRUTH.metaDeltaPct);
  });

  it('counts the portfolios’ kind from the account: tours and their cost, now and before', () => {
    const [row] = meta().results_by_kind;
    expect(row).toEqual({
      kind: 'purchases',
      results: RECORDED_TRUTH.tours,
      spend: RECORDED_TRUTH.spend,
      cost_per_result: RECORDED_TRUTH.spend / RECORDED_TRUTH.tours,
      prior_results: RECORDED_TRUTH.priorTours,
      prior_cost_per_result: RECORDED_TRUTH.priorSpend / RECORDED_TRUTH.priorTours,
    });
    expect(folded().results_by_kind.map((kind) => [kind.kind, kind.platforms.length])).toEqual([
      ['leads', 1],
      ['purchases', 1],
    ]);
  });

  it('marks the read account ingested and keeps the other accounts as they were', () => {
    const accounts = meta().accounts;
    expect(accounts.filter((account) => account.ingested)).toEqual([
      { account_id: metaAccountKey(RECORDED_META_ACCOUNT), currency: 'MXN', ingested: true },
    ]);
    expect(accounts).toHaveLength(meta(RECORDED_FRAME).accounts.length);
  });

  it('drops the producer’s "portfolio not counted" note: the whole account is in the figure', () => {
    expect(coverageNote(RECORDED_FRAME)).toBe(
      '1 Meta portfolio not counted: 1 without a cycle yet',
    );
    expect(coverageNote(folded())).toBeNull();
  });

  it('keeps every contract rule: the folded frame parses, with its top-spend fact', () => {
    const parsed = AccountPlatformMetricsSchema.safeParse(folded());
    expect(parsed.success).toBe(true);
    expect(folded().headline_facts.top_spend).toEqual({ platform: 'meta', share_of_spend: 1 });
  });
});

describe('withMetaAccountRead leaves the frame as it is', () => {
  it('when nothing was read', () => {
    expect(withMetaAccountRead(RECORDED_FRAME, [], 'purchases')).toBe(RECORDED_FRAME);
  });

  it('when the producer already read Meta', () => {
    expect(withMetaAccountRead(MARCA_UNO_MP1, READ, 'purchases')).toBe(MARCA_UNO_MP1);
  });

  it('when the accounts bill in two currencies', () => {
    const reads = [...READ, { accountId: 'act_2', overview: overview({ currency: 'USD' }) }];
    expect(withMetaAccountRead(RECORDED_FRAME, reads, 'purchases')).toBe(RECORDED_FRAME);
  });
});

describe('withMetaAccountRead with partial reads', () => {
  it('leaves the spend unclassified when the portfolios count more than one kind', () => {
    const row = meta(withMetaAccountRead(RECORDED_FRAME, READ, null));
    expect(row.results_by_kind).toEqual([]);
    expect(row.unclassified_spend).toBe(RECORDED_TRUTH.spend);
  });

  it('leaves the spend unclassified for a kind the account read does not count', () => {
    const row = meta(withMetaAccountRead(RECORDED_FRAME, READ, 'linkClicks'));
    expect(row.results_by_kind).toEqual([]);
    expect(
      AccountPlatformMetricsSchema.safeParse(
        withMetaAccountRead(RECORDED_FRAME, READ, 'linkClicks'),
      ).success,
    ).toBe(true);
  });

  it('has no prior and no move when the read carries no previous window', () => {
    const reads = [{ accountId: RECORDED_META_ACCOUNT, overview: overview({ comparison: {} }) }];
    const frame = withMetaAccountRead(RECORDED_FRAME, reads, 'purchases');
    expect(meta(frame)).toMatchObject({ prior_spend: null, spend_delta_pct: null });
    expect(meta(frame).results_by_kind[0]).toMatchObject({
      prior_results: null,
      prior_cost_per_result: null,
    });
    expect(accountSpendDeltaPct(frame)).toBeNull();
    expect(AccountPlatformMetricsSchema.safeParse(frame).success).toBe(true);
  });

  it('adds two accounts in one currency', () => {
    const half = RECORDED_TRUTH.spend / 2;
    const reads = [
      {
        accountId: 'act_1',
        overview: overview({ metrics: { ...RECORDED_META_OVERVIEW.metrics, spend: half } }),
      },
      {
        accountId: 'act_2',
        overview: overview({ metrics: { ...RECORDED_META_OVERVIEW.metrics, spend: half } }),
      },
    ];
    const frame = withMetaAccountRead(RECORDED_FRAME, reads, 'purchases');
    expect(meta(frame).spend).toBe(RECORDED_TRUTH.spend);
    expect(meta(frame).results_by_kind[0]?.results).toBe(RECORDED_TRUTH.tours * 2);
    expect(meta(frame).accounts.map((account) => account.account_id)).toContain('1');
    expect(AccountPlatformMetricsSchema.safeParse(frame).success).toBe(true);
  });
});
