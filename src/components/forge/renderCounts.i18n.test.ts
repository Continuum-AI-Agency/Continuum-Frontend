/**
 * The render button and the confirm dialog's title count rows and files in the person's language:
 * a Spanish Forge said «Renderizar 1 row · 3 files».
 */

import { describe, expect, test } from 'bun:test';
import { createTranslator } from 'next-intl';
import en from '../../../messages/forge/en.json';
import es from '../../../messages/forge/es.json';
import pt from '../../../messages/forge/pt-BR.json';

const catalogs = { en, es, 'pt-BR': pt } as const;

const expected = {
  en: ['Render 1 row · 3 files', 'Render 2 rows · 1 file', 'Render 3 files', '2 ad replacements'],
  es: [
    'Renderizar 1 fila · 3 archivos',
    'Renderizar 2 filas · 1 archivo',
    'Renderizar 3 archivos',
    '2 reemplazos de anuncio',
  ],
  'pt-BR': [
    'Renderizar 1 linha · 3 arquivos',
    'Renderizar 2 linhas · 1 arquivo',
    'Renderizar 3 arquivos',
    '2 substituições de anúncio',
  ],
} as const;

describe('render counts', () => {
  for (const locale of ['en', 'es', 'pt-BR'] as const) {
    test(`${locale}: rows and files are counted in the catalog's own words`, () => {
      const t = createTranslator({
        locale,
        messages: { forge: catalogs[locale] },
        namespace: 'forge',
      });
      expect([
        t('renderRowsFiles', { rows: 1, files: 3 }),
        t('renderRowsFiles', { rows: 2, files: 1 }),
        t('renderFiles', { files: 3 }),
        t('adReplacementsCount', { count: 2 }),
      ]).toEqual([...expected[locale]]);
    });
  }
});
