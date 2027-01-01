import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import {
  buildMetrics,
  GOOGLE_TOTALS,
  MARCA_UNO_MP1,
  META_ONLY,
  META_TOTALS,
  META_UNREAD,
} from './__fixtures__/accountPlatformMetrics';
import {
  COMPARISON_PREFERENCE_KEY,
  readComparisonHidden,
  writeComparisonHidden,
} from './comparisonPreference';
import { PlatformComparisonRow } from './PlatformComparisonRow';

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const TWO_CURRENCIES = buildMetrics([
  { ...META_TOTALS, share_of_spend: null },
  {
    ...GOOGLE_TOTALS,
    currency: 'USD',
    share_of_spend: null,
    accounts: [{ account_id: 'g', currency: 'USD', ingested: true }],
  },
]);

describe('PlatformComparisonRow — the table', () => {
  it('shows one row per connected platform, Meta, Google, TikTok', () => {
    const { getAllByTestId } = render(<PlatformComparisonRow metrics={MARCA_UNO_MP1} />);
    expect(
      getAllByTestId('comparison-column').map((node) => node.getAttribute('data-platform')),
    ).toEqual(['meta', 'google_ads', 'tiktok_ads']);
  });

  it('is a plain table: one header row, the same four figures per platform, no card per column', () => {
    const { getAllByTestId, getByTestId } = render(
      <PlatformComparisonRow metrics={MARCA_UNO_MP1} />,
    );
    const table = getByTestId('platform-comparison').querySelector('table');
    expect(
      [...(table?.querySelectorAll('thead th') ?? [])].map((node) => node.textContent),
    ).toEqual([
      'Leads by platform',
      'Spend · 7 days · MXN',
      'Leads',
      'Cost per lead · MXN',
      'Share of leads',
    ]);
    const google = getAllByTestId('comparison-column')[1];
    expect([...(google?.querySelectorAll('td') ?? [])].map((node) => node.textContent)).toEqual([
      '$11,200',
      '118',
      '$31.40',
      '55%',
    ]);
    for (const row of getAllByTestId('comparison-column')) {
      expect(row.tagName).toBe('TR');
      expect(row.className).not.toContain('rounded');
      expect(row.className).toContain('border-t');
    }
  });

  it('greys a platform that spent nothing in the window, and keeps its row', () => {
    const metrics = buildMetrics([
      META_TOTALS,
      { ...GOOGLE_TOTALS, spend: 0, share_of_spend: 0, unclassified_spend: 0, results_by_kind: [] },
    ]);
    const { getAllByTestId } = render(<PlatformComparisonRow metrics={metrics} />);
    const [meta, google] = getAllByTestId('comparison-column');
    expect(meta?.getAttribute('data-idle')).toBeNull();
    expect(google?.getAttribute('data-idle')).toBe('true');
    expect(google?.className).toContain('text-muted-foreground');
  });

  it('names the cheapest in a sentence and with a word in its column, not by colour', () => {
    const { getByTestId, getAllByTestId } = render(
      <PlatformComparisonRow metrics={MARCA_UNO_MP1} />,
    );
    expect(getByTestId('comparison-sentence').textContent).toBe(
      'Google gets leads cheapest: $31.40 MXN per lead, against $41.30 MXN on Meta and $53.00 MXN on TikTok.',
    );
    const marked = getAllByTestId('comparison-cheapest');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.closest('[data-platform]')?.getAttribute('data-platform')).toBe('google_ads');
    expect(marked[0]?.textContent).toBe('· cheapest');
  });

  // PP-L3-overview-meta-share-100-where-results-say-89: a share without its basis read as a
  // share of everything. The header says which result it is a share of and the node names it.
  // paid:parity:e2e:bench 2026-10-13: comparison.google_ads.results printed "0" and declared
  // no raw figure. A platform that bought none of the result is a zero, and the node says so.
  it('stamps a platform that bought none of the result as raw 0, the figure its "0" is', () => {
    const { getAllByTestId } = render(
      <PlatformComparisonRow
        metrics={buildMetrics([
          META_TOTALS,
          { ...GOOGLE_TOTALS, results_by_kind: [], unclassified_spend: GOOGLE_TOTALS.spend ?? 0 },
        ])}
      />,
    );
    const google = getAllByTestId('comparison-column').find(
      (row) => row.getAttribute('data-platform') === 'google_ads',
    );
    const node = google?.querySelector('[data-figure$=".results"]');
    expect(node?.textContent).toBe('0');
    expect(node?.getAttribute('data-figure-raw')).toBe('0');
  });

  it('declares the basis of every share: the compared result kind, on the header and the node', () => {
    const { getAllByTestId } = render(<PlatformComparisonRow metrics={MARCA_UNO_MP1} />);
    for (const row of getAllByTestId('comparison-column')) {
      const node = row.querySelector('[data-figure$=".share"]');
      expect(node?.getAttribute('data-share-of')).toBe('leads');
    }
  });

  it('stamps each share node in percent points, the raw its "NN%" text is formatted from', () => {
    const { getAllByTestId } = render(<PlatformComparisonRow metrics={MARCA_UNO_MP1} />);
    const shares = getAllByTestId('comparison-column').map((row) =>
      row.querySelector('[data-figure$=".share"]'),
    );
    expect(shares).toHaveLength(3);
    for (const node of shares) {
      expect(node?.getAttribute('data-figure-unit')).toBe('percent');
      const raw = Number(node?.getAttribute('data-figure-raw'));
      expect(raw).toBeGreaterThan(1);
      expect(node?.textContent).toBe(`${raw.toFixed(0)}%`);
    }
  });

  it('totals the account in its one currency, named once in the column headers (M1)', () => {
    const { getByTestId, getAllByTestId, queryByTestId } = render(
      <PlatformComparisonRow metrics={MARCA_UNO_MP1} />,
    );
    expect(getByTestId('comparison-totals').textContent).toBe(
      'All platforms: $38,411 MXN · 214 leads · $36.83 MXN per lead',
    );
    for (const row of getAllByTestId('comparison-column')) {
      const spend = row.querySelector('td');
      expect(spend?.textContent).toMatch(/^\$[\d,]+$/);
      expect(spend?.getAttribute('data-figure-code')).toBe('header');
    }
    const headers = [...getByTestId('platform-comparison').querySelectorAll('thead th')].map(
      (th) => th.textContent,
    );
    expect(headers.filter((text) => text?.endsWith(' · MXN'))).toHaveLength(2);
    // One currency: no separate currency label beside each platform's name.
    expect(queryByTestId('comparison-currency')).toBeNull();
  });

  it('with two currencies says so and shows no totals, no share and no cheapest', () => {
    const { getByTestId, queryByTestId, getAllByTestId } = render(
      <PlatformComparisonRow metrics={TWO_CURRENCIES} />,
    );
    expect(getByTestId('comparison-sentence').textContent).toBe(
      'Meta bills in MXN and Google in USD, so their costs are not compared and nothing is added up.',
    );
    expect(getByTestId('comparison-no-totals').textContent).toBe(
      'No totals: the platforms bill in different currencies.',
    );
    expect(queryByTestId('comparison-totals')).toBeNull();
    expect(queryByTestId('comparison-cheapest')).toBeNull();
    expect(getAllByTestId('comparison-currency').map((node) => node.textContent)).toEqual([
      'MXN',
      'USD',
    ]);
    const google = getAllByTestId('comparison-column')[1];
    // Two currencies: no code in the headers, each cell carries its own.
    expect(google?.textContent).toContain('$11,200 USD');
    expect(google?.textContent).not.toContain('MXN');
    expect(getByTestId('platform-comparison').textContent).not.toContain('35,111');
  });

  it('renders nothing with a single connected platform', () => {
    const { container } = render(<PlatformComparisonRow metrics={META_ONLY} />);
    expect(container.textContent).toBe('');
  });
});

