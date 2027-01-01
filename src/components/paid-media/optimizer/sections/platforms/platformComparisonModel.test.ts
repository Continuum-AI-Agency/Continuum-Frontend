import { describe, expect, it } from 'bun:test';
import { purchaseWordsOf } from '@continuum/contracts';
import { createTranslator } from 'next-intl';
import { messagesWithPurchaseWords } from '@/lib/paid-media/purchaseWords';
import en from '../../../../../../messages/scale/en.json';
import es from '../../../../../../messages/scale/es.json';
import pt from '../../../../../../messages/scale/pt-BR.json';
import {
  buildMetrics,
  GOOGLE_TOTALS,
  MARCA_UNO_MP1,
  META_ONLY,
  META_TOTALS,
  META_UNREAD,
  META_UNREAD_TOTALS,
  TIKTOK_TOTALS,
} from './__fixtures__/accountPlatformMetrics';
import {
  buildPlatformComparison,
  cheapestSentence,
  type PlatformComparison,
} from './platformComparisonModel';

function comparison(frame = MARCA_UNO_MP1): PlatformComparison {
  const built = buildPlatformComparison(frame);
  if (!built) throw new Error('no comparison');
  return built;
}

describe('buildPlatformComparison', () => {
  it('compares the result most platforms buy, one column per connected platform in order', () => {
    const row = comparison();
    expect(row.kind).toBe('leads');
    expect(row.columns.map((column) => column.platform)).toEqual([
      'meta',
      'google_ads',
      'tiktok_ads',
    ]);
  });

  it('gives every column the same four figures: spend, results, cost per result, share of results', () => {
    const [meta, google, tiktok] = comparison().columns;
    expect(meta).toMatchObject({
      currency: 'MXN',
      spend: 23911,
      results: 78,
      costPerResult: 41.3,
      shareOfResults: 78 / 214,
    });
    expect(google).toMatchObject({ spend: 11200, results: 118, costPerResult: 31.4 });
    expect(tiktok).toMatchObject({ spend: 3300, results: 18, costPerResult: 53 });
    expect(google?.shareOfResults).toBeCloseTo(118 / 214, 6);
  });

  // PP-L3-overview-meta-share-100-where-results-say-89: the share column is a share of ONE
  // result kind, and its denominator is the payload's own total for that kind — never a sum the
  // screen recomputes over the columns it happens to show.
  it('takes the share denominator from the payload’s results_by_kind total for the compared kind', () => {
    const frame = buildMetrics([META_TOTALS, GOOGLE_TOTALS, TIKTOK_TOTALS]);
    const leads = frame.results_by_kind.find((kind) => kind.kind === 'leads');
    if (!leads) throw new Error('fixture has no leads row');
    const widened = {
      ...frame,
      results_by_kind: frame.results_by_kind.map((kind) =>
        kind.kind === 'leads' ? { ...kind, results: 250 } : kind,
      ),
    };
    const row = buildPlatformComparison(widened);
    expect(row?.shareOf).toBe('leads');
    expect(row?.columns[0]?.shareOfResults).toBeCloseTo(78 / 250, 6);
    expect(row?.columns[1]?.shareOfResults).toBeCloseTo(118 / 250, 6);
  });

  it('names the cheapest platform, and marks only its column', () => {
    const row = comparison();
    expect(row.cheapest?.platform).toBe('google_ads');
    expect(row.columns.filter((column) => column.cheapest).map((c) => c.platform)).toEqual([
      'google_ads',
    ]);
    expect(cheapestSentence(row)).toBe(
      'Google gets leads cheapest: $31.40 MXN per lead, against $41.30 MXN on Meta and $53.00 MXN on TikTok.',
    );
  });

  it('totals the account in its one currency', () => {
    expect(comparison().totals).toEqual({
      currency: 'MXN',
      spend: 38411,
      results: 214,
      costPerResult: (3221.4 + 3705.2 + 954) / 214,
    });
  });

  it('shows only the connected platforms', () => {
    const row = comparison(buildMetrics([META_TOTALS, GOOGLE_TOTALS]));
    expect(row.columns.map((column) => column.platform)).toEqual(['meta', 'google_ads']);
  });

  it('is absent with fewer than two connected platforms — nothing to compare', () => {
    expect(buildPlatformComparison(META_ONLY)).toBeNull();
  });

  it('keeps a platform that bought none of the result as a column with no results and no cost', () => {
    const row = comparison(
      buildMetrics([
        META_TOTALS,
        GOOGLE_TOTALS,
        { ...TIKTOK_TOTALS, results_by_kind: [], unclassified_spend: 3300 },
      ]),
    );
    const tiktok = row.columns.find((column) => column.platform === 'tiktok_ads');
    expect(tiktok).toMatchObject({ results: null, costPerResult: null, shareOfResults: 0 });
  });

  it('never sums across currencies: no totals, no share, no cheapest, and it says so', () => {
    const row = comparison(
      buildMetrics([
        { ...META_TOTALS, share_of_spend: null },
        {
          ...GOOGLE_TOTALS,
          currency: 'USD',
          share_of_spend: null,
          accounts: [{ account_id: 'g', currency: 'USD', ingested: true }],
        },
      ]),
    );
    expect(row.currencies).toEqual(['MXN', 'USD']);
    expect(row.totals).toBeNull();
    expect(row.cheapest).toBeNull();
    expect(row.columns.map((column) => column.shareOfResults)).toEqual([null, null]);
    expect(row.columns.map((column) => column.currency)).toEqual(['MXN', 'USD']);
    expect(cheapestSentence(row)).toBe(
      'Meta bills in MXN and Google in USD, so their costs are not compared and nothing is added up.',
    );
  });

  it('says when only one platform had the result at a cost', () => {
    const row = comparison(
      buildMetrics([
        META_TOTALS,
        {
          ...GOOGLE_TOTALS,
          results_by_kind: [],
          unclassified_spend: 11200,
        },
      ]),
    );
    expect(row.cheapest).toBeNull();
    expect(cheapestSentence(row)).toBe('Only Meta had conversations at a cost in the window.');
  });
});

