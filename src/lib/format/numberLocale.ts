// The Intl tag a screen's digits are written in. A Spanish screen writes them the Mexican way
// (owner, 2026-12-29: "1,200 · $30,000 · −10%"), as Live does (`liveNumberLocale` in the
// contracts): bare "es" would print Spain's marks instead ("32.270", "60,0 %"). Every other tag
// keeps its own marks ("en" → "1,200"; "pt-BR" → "1.200,5").
export function intlNumberLocale(locale: string): string {
  return locale === 'es' ? 'es-MX' : locale;
}
