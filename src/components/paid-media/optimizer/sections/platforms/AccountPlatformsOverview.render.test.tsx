import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import {
  buildMetrics,
  GOOGLE_TOTALS,
  MARCA_UNO_MP1,
  META_ONLY,
  META_ONLY_UNREAD,
  META_TOTALS,
  META_UNREAD,
} from './__fixtures__/accountPlatformMetrics';
import {
  RECORDED_FRAME,
  RECORDED_META_ACCOUNT,
  RECORDED_META_OVERVIEW,
  RECORDED_PORTFOLIOS,
} from './__fixtures__/metaAccountRead.recorded';
import { metaKindOf, pausedMetaPortfolios, withMetaAccountRead } from './metaAccountRead';
import {
  AllPlatformsHeadline,
  AllPlatformsSubline,
  AllPlatformsTiles,
  PlatformMetricsSection,
} from './AccountPlatformsOverview';
import { MultiPlatformUnavailable } from './MultiPlatformUnavailable';

afterEach(cleanup);

function tile(container: HTMLElement, testId: string): string {
  const node = container.querySelector(`[data-testid="${testId}"]`);
  if (!node) throw new Error(`no tile ${testId}`);
  return node.textContent ?? '';
}

describe('AllPlatformsHeadline', () => {
  it('says the account spend, the window and the decisions in one sentence', () => {
    const { getByTestId } = render(
      <AllPlatformsHeadline metrics={MARCA_UNO_MP1} pendingCount={6} />,
    );
    const headline = getByTestId('overview-headline');
    expect(headline.textContent).toBe(
      'The account spent $38,411 MXN in 7 days across three platforms. 6 decisions waiting.',
    );
    // The figure sits in mono; the decisions clause takes the primary colour, its count mono.
    expect(headline.querySelector('[data-figure="overview.spend.MXN"]')?.className).toContain(
      'font-mono',
    );
    const decisions = getByTestId('overview-decisions');
    expect(decisions.className).toContain('text-primary-ink');
    expect(decisions.querySelector('.font-mono')?.textContent).toBe('6');
  });

  it('moves a cost against the prior window on its tile, cheaper in green', () => {
    const { getByTestId } = render(
      <AllPlatformsTiles metrics={MARCA_UNO_MP1} pendingCount={6} onOpenActions={() => {}} />,
    );
    const delta = getByTestId('tile-kind-conversations').querySelector(
      '[data-testid="cost-prior-delta"]',
    );
    expect(delta?.textContent).toBe('▼ 3%');
    expect(delta?.className).toContain('text-success');
    expect(delta?.getAttribute('title')).toBe('prev. 7 days $41.34 MXN');
    // Leads have no account-wide prior: no move is invented.
    expect(
      getByTestId('tile-kind-leads').querySelector('[data-testid="cost-prior-delta"]'),
    ).toBeNull();
  });

  it('moves the spend against the prior window, neutral in colour', () => {
    const { getByTestId } = render(
      <AllPlatformsTiles metrics={META_ONLY} pendingCount={6} onOpenActions={() => {}} />,
    );
    const delta = getByTestId('spend-prior-delta');
    expect(delta.textContent).toBe('▲ 9%');
    expect(delta.className).not.toContain('text-success');
    expect(delta.className).not.toContain('text-destructive');
    expect(getByTestId('tile-spend').textContent).toContain('▲ 9% vs prior 7 days · Meta 100%');
  });

  it('names each currency on its own and no cross-currency total', () => {
    const frame = buildMetrics([
      { ...META_TOTALS, share_of_spend: null },
      {
        ...GOOGLE_TOTALS,
        currency: 'USD',
        share_of_spend: null,
        accounts: [{ account_id: 'g', currency: 'USD', ingested: true }],
      },
    ]);
    const { getByTestId } = render(<AllPlatformsHeadline metrics={frame} pendingCount={6} />);
    const text = getByTestId('overview-headline').textContent ?? '';
    expect(text).toStartWith(
      'The account spent $23,911 MXN and $11,200 USD in 7 days across two platforms.',
    );
    expect(text).not.toContain('35,111');
  });

  it('carries the window and the top-spend fact on the sub-line', () => {
    const { container } = render(<AllPlatformsSubline metrics={MARCA_UNO_MP1} />);
    expect(container.textContent).toContain('Meta takes 62% of the spend');
    expect(container.textContent).toContain('attribution: what each platform reports');
  });
});