describe('a platform the producer did not read', () => {
  it('keeps its column with no figures, marked unread, not as several currencies', () => {
    const row = comparison(META_UNREAD);
    expect(row.unread).toEqual(['meta']);
    const meta = row.columns.find((column) => column.platform === 'meta');
    expect(meta).toEqual({
      platform: 'meta',
      currency: null,
      spend: null,
      results: null,
      costPerResult: null,
      shareOfResults: null,
      cheapest: false,
      unread: true,
    });
    expect(row.columns.find((column) => column.platform === 'google_ads')?.unread).toBe(false);
  });

  it('bills the read columns alone: one currency, but no totals and no shares that leave Meta out', () => {
    const row = comparison(META_UNREAD);
    expect(row.currency).toBe('MXN');
    expect(row.totals).toBeNull();
    expect(row.shareOf).toBeNull();
    expect(row.columns.every((column) => column.shareOfResults == null)).toBe(true);
    expect(row.cheapest).toBeNull();
  });

  it('says which platform was not read instead of a billing sentence about its accounts', () => {
    const sentence = cheapestSentence(comparison(META_UNREAD));
    expect(sentence).toBe('Meta was not read in the window, so the platforms are not compared.');
    expect(sentence).not.toContain('several currencies');
  });

  it('still compares two read platforms when a third was not read', () => {
    const frame = buildMetrics([META_UNREAD_TOTALS, GOOGLE_TOTALS, TIKTOK_TOTALS], {
      spend_by_currency: [{ currency: 'MXN', spend: 14500 }],
      portfolios: { counted: 0, excluded: [] },
    });
    const row = comparison(frame);
    expect(row.unread).toEqual(['meta']);
    expect(row.cheapest?.platform).toBe('google_ads');
    expect(row.totals).toBeNull();
    expect(cheapestSentence(row)).toBe(
      'Google gets leads cheapest: $31.40 MXN per lead, against $53.00 MXN on TikTok.',
    );
  });

  it('marks no column unread on a fully read account', () => {
    expect(comparison().unread).toEqual([]);
    expect(comparison().columns.every((column) => !column.unread)).toBe(true);
  });
});

describe('the comparison sentence reads for every result kind', () => {
  type Copy = (key: string, values?: Record<string, string | number>) => string;
  const catalogs = { en, es, 'pt-BR': pt } as const;
  const copy = (locale: keyof typeof catalogs, brandPurchase?: string): Copy => {
    let scale = catalogs[locale] as Record<string, string>;
    const words = brandPurchase ? purchaseWordsOf(brandPurchase) : null;
    if (words) {
      scale = messagesWithPurchaseWords({ scale } as never, words, locale).scale as Record<
        string,
        string
      >;
    }
    return createTranslator({
      locale,
      messages: { scale } as never,
      namespace: 'scale' as never,
    }) as unknown as Copy;
  };
  const onlyMeta = (kind: string): PlatformComparison => ({
    ...comparison(
      buildMetrics([
        META_TOTALS,
        { ...GOOGLE_TOTALS, results_by_kind: [], unclassified_spend: 11200 },
      ]),
    ),
    kind,
  });
  const cheapest = (kind: string): PlatformComparison => ({ ...comparison(), kind });
  const kinds = ['purchases', 'leads', 'conversations'] as const;

  it('names the only platform with a cost, never "bought purchases"', () => {
    const said = kinds.flatMap((kind) =>
      (['es', 'en', 'pt-BR'] as const).map((locale) =>
        cheapestSentence(onlyMeta(kind), copy(locale) as never, locale),
      ),
    );
    expect(said).toEqual([
      'Solo Meta tuvo compras con costo en el período.',
      'Only Meta had purchases at a cost in the window.',
      'Somente Meta teve compras com custo no período.',
      'Solo Meta tuvo clientes potenciales con costo en el período.',
      'Only Meta had leads at a cost in the window.',
      'Somente Meta teve leads com custo no período.',
      'Solo Meta tuvo conversaciones con costo en el período.',
      'Only Meta had conversations at a cost in the window.',
      'Somente Meta teve conversas com custo no período.',
    ]);
  });

  it('names the cheapest platform without "buys purchases"', () => {
    expect(cheapestSentence(cheapest('purchases'), copy('es') as never, 'es')).toStartWith(
      'Google consigue compras al menor costo: ',
    );
    expect(cheapestSentence(cheapest('purchases'), copy('en') as never, 'en')).toStartWith(
      'Google gets purchases cheapest: ',
    );
    expect(cheapestSentence(cheapest('purchases'), copy('pt-BR') as never, 'pt-BR')).toStartWith(
      'Google consegue compras pelo menor custo: ',
    );
  });

  it('uses the brand’s name for a Meta purchase (its Live result setting)', () => {
    expect(
      cheapestSentence(onlyMeta('purchases'), copy('es', 'Tours programados') as never, 'es'),
    ).toBe('Solo Meta tuvo tours programados con costo en el período.');
    expect(
      cheapestSentence(cheapest('purchases'), copy('es', 'Tours programados') as never, 'es'),
    ).toContain('al menor costo: $31.40 MXN por cada tour programado');
  });
});
