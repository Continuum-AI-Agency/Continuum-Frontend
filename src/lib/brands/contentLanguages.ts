/**
 * The languages a brand's posts can be written in. The value goes to the copywriter as its
 * instruction, so it is chosen from this list, never typed: free text there is a prompt. A
 * language is stored by its English name ('Spanish (Colombia)') so the stored value does not
 * depend on the UI language of whoever saved it, and is shown in each reader's own.
 */
const LANGUAGE_CODES = [
  'es-CO',
  'es-MX',
  'es-AR',
  'es-CL',
  'es-PE',
  'es-ES',
  'es-US',
  'es',
  'en-US',
  'en-GB',
  'en',
  'pt-BR',
  'pt-PT',
  'fr',
  'fr-CA',
  'de',
  'it',
  'nl',
  'ca',
  'pl',
  'ja',
  'ko',
  'zh-Hans',
  'zh-Hant',
  'ar',
  'hi',
];

export type ContentLanguageOption = { value: string; label: string };

function languageNames(locale: string): (code: string) => string {
  try {
    const names = new Intl.DisplayNames([locale], { type: 'language' });
    return (code) => {
      const name = names.of(code) ?? code;
      return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
    };
  } catch {
    return (code) => code;
  }
}

export function contentLanguageOptions(locale: string): ContentLanguageOption[] {
  const stored = languageNames('en');
  const shown = languageNames(locale);
  return LANGUAGE_CODES.map((code) => ({ value: stored(code), label: shown(code) }));
}

export function isContentLanguage(value: string): boolean {
  return contentLanguageOptions('en').some((option) => option.value === value);
}