describe('AllPlatformsTiles', () => {
  it('renders spend with shares, each kind, decisions and autopilot — six tiles', () => {
    const onOpenActions = mock(() => {});
    const { container, getByTestId } = render(
      <AllPlatformsTiles metrics={MARCA_UNO_MP1} pendingCount={6} onOpenActions={onOpenActions} />,
    );
    const tiles = getByTestId('account-tiles');
    expect(tiles.getAttribute('data-source')).toBe('account-platform-metrics');
    expect(tile(container, 'tile-spend')).toContain('$38,411 MXN');
    expect(tile(container, 'tile-spend')).toContain('Meta 62% · Google 29% · TikTok 9%');
    expect(tile(container, 'tile-kind-conversations')).toContain('Conversations · Meta');
    expect(tile(container, 'tile-kind-conversations')).toContain('516');
    expect(tile(container, 'tile-kind-leads')).toContain('Leads · 3 platforms');
    expect(tile(container, 'tile-kind-leads')).toContain('214');
    expect(tile(container, 'tile-kind-leads')).toContain('Google cheapest at $31.40 MXN');
    expect(tile(container, 'tile-kind-purchases')).toContain('$75.60 MXN spent, no results');
    expect(tile(container, 'tile-decisions')).toContain('6');
    expect(tile(container, 'tile-autopilot')).toContain('4/5');
    // The figure node carries the raw count alone; "/5" sits beside it, so the parity oracle
    // reading the node's text gets exactly its data-figure-raw.
    expect(container.querySelector('[data-figure="tiles.on-autopilot"]')?.textContent).toBe('4');
    expect(tile(container, 'tile-autopilot')).toContain('1 recommend, do not apply');
    expect(container.querySelector('[data-testid="tile-platforms"]')).toBeNull();
    fireEvent.click(within(getByTestId('tile-decisions')).getByText('Review →'));
    expect(onOpenActions).toHaveBeenCalledTimes(1);
  });

  it('counts the decisions from the actions queue the Review button opens, not the producer', () => {
    // The producer frame says 6; the portfolio list's pending work (what Review opens) says 19.
    const { container, getByTestId } = render(
      <AllPlatformsTiles metrics={MARCA_UNO_MP1} pendingCount={19} onOpenActions={() => {}} />,
    );
    const figure = container.querySelector('[data-figure="tiles.decisions-waiting"]');
    expect(figure?.textContent).toBe('19');
    expect(figure?.getAttribute('data-figure-raw')).toBe('19');
    expect(getByTestId('tile-decisions').textContent).not.toContain('6');
    const { getByTestId: headline } = render(
      <AllPlatformsHeadline metrics={MARCA_UNO_MP1} pendingCount={19} />,
    );
    expect(headline('overview-decisions').querySelector('.font-mono')?.textContent).toBe('19');
  });

  it('adds a platforms tile when fewer than four would show', () => {
    const empty = buildMetrics(
      [{ ...META_TOTALS, share_of_spend: 1, results_by_kind: [], unclassified_spend: 23911 }],
      { decisions_waiting: 0, autopilot: { on: 0, total: 0 } },
    );
    const { container } = render(
      <AllPlatformsTiles metrics={empty} pendingCount={0} onOpenActions={() => {}} />,
    );
    expect(tile(container, 'tile-platforms')).toContain('1 of 3');
    expect(tile(container, 'tile-decisions')).toContain('nothing waits for your decision');
    expect(tile(container, 'tile-autopilot')).toContain('no active portfolio');
  });

  it('shows each currency in the spend tile and no shares across currencies', () => {
    const frame = buildMetrics([
      { ...META_TOTALS, share_of_spend: null },
      {
        ...GOOGLE_TOTALS,
        currency: 'USD',
        share_of_spend: null,
        accounts: [{ account_id: 'g', currency: 'USD', ingested: true }],
      },
    ]);
    const { container } = render(
      <AllPlatformsTiles metrics={frame} pendingCount={6} onOpenActions={() => {}} />,
    );
    expect(tile(container, 'tile-spend')).toContain('$23,911 MXN · $11,200 USD');
    expect(tile(container, 'tile-spend')).not.toContain('%');
  });

  it('stamps the raw spend it prints even when the producer names no currency', () => {
    const frame = buildMetrics([{ ...META_TOTALS, share_of_spend: 1 }]);
    frame.spend_by_currency = [{ currency: null, spend: 13890 }];
    const { container } = render(
      <AllPlatformsTiles metrics={frame} pendingCount={2} onOpenActions={() => {}} />,
    );
    const figure = container.querySelector('[data-figure="tiles.spend"]');
    expect(figure?.textContent).toBe('13,890');
    expect(figure?.getAttribute('data-figure-raw')).toBe('13890');
    expect(figure?.getAttribute('data-figure-currency')).toBe('none');
  });
});

