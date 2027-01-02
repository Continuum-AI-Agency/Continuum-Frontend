// Live's not-yet state: what /dashboard draws for a brand the Backend has not opened Live to. It
// must never be a dead end: it says why, and it links to the Chat and to connecting accounts.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import dashboardPt from '../../../../messages/dashboard/pt-BR.json';
import { LiveNotOpen } from './LiveNotOpen';

afterEach(cleanup);

const MESSAGES = { es: dashboardEs, en: dashboardEn, 'pt-BR': dashboardPt } as const;

function draw(locale: keyof typeof MESSAGES) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={{ dashboard: MESSAGES[locale] }}
    >
      <LiveNotOpen />
    </NextIntlClientProvider>,
  );
}

describe('LiveNotOpen', () => {
  it('says why in Spanish, with tú, and links to the Chat and to connecting accounts', () => {
    draw('es');
    const root = screen.getByTestId('live-not-open');
    expect(root.getAttribute('data-live-state')).toBe('empty');
    expect(screen.getByText(dashboardEs.live_not_open_title)).toBeTruthy();
    expect(screen.getByText(dashboardEs.live_not_open_body)).toBeTruthy();
    const chat = screen.getByRole('link', { name: dashboardEs.live_not_open_chat });
    expect(chat.getAttribute('href')).toBe('/chat');
    const connect = screen.getByRole('link', { name: dashboardEs.live_not_open_connect });
    expect(connect.getAttribute('href')).toBe('/settings/integrations');
  });

  for (const locale of ['en', 'pt-BR'] as const) {
    it(`speaks ${locale}`, () => {
      draw(locale);
      expect(screen.getByText(MESSAGES[locale].live_not_open_title)).toBeTruthy();
      expect(screen.getByRole('link', { name: MESSAGES[locale].live_not_open_chat })).toBeTruthy();
    });
  }
});
