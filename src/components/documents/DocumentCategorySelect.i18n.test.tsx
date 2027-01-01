import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import en from '../../../messages/common/en.json';
import es from '../../../messages/common/es.json';
import pt from '../../../messages/common/pt-BR.json';
import { DocumentCategorySelect } from './DocumentCategorySelect';

afterEach(cleanup);

// Brand Intelligence showed the stored category key («brand_guidelines», «creative_strategy») on
// each document's tag: Base UI's SelectValue prints the raw value unless it gets the labels.
describe('DocumentCategorySelect trigger', () => {
  for (const [locale, common, guidelines, strategy] of [
    ['es', es, 'Lineamientos de marca', 'Estrategia creativa'],
    ['en', en, en.m_aa9c2f0e93, en.m_8811df6a28],
    ['pt-BR', pt, pt.m_aa9c2f0e93, pt.m_8811df6a28],
  ] as const) {
    it(`${locale}: names the chosen category, never its key`, () => {
      for (const [value, label] of [
        ['brand_guidelines', guidelines],
        ['creative_strategy', strategy],
      ] as const) {
        const { container, unmount } = render(
          <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{ common }}>
            <DocumentCategorySelect value={value} onChange={() => {}} />
          </NextIntlClientProvider>,
        );
        const shown = container.querySelector('[data-slot="select-value"]')?.textContent;
        expect(shown).toBe(label);
        expect(shown).not.toContain('_');
        unmount();
      }
    });
  }
});
