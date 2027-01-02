import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import en from '../../../../../messages/scale/en.json';
import es from '../../../../../messages/scale/es.json';
import pt from '../../../../../messages/scale/pt-BR.json';
import { FieldProvenancePill } from './FieldProvenancePill';

afterEach(cleanup);

describe('field provenance pill localization', () => {
  it.each([
    ['en', en, 'You gave this', 'Jaina asks'],
    ['es', es, 'Lo indicaste tú', 'Jaina pregunta'],
    ['pt-BR', pt, 'Você informou', 'Jaina pergunta'],
  ] as const)('says who set the field in %s', (locale, messages, gave, asks) => {
    render(
      <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{ scale: messages }}>
        <FieldProvenancePill provenance="user_gave" />
        <FieldProvenancePill provenance="jaina_asks" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(gave)).toBeTruthy();
    expect(screen.getByText(asks)).toBeTruthy();
  });

  it('shows no English on a Spanish screen', () => {
    render(
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ scale: es }}>
        <FieldProvenancePill provenance="user_gave" />
        <FieldProvenancePill provenance="jaina_filled" />
        <FieldProvenancePill provenance="jaina_asks" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('Jaina lo completó')).toBeTruthy();
    expect(screen.queryByText('You gave this')).toBeNull();
    expect(screen.queryByText('Jaina filled this')).toBeNull();
    expect(screen.queryByText('Jaina asks')).toBeNull();
    expect(screen.getAllByTestId('field-provenance-pill')[0]?.getAttribute('title')).toBe(
      'Lo definiste tú, en el chat o en el lienzo.',
    );
  });
});