describe('AllPlatformsTiles — the per-platform second line (feature 04)', () => {
  const breakdownOf = (container: HTMLElement, testId: string) =>
    container.querySelector(`[data-testid="${testId}"] [data-testid="tile-breakdown"]`)
      ?.textContent ?? null;

  it('says a result tile has no target and keeps its per-platform line', () => {
    const { container } = render(
      <AllPlatformsTiles metrics={MARCA_UNO_MP1} pendingCount={6} onOpenActions={() => {}} />,
    );
    // The O1 e2e grades exactly this: a result tile without "target <n>" reads neutral and
    // says "no target" or "no results".
    const kindTiles = [...container.querySelectorAll('[data-testid^="tile-kind-"]')];
    expect(kindTiles.length).toBe(3);
    for (const node of kindTiles) {
      expect(node.getAttribute('data-state')).toBe('none');
      const text = node.textContent ?? '';
      expect(text.includes('no target') || text.includes('no results')).toBe(true);
    }
    expect(tile(container, 'tile-kind-leads')).toContain('no target');
    expect(breakdownOf(container, 'tile-kind-leads')).toBe(
      'Meta · 78 · Google · 118 · TikTok · 18',
    );
  });

  it('splits a result bought on several platforms by platform, under the cost line', () => {
    const { container } = render(
      <AllPlatformsTiles metrics={MARCA_UNO_MP1} pendingCount={6} onOpenActions={() => {}} />,
    );
    expect(breakdownOf(container, 'tile-kind-leads')).toBe(
      'Meta · 78 · Google · 118 · TikTok · 18',
    );
  });

  it('omits the line when one platform alone bought the result', () => {
    const { container } = render(
      <AllPlatformsTiles metrics={MARCA_UNO_MP1} pendingCount={6} onOpenActions={() => {}} />,
    );
    expect(breakdownOf(container, 'tile-kind-conversations')).toBeNull();
    expect(breakdownOf(container, 'tile-kind-purchases')).toBeNull();
    expect(breakdownOf(container, 'tile-spend')).toBeNull();
  });
});

describe('PlatformMetricsSection', () => {
  it("renders Google's own tiles from the same producer", () => {
    const { container, getByTestId } = render(
      <PlatformMetricsSection metrics={MARCA_UNO_MP1} platform="google_ads" />,
    );
    expect(getByTestId('platform-headline').textContent).toBe(
      'Google spent $11,200 MXN in 7 days (29% of the account): 118 leads at $31.40 MXN.',
    );
    expect(tile(container, 'platform-tile-spend')).toContain('29% of the account');
    expect(tile(container, 'platform-tile-kind-leads')).toContain('118');
    expect(tile(container, 'platform-tile-kind-leads')).toContain('prev. $33.10 MXN');
    expect(tile(container, 'platform-tile-unclassified')).toContain('$7,495 MXN');
    expect(container.textContent).toContain('every campaign of the connected accounts');
  });

  it("renders TikTok's tiles, and Meta's coverage as its portfolios", () => {
    const tiktok = render(<PlatformMetricsSection metrics={MARCA_UNO_MP1} platform="tiktok_ads" />);
    expect(tiktok.getByTestId('platform-headline').textContent).toContain(
      'TikTok spent $3,300 MXN',
    );
    expect(tile(tiktok.container, 'platform-tile-spend')).toContain('+10% on the period before');
    cleanup();
    const meta = render(<PlatformMetricsSection metrics={MARCA_UNO_MP1} platform="meta" />);
    expect(meta.container.textContent).toContain('counts what its portfolios hold');
  });

  it('renders nothing for a platform that is not connected', () => {
    const { container } = render(
      <PlatformMetricsSection metrics={META_ONLY} platform="tiktok_ads" />,
    );
    expect(container.textContent).toBe('');
  });

  it('says a connected platform with nothing read yet, with no figures', () => {
    const frame = buildMetrics([
      { ...META_TOTALS, share_of_spend: null },
      {
        ...GOOGLE_TOTALS,
        spend: null,
        share_of_spend: null,
        prior_spend: null,
        spend_delta_pct: null,
        unclassified_spend: null,
        results_by_kind: [],
        accounts: [{ account_id: 'g', currency: 'MXN', ingested: false }],
      },
    ]);
    const { getByTestId, queryByTestId } = render(
      <PlatformMetricsSection metrics={frame} platform="google_ads" />,
    );
    expect(getByTestId('platform-headline').textContent).toBe(
      'Google is connected, but nothing has been read from it yet.',
    );
    expect(queryByTestId('platform-tiles-google_ads')).toBeNull();
  });
});

