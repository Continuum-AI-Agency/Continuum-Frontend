import { describe, expect, test } from 'bun:test';
import { createTranslator } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import en from '../../../messages/competitor/en.json';
import es from '../../../messages/competitor/es.json';
import pt from '../../../messages/competitor/pt-BR.json';
import { competitorSearchErrorCopy } from './CompetitorTagInput';

const CATALOGS = { en, es, 'pt-BR': pt } as const;
type Locale = keyof typeof CATALOGS;
const copy = (error: unknown, locale: Locale) =>
  competitorSearchErrorCopy(
    error,
    createTranslator({
      locale,
      messages: { competitor: CATALOGS[locale] },
      namespace: 'competitor',
    }) as unknown as Parameters<typeof competitorSearchErrorCopy>[1],
  );

const SPELLING: Record<Locale, string> = {
  en: 'Check the spelling',
  es: 'Revisa cómo está escrito',
  'pt-BR': 'Confira como está escrito',
};
const TRY_AGAIN: Record<Locale, string> = {
  en: 'Try again',
  es: 'Inténtalo de nuevo',
  'pt-BR': 'Tente de novo',
};

describe('competitorSearchErrorCopy', () => {
  for (const locale of Object.keys(CATALOGS) as Locale[]) {
    test(`asks to check the spelling only when the account was not found (${locale})`, () => {
      const notFound = new ApiError('missing', 404);
      expect(copy(notFound, locale)).toContain(SPELLING[locale]);

      for (const failure of [new TypeError('Failed to fetch'), new ApiError('down', 500)]) {
        expect(copy(failure, locale)).not.toContain(SPELLING[locale]);
        expect(copy(failure, locale)).toContain(TRY_AGAIN[locale]);
      }
    });
  }
});
