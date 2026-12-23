// Live speaks the brand's language, not the reader's: an English account on a Spanish brand reads
// the Live header, its menu, the sidebar, the chat's copy hooks and its numbers in Spanish, while
// what sits outside the Live subtree keeps English, and every /api/live call asks for Spanish.
// Stand-ins: the HTTP client (holds every read open), realtime, and the brand switcher.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider, useFormatter, useTranslations } from 'next-intl';
import { BRAND_ID } from './__fixtures__/canvas';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('@/lib/api/http', () => {
  const request = () => new Promise(() => {});
  return { request, http: { request } };
});
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));
mock.module('@/hooks/useSwitchBrand', () => ({
  useSwitchBrand: () => async (brandId: string) => ({
    switched: false,
    prevBrandId: brandId,
    redirected: false,
  }),
}));

const NAMESPACES = ['common', 'navigation', 'organic', 'scale', 'dashboard', 'competitor'] as const;
const catalogs = async (locale: 'en' | 'es') =>
  Object.fromEntries(
    await Promise.all(
      NAMESPACES.map(async (ns) => [
        ns,
        (await import(`../../../../messages/${ns}/${locale}.json`)).default,
      ]),
    ),
  );
const EN = await catalogs('en');
const ES = await catalogs('es');

let LiveLocaleProvider: typeof import('./LiveLocaleProvider').LiveLocaleProvider;
let LiveCanvasLanguage: typeof import('./LiveLocaleProvider').LiveCanvasLanguage;
let useLiveCanvasLocale: typeof import('./LiveLocaleProvider').useLiveCanvasLocale;
let LiveHeader: typeof import('../header/LiveHeader').LiveHeader;
let LiveTabs: typeof import('../header/LiveTabs').LiveTabs;
let LiveContextProvider: typeof import('./LiveContext').LiveContextProvider;
let useChatCopy: typeof import('../composer/copy').useChatCopy;
let liveLocaleHeaders: typeof import('@/lib/live/requestLocale').liveLocaleHeaders;
beforeAll(async () => {
  ({ LiveLocaleProvider, LiveCanvasLanguage, useLiveCanvasLocale } = await import(
    './LiveLocaleProvider'
  ));
  ({ LiveHeader } = await import('../header/LiveHeader'));
  ({ LiveTabs } = await import('../header/LiveTabs'));
  ({ LiveContextProvider } = await import('./LiveContext'));
  ({ useChatCopy } = await import('../composer/copy'));
  ({ liveLocaleHeaders } = await import('@/lib/live/requestLocale'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

/** What the app chrome outside Live says, in the account's language. */
function AccountChrome() {
  const t = useTranslations('dashboard');
  return <p data-testid="account-chrome">{t('live_canvases_now')}</p>;
}

/** A card's copy hook and number formatting, the way Live's modules read them. */
function LiveProbe() {
  const copy = useChatCopy();
  const format = useFormatter();
  return (
    <p data-testid="live-probe">
      {copy.startFresh} · {format.number(12345.5)}
    </p>
  );
}

function Page({ brandLocale }: { brandLocale: 'es' | 'en' }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={EN}>
        <AccountChrome />
        <LiveLocaleProvider locale={brandLocale} messages={brandLocale === 'es' ? ES : EN}>
          <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
            <LiveTabs onOpenCanvas={() => {}} onShowSessions={() => {}} onOpenExecute={() => {}} />
            <LiveHeader brandId={BRAND_ID} onOpenCanvas={() => {}} onChatOpenChange={() => {}} />
            <LiveProbe />
          </LiveContextProvider>
        </LiveLocaleProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const text = (testId: string) => screen.getByTestId(testId).textContent;

describe('LiveLocaleProvider', () => {
  it('renders Live in Spanish for an English account on a Spanish brand', async () => {
    render(<Page brandLocale="es" />);
    // Outside Live: the account's English.
    expect(text('account-chrome')).toBe('Now');
    // The panel tabs, bar 2's tools and its "…" menu.
    expect(text('live-tab-now')).toBe('Ahora');
    expect(text('live-tab-execute')).toBe('Ejecutar');
    expect(screen.getByTestId('live-tabs').getAttribute('aria-label')).toBe('Paneles');
    expect(screen.getByTestId('live-header-tools').getAttribute('aria-label')).toBe(
      'Herramientas de Live',
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    const menu = await screen.findByTestId('live-header-menu-panel');
    expect(within(menu).getByTestId('live-menu-save').textContent).toBe('Guardar una copia');
    expect(within(menu).getByTestId('live-menu-add-module').textContent).toBe(
      'Agregar móduloBiblioteca',
    );
    // A copy hook and a number, as a card reads them.
    expect(text('live-probe')).toBe('Empezar de cero · 12.345,5');
  });

  it('asks the Backend in the brand language on every Live call while it is mounted', () => {
    const view = render(<Page brandLocale="es" />);
    expect(liveLocaleHeaders('/api/live/now?brandId=x')).toEqual({ 'Accept-Language': 'es' });
    expect(liveLocaleHeaders('/api/live/ops')).toEqual({ 'Accept-Language': 'es' });
    // Only Live's routes: the rest of the app keeps the browser's own header.
    expect(liveLocaleHeaders('/api/organic/agent')).toEqual({});
    expect(liveLocaleHeaders('/api/liveness')).toEqual({});
    view.unmount();
    expect(liveLocaleHeaders('/api/live/now')).toEqual({});
  });

  it('an English brand reads Live in English', () => {
    render(<Page brandLocale="en" />);
    expect(text('live-tab-now')).toBe('Now');
    expect(text('live-probe')).toBe('Start fresh · 12,345.5');
    expect(liveLocaleHeaders('/api/live/now')).toEqual({ 'Accept-Language': 'en' });
  });
});

/** What the canvas's own language says to a component outside the canvas (the chrome). */
function CanvasLocaleProbe() {
  return <p data-testid="canvas-locale">{useLiveCanvasLocale('en')}</p>;
}

/** The chrome in the reader's language, the canvas in the brand's (owner, 2026-12-16). */
function TwoLanguages({ reader, brand }: { reader: 'es' | 'en'; brand: 'es' | 'en' }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <LiveLocaleProvider
        locale={reader}
        messages={reader === 'es' ? ES : EN}
        canvas={{ locale: brand, messages: brand === 'es' ? ES : EN }}
      >
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <LiveTabs onOpenCanvas={() => {}} onShowSessions={() => {}} onOpenExecute={() => {}} />
          <CanvasLocaleProbe />
          <div data-testid="canvas">
            <LiveCanvasLanguage>
              <LiveProbe />
            </LiveCanvasLanguage>
          </div>
        </LiveContextProvider>
      </LiveLocaleProvider>
    </QueryClientProvider>
  );
}

describe('the canvas in the brand’s language, the chrome in the reader’s (2026-12-16)', () => {
  it('an English reader on a Spanish brand: English chrome, a Spanish canvas', () => {
    render(<TwoLanguages reader="en" brand="es" />);
    expect(text('live-tab-now')).toBe('Now');
    expect(within(screen.getByTestId('canvas')).getByTestId('live-probe').textContent).toBe(
      'Empezar de cero · 12.345,5',
    );
    expect(text('canvas-locale')).toBe('es');
    // The reader's language is what Live's routes answer themselves in; no module is written in it.
    expect(liveLocaleHeaders('/api/live/now')).toEqual({ 'Accept-Language': 'en' });
  });

  it('a Spanish reader on an English brand: Spanish chrome, an English canvas', () => {
    render(<TwoLanguages reader="es" brand="en" />);
    expect(text('live-tab-now')).toBe('Ahora');
    expect(within(screen.getByTestId('canvas')).getByTestId('live-probe').textContent).toBe(
      'Start fresh · 12,345.5',
    );
  });

  it('the language toggle changes the chrome only: the canvas stays in the brand’s', () => {
    const view = render(<TwoLanguages reader="en" brand="es" />);
    const canvas = () => within(screen.getByTestId('canvas')).getByTestId('live-probe').textContent;
    const before = canvas();
    view.rerender(<TwoLanguages reader="es" brand="es" />);
    expect(text('live-tab-now')).toBe('Ahora');
    expect(canvas()).toBe(before);
  });
});