describe('PlatformComparisonRow — the toggle', () => {
  it('hides the row, remembers it for this viewer, and brings it back', () => {
    const first = render(<PlatformComparisonRow metrics={MARCA_UNO_MP1} />);
    fireEvent.click(first.getByTestId('comparison-toggle'));
    expect(first.queryByTestId('platform-comparison')).toBeNull();
    expect(window.localStorage.getItem(COMPARISON_PREFERENCE_KEY)).toBe('hidden');
    first.unmount();

    const second = render(<PlatformComparisonRow metrics={MARCA_UNO_MP1} />);
    expect(second.queryByTestId('platform-comparison')).toBeNull();
    expect(second.getByTestId('comparison-toggle').textContent).toBe('Show platforms side by side');
    fireEvent.click(second.getByTestId('comparison-toggle'));
    expect(second.getByTestId('platform-comparison')).toBeTruthy();
    expect(window.localStorage.getItem(COMPARISON_PREFERENCE_KEY)).toBe('shown');
  });

  it('shows the row when storage throws, and the toggle still works for the visit', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    try {
      const { getByTestId, queryByTestId } = render(
        <PlatformComparisonRow metrics={MARCA_UNO_MP1} />,
      );
      expect(getByTestId('platform-comparison')).toBeTruthy();
      act(() => fireEvent.click(getByTestId('comparison-toggle')));
      expect(queryByTestId('platform-comparison')).toBeNull();
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original);
    }
  });
});

describe('comparisonPreference', () => {
  it('reads hidden only from its own key, and survives a store that throws', () => {
    const store = new Map<string, string>();
    const fake = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    expect(readComparisonHidden(fake)).toBe(false);
    writeComparisonHidden(true, fake);
    expect(readComparisonHidden(fake)).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readComparisonHidden(broken)).toBe(false);
    expect(() => writeComparisonHidden(true, broken)).not.toThrow();
    expect(readComparisonHidden(null)).toBe(false);
  });
});

describe('PlatformComparisonRow — a platform that was not read', () => {
  it('marks the row "not read" with dashes, not "several currencies · not added up · 0"', () => {
    const { container, getByTestId } = render(<PlatformComparisonRow metrics={META_UNREAD} />);
    const meta = container.querySelector('[data-testid="comparison-column"][data-platform="meta"]');
    if (!meta) throw new Error('no Meta row');
    expect(meta.querySelector('[data-testid="comparison-unread"]')?.textContent).toBe('not read');
    expect(meta.querySelector('[data-testid="comparison-currency"]')).toBeNull();
    expect(meta.textContent).not.toContain('not added up');
    const cells = [...meta.querySelectorAll('td')].map((cell) => cell.textContent);
    expect(cells).toEqual(['—', '—', '—', '—']);
    expect(meta.getAttribute('data-idle')).toBe('true');
    expect(getByTestId('comparison-sentence').textContent).toBe(
      'Meta was not read in the window, so the platforms are not compared.',
    );
    expect(getByTestId('comparison-no-totals').textContent).toBe(
      'No totals: Meta was not read in the window.',
    );
  });

  it('keeps the read row as it was', () => {
    const { container } = render(<PlatformComparisonRow metrics={META_UNREAD} />);
    const google = container.querySelector(
      '[data-testid="comparison-column"][data-platform="google_ads"]',
    );
    expect(google?.querySelector('[data-testid="comparison-unread"]')).toBeNull();
    expect(google?.textContent).toContain('$0.00');
  });
});
