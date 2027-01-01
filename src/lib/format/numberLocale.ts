// The Intl tag a screen's digits are written in. A Spanish screen writes them the Mexican way
// (owner, 2026-12-29: "1,200 · $30,000 · −10%"), as Live does (`liveNumberLocale` in the
// contracts): bare "es" would print Spain's marks instead ("32.270", "60,0 %"). Every other tag
// keeps its own marks ("en" → "1,200"; "pt-BR" → "1.200,5").
export function intlNumberLocale(locale: string): string {
  return locale === 'es' ? 'es-MX' : locale;
}

// Mexico's marks, with two spellings Intl's Latin American data gets wrong for this product:
// - compact thousands read "mil" as Live spells them ("48.2 mil", `formatLiveCompact` in the
//   contracts) where Intl writes "48.2 k";
// - a foreign currency reads as the rest of the product spells money (src/lib/money/display.ts):
//   its symbol before the figure and its code after ("$2.50 USD", "€40.00 EUR"), where Intl writes
//   "USD 2.50". The peso keeps Intl's "$2.50"; a currency with no symbol of its own keeps the code
//   alone ("1,234.50 CHF").
// `format` stays bound, as Intl's own getter is, so `values.map(formatter.format)` still works.
const ISO_CODE = /^[A-Z]{3}$/;
const glyphs = new Map<string, string | null>();

/** The currency's own narrow symbol ("$", "€", "R$"), or null when it only has its code.
 *  The same answer as `currencyGlyph` in @continuum/contracts, kept here so number formatting
 *  does not pull the contracts barrel into every bundle that prints a figure. */
function glyphOf(code: string): string | null {
  if (glyphs.has(code)) return glyphs.get(code) ?? null;
  let glyph: string | null = null;
  try {
    const part = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((one) => one.type === 'currency')?.value;
    glyph = part && part !== code && !ISO_CODE.test(part) ? part : null;
  } catch {
    glyph = null;
  }
  glyphs.set(code, glyph);
  return glyph;
}

const isBlank = (part: Intl.NumberFormatPart | undefined) =>
  part?.type === 'literal' && part.value.trim() === '';

/** Intl's "USD 1,234.50" parts as "$1,234.50 USD": the symbol before the first digit (after the
 *  sign, so a debit reads "-$1,234.50 USD"), the code last. */
function codeAfter(parts: Intl.NumberFormatPart[], code: string): Intl.NumberFormatPart[] {
  const glyph = glyphOf(code);
  const kept = parts.filter(
    (part, index) =>
      part.type !== 'currency' &&
      !(
        isBlank(part) &&
        (parts[index - 1]?.type === 'currency' || parts[index + 1]?.type === 'currency')
      ),
  );
  const first = kept.findIndex((part) => ['integer', 'nan', 'infinity'].includes(part.type));
  if (glyph && first >= 0) kept.splice(first, 0, { type: 'currency', value: glyph });
  return [...kept, { type: 'literal', value: ' ' }, { type: 'currency', value: code }];
}

class SpanishNumberFormat extends Intl.NumberFormat {
  private readonly foreignCode: string | null;

  constructor(locale: string, options?: Intl.NumberFormatOptions) {
    super(locale, options);
    const code = options?.style === 'currency' ? (options.currency?.toUpperCase() ?? null) : null;
    this.foreignCode = code && code !== 'MXN' ? code : null;
    this.format = this.format.bind(this);
  }

  override format(value: number | bigint): string {
    return this.formatToParts(value)
      .map((part) => part.value)
      .join('');
  }

  override formatToParts(value: number | bigint): Intl.NumberFormatPart[] {
    const parts = super
      .formatToParts(value)
      .map((part) =>
        part.type === 'compact' && /^k$/i.test(part.value) ? { ...part, value: 'mil' } : part,
      );
    return this.foreignCode ? codeAfter(parts, this.foreignCode) : parts;
  }
}

/** `new Intl.NumberFormat` in the screen's marks (intlNumberLocale), for compact figures and
 *  foreign money too. */
export function intlNumberFormat(
  locale: string,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const tag = intlNumberLocale(locale);
  const needsSpelling = options?.notation === 'compact' || options?.style === 'currency';
  return needsSpelling && tag.toLowerCase().startsWith('es')
    ? new SpanishNumberFormat(tag, options)
    : new Intl.NumberFormat(tag, options);
}
