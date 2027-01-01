// The Intl tag a screen's digits are written in. A Spanish screen writes them the Mexican way
// (owner, 2026-12-29: "1,200 · $30,000 · −10%"), as Live does (`liveNumberLocale` in the
// contracts): bare "es" would print Spain's marks instead ("32.270", "60,0 %"). Every other tag
// keeps its own marks ("en" → "1,200"; "pt-BR" → "1.200,5").
export function intlNumberLocale(locale: string): string {
  return locale === 'es' ? 'es-MX' : locale;
}

// Mexico's marks, with compact thousands spelled "mil" as Live spells them ("48.2 mil",
// `formatLiveCompact` in the contracts) where Intl's Latin American data writes "48.2 k".
// `format` stays bound, as Intl's own getter is, so `values.map(formatter.format)` still works.
class SpanishCompactFormat extends Intl.NumberFormat {
  constructor(locale: string, options?: Intl.NumberFormatOptions) {
    super(locale, options);
    this.format = this.format.bind(this);
  }

  override format(value: number | bigint): string {
    return this.formatToParts(value)
      .map((part) => part.value)
      .join('');
  }

  override formatToParts(value: number | bigint): Intl.NumberFormatPart[] {
    return super
      .formatToParts(value)
      .map((part) =>
        part.type === 'compact' && /^k$/i.test(part.value) ? { ...part, value: 'mil' } : part,
      );
  }
}

/** `new Intl.NumberFormat` in the screen's marks (intlNumberLocale), for compact figures too. */
export function intlNumberFormat(
  locale: string,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const tag = intlNumberLocale(locale);
  return options?.notation === 'compact' && tag.toLowerCase().startsWith('es')
    ? new SpanishCompactFormat(tag, options)
    : new Intl.NumberFormat(tag, options);
}
