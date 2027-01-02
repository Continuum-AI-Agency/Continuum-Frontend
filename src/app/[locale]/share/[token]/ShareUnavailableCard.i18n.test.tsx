import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import es from '../../../../../messages/public/es.json';
import { ShareUnavailableCard } from './ShareUnavailableCard';

afterEach(cleanup);

// The reason under "Link unavailable" was an English constant on every locale.
describe('ShareUnavailableCard in Spanish', () => {
  it.each([
    [
      'missing',
      'Este enlace compartido no existe o ya no está disponible.',
      "This share link doesn't exist or is no longer available.",
    ],
    [
      'revoked',
      'Quien creó este enlace compartido lo revocó.',
      'This share link was revoked by its owner.',
    ],
    ['expired', 'Este enlace compartido venció.', 'This share link has expired.'],
  ] as const)('says why a %s link is unavailable in Spanish', (reason, spanish, english) => {
    render(
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ public: es }}>
        <ShareUnavailableCard reason={reason} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('Enlace no disponible')).toBeTruthy();
    expect(screen.getByText(spanish)).toBeTruthy();
    expect(screen.queryByText(english)).toBeNull();
  });
});
