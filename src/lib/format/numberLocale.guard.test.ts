import { describe, expect, it } from 'bun:test';
import path from 'node:path';
import { rawNumberFormats, rawNumberFormatsIn } from './numberLocale.guard';

// Files another agent's open branch was changing on 2026-12-31, left for that branch to land.
// A count may only go down: a new raw format anywhere else, or one more here, fails.
const KNOWN: Record<string, number> = {
  // FE #269 (organic agent flow) changes this card.
  'src/components/organic/agent/BulkPlanCard.tsx': 1,
  // `formatMetric` takes next-intl's formatter and is shared with OrganicResultCard (FE #292).
  'src/components/organic/agent/DailyMetricPlot.tsx': 3,
  // qa-fix-metrics changes the upload refusal copy.
  'src/lib/library/uploadRefusalPresentation.ts': 1,
};

const kinds = (source: string, file = 'x.tsx') =>
  rawNumberFormatsIn(source, file).map((found) => found.kind);

describe('rawNumberFormatsIn', () => {
  it('reports a UI locale handed straight to Intl, which prints Spain marks for "es"', () => {
    expect(kinds('new Intl.NumberFormat(locale).format(1)')).toEqual(['Intl.NumberFormat']);
    expect(kinds('Intl.NumberFormat(uiLocale, { maximumFractionDigits: 0 })')).toEqual([
      'Intl.NumberFormat',
    ]);
    expect(kinds('count.toLocaleString(uiLocale)')).toEqual(['toLocaleString']);
    expect(kinds("new Intl.NumberFormat('es').format(1)")).toEqual(['Intl.NumberFormat']);
    expect(kinds("value.toLocaleString('es-ES')")).toEqual(['toLocaleString']);
    expect(kinds('<NumberFlow locales={uiLocale} value={1} />')).toEqual(['locales prop']);
  });

  it('reports the browser default and next-intl number formatting, which follow "es" too', () => {
    expect(kinds('value.toLocaleString()')).toEqual(['toLocaleString']);
    expect(kinds('new Intl.NumberFormat(undefined, { notation: "compact" })')).toEqual([
      'Intl.NumberFormat',
    ]);
    expect(kinds('const format = useFormatter(); format.number(3)')).toEqual(['format.number']);
    expect(
      kinds(
        'function f(formatter: ReturnType<typeof useFormatter>) { return formatter.number(3) }',
      ),
    ).toEqual(['format.number']);
  });

  it('passes a tag routed through intlNumberLocale or a literal that is not a Spain one', () => {
    expect(kinds('new Intl.NumberFormat(intlNumberLocale(locale))')).toEqual([]);
    expect(
      kinds('n.toLocaleString(intlNumberLocale(uiLocale), { maximumFractionDigits: 1 })'),
    ).toEqual([]);
    expect(kinds("new Intl.NumberFormat('en-US')")).toEqual([]);
    expect(kinds("n.toLocaleString('es-MX')")).toEqual([]);
    expect(kinds("new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US')")).toEqual([]);
    expect(kinds('const tag = intlNumberLocale(locale); new Intl.NumberFormat(tag)')).toEqual([]);
    expect(
      kinds("const TAGS = { es: 'es-MX', en: 'en-US' } as const; n.toLocaleString(TAGS[locale])"),
    ).toEqual([]);
    expect(
      kinds(
        "function tagOf(l: string) { return l === 'es' ? 'es-MX' : 'en-US' } new Intl.NumberFormat(tagOf(x))",
      ),
    ).toEqual([]);
    expect(kinds('<NumberFlow locales={intlNumberLocale(uiLocale)} value={1} />')).toEqual([]);
  });

  it('reports a compact Intl format in the screen tag, which Spanish writes "12.5 k"', () => {
    expect(
      kinds("new Intl.NumberFormat(intlNumberLocale(locale), { notation: 'compact' })"),
    ).toEqual(['compact']);
    expect(kinds("intlNumberFormat(locale, { notation: 'compact' })")).toEqual([]);
  });

  it('reports money in the screen tag, which Spanish Intl writes "USD 2.50" for dollars', () => {
    expect(
      kinds(
        "new Intl.NumberFormat(intlNumberLocale(locale), { style: 'currency', currency: 'USD' })",
      ),
    ).toEqual(['currency']);
    expect(
      kinds(
        "new Intl.NumberFormat(intlNumberLocale(locale), kind === 'money' ? { style: 'currency', currency } : {})",
      ),
    ).toEqual(['currency']);
    expect(
      kinds("n.toLocaleString(intlNumberLocale(locale), { style: 'currency', currency: 'EUR' })"),
    ).toEqual(['currency']);
    expect(kinds("intlNumberFormat(locale, { style: 'currency', currency: 'USD' })")).toEqual([]);
    expect(kinds("new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })")).toEqual(
      [],
    );
  });

  it('still reports a ternary with a Spain branch', () => {
    expect(kinds("new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-US')")).toEqual([
      'Intl.NumberFormat',
    ]);
  });

  it('leaves dates alone', () => {
    expect(kinds('new Date(iso).toLocaleString(uiLocale)')).toEqual([]);
    expect(kinds('const at = new Date(iso); at.toLocaleString(uiLocale)')).toEqual([]);
    expect(kinds('function f(when: Date) { return when.toLocaleString(locale) }')).toEqual([]);
    expect(kinds("moment.toLocaleString(locale, { month: 'short' })")).toEqual([]);
  });

  it('parses TypeScript without JSX in a .ts file', () => {
    expect(kinds('const n = <number>value; n.toLocaleString(locale)', 'x.ts')).toEqual([
      'toLocaleString',
    ]);
  });
});

describe('number formats in src', () => {
  it('has no new raw "es" number format: route the tag through intlNumberLocale', () => {
    const found = rawNumberFormats(path.join(import.meta.dir, '../..'));
    const perFile = new Map<string, number>();
    for (const { file } of found) perFile.set(file, (perFile.get(file) ?? 0) + 1);
    const over = [...perFile].filter(([file, count]) => count > (KNOWN[file] ?? 0));
    const detail = found
      .filter(({ file }) => over.some(([name]) => name === file))
      .map(({ file, line, kind }) => `${file}:${line} ${kind}`);
    expect(detail).toEqual([]);
    // Reads every source file: seconds on a busy machine.
  }, 60_000);
});