describe('PlatformMetricsSection — currency', () => {
  it('says once that the currency is unknown when the read carries none', () => {
    const frame = buildMetrics([
      { ...META_TOTALS, share_of_spend: null },
      { ...GOOGLE_TOTALS, currency: null, share_of_spend: null },
    ]);
    const { getByTestId } = render(
      <PlatformMetricsSection metrics={frame} platform="google_ads" />,
    );
    const section = getByTestId('platform-metrics-google_ads').textContent ?? '';
    expect(section.match(/currency not reported/g)?.length).toBe(1);
  });

  it('says nothing about the currency when the read names it', () => {
    const frame = buildMetrics([META_TOTALS, GOOGLE_TOTALS]);
    const { getByTestId } = render(
      <PlatformMetricsSection metrics={frame} platform="google_ads" />,
    );
    expect(getByTestId('platform-metrics-google_ads').textContent).not.toContain(
      'currency not reported',
    );
  });

  it("says the live figures below are the platform's own read when the Optimizer has not read it", () => {
    const frame = buildMetrics([
      META_TOTALS,
      { ...GOOGLE_TOTALS, spend: null, share_of_spend: null, results_by_kind: [] },
    ]);
    const { getByTestId, queryByTestId } = render(
      <PlatformMetricsSection liveBelow metrics={frame} platform="google_ads" />,
    );
    expect(getByTestId('platform-reading-note').textContent).toBe(
      "The live figures below come straight from Google. The Optimizer's own reading of Google starts once a portfolio holds Google campaigns.",
    );
    expect(queryByTestId('platform-headline')).toBeNull();
  });
});

describe('MultiPlatformUnavailable', () => {
  it('says the numbers are not available yet, with no figure', () => {
    const { getByTestId } = render(<MultiPlatformUnavailable detail="Meta's are below." />);
    expect(getByTestId('multiplatform-unavailable').textContent).toBe(
      "Multi-platform numbers aren't available yet. Meta's are below.",
    );
  });
});

