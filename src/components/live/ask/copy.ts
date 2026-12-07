// The words the "ask about this" field says, in the two languages Live ships in. The question the
// person types and the selection's labels come from the module itself and are never translated.

import { useLocale } from 'next-intl';

export type AskLocale = 'es' | 'en';

export function askLocaleOf(locale: string | null | undefined): AskLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useAskLocale(): AskLocale {
  return askLocaleOf(useLocale());
}

type AskCopy = {
  /** The field's own words: its label and its placeholder. */
  askAboutThis: string;
  submit: string;
  clear: string;
  selected: (count: number) => string;
  invalid: string;
};

const COPY: Record<AskLocale, AskCopy> = {
  es: {
    askAboutThis: 'Preguntar sobre esto',
    submit: 'Preguntar',
    clear: 'Quitar selección',
    selected: (count) =>
      count === 1 ? '1 elemento seleccionado' : `${count} elementos seleccionados`,
    invalid: 'No se pudo preparar la selección. Vuelve a elegirla.',
  },
  en: {
    askAboutThis: 'Ask about this',
    submit: 'Ask',
    clear: 'Clear selection',
    selected: (count) => (count === 1 ? '1 item selected' : `${count} items selected`),
    invalid: 'The selection could not be prepared. Select it again.',
  },
};

export const askCopyFor = (locale: AskLocale): AskCopy => COPY[locale];
export const useAskCopy = (): AskCopy => askCopyFor(useAskLocale());