describe('the All frame with a connected platform the producer did not read', () => {
  it('names the read platform in the sentence and Meta as not read, never "the account spent"', () => {
    const { getByTestId } = render(<AllPlatformsHeadline metrics={META_UNREAD} pendingCount={0} />);
    const headline = getByTestId('overview-headline');
    expect(headline.textContent).toBe(
      'Google spent $0.00 MXN in 7 days. Meta was not read in that window. No decisions waiting.',
    );
    expect(headline.querySelector('[data-figure="overview.spend.MXN"]')?.textContent).toBe(
      '$0.00 MXN',
    );
  });

  it('prints no spend figure when nothing was read', () => {
    const { getByTestId } = render(
      <AllPlatformsHeadline metrics={META_ONLY_UNREAD} pendingCount={1} />,
    );
    const headline = getByTestId('overview-headline');
    expect(headline.textContent).toBe(
      'No figures for the last 7 days yet: Meta was not read in that window. 1 decision waiting.',
    );
    expect(headline.querySelector('[data-figure]')).toBeNull();
  });

  it('labels the spend tile with the platform it covers and says Meta was not read', () => {
    const { container } = render(
      <AllPlatformsTiles metrics={META_UNREAD} pendingCount={0} onOpenActions={() => {}} />,
    );
    const spend = tile(container, 'tile-spend');
    expect(spend).toContain('Spend · Google · 7 days');
    expect(spend).toContain('$0.00');
    expect(spend).toContain('Google: no spend in the window · Meta not read');
    expect(spend).not.toContain('no platform spent in the window');
  });

  it('shows a dash, not $0.00, on the spend tile when nothing was read', () => {
    const { container } = render(
      <AllPlatformsTiles metrics={META_ONLY_UNREAD} pendingCount={0} onOpenActions={() => {}} />,
    );
    const spend = tile(container, 'tile-spend');
    expect(spend).toContain('—');
    expect(spend).not.toContain('$0.00');
    expect(spend).toContain('Meta not read');
  });

  it('says on the meta line why Meta is not in the figures', () => {
    const { container } = render(<AllPlatformsSubline metrics={META_UNREAD} />);
    expect(container.textContent).toContain(
      'Meta is read from active portfolios that cycled in the window, and none did',
    );
    expect(container.textContent).toContain('1 Meta portfolio not counted: 1 without a cycle yet');
  });
});

describe('the All frame when Meta was read from the ad account', () => {
  const frame = withMetaAccountRead(
    RECORDED_FRAME,
    [{ accountId: RECORDED_META_ACCOUNT, overview: RECORDED_META_OVERVIEW }],
    metaKindOf(RECORDED_PORTFOLIOS),
  );
  const paused = pausedMetaPortfolios(RECORDED_PORTFOLIOS);

  it('before: the sentence gives Google’s $0.00 and says Meta was not read', () => {
    const { getByTestId } = render(
      <AllPlatformsHeadline metrics={RECORDED_FRAME} pendingCount={0} />,
    );
    expect(getByTestId('overview-headline').textContent).toContain('Google spent $0.00 MXN');
    expect(getByTestId('overview-headline').textContent).toContain('Meta was not read');
  });

  it('after: the sentence gives the account’s spend, with no "not read"', () => {
    const { getByTestId } = render(<AllPlatformsHeadline metrics={frame} pendingCount={0} />);
    const headline = getByTestId('overview-headline');
    expect(headline.textContent).toContain('The account spent $10,866 MXN in 7 days');
    expect(headline.textContent).not.toContain('not read');
  });

  it('after: the spend tile moves against both platforms’ prior week', () => {
    const { container } = render(
      <AllPlatformsTiles metrics={frame} pendingCount={0} onOpenActions={() => {}} />,
    );
    const spend = tile(container, 'tile-spend');
    expect(spend).toContain('$10,866 MXN');
    expect(spend).toContain('▼ 57% vs prior 7 days · Meta 100%');
  });

  it('before: the spend tile holds Google’s $0.00 and its −100%', () => {
    const { container } = render(
      <AllPlatformsTiles metrics={RECORDED_FRAME} pendingCount={0} onOpenActions={() => {}} />,
    );
    const spend = tile(container, 'tile-spend');
    expect(spend).toContain('Spend · Google · 7 days');
    expect(spend).toContain('$0.00 MXN');
    expect(spend).toContain('▼ 100% vs prior 7 days');
  });

  it('says where Meta was read from and names the paused portfolio', () => {
    const { container } = render(<AllPlatformsSubline metrics={frame} pausedPortfolios={paused} />);
    const text = container.textContent ?? '';
    expect(text).toContain(
      'Meta read from the whole ad account, since no portfolio cycled in the window',
    );
    expect(text).toContain('1 paused Meta portfolio: Tours // Meta B');
    expect(text).not.toContain('none did');
    expect(text).not.toContain('not counted');
  });

  it('names a paused portfolio even when the producer read Meta', () => {
    const { container } = render(
      <AllPlatformsSubline metrics={MARCA_UNO_MP1} pausedPortfolios={['A', 'B']} />,
    );
    expect(container.textContent).toContain('2 paused Meta portfolios: A and B');
    expect(container.textContent).not.toContain('whole ad account');
  });
});
