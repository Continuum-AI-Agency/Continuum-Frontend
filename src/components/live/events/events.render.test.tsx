// The events surfaces, drawn from schema-valid synthetic answers (__fixtures__/events.ts): a mark
// opens its detail and its source, the brand's dates panel reads and writes the country and the
// team's own dates, and the session replay moves through its steps. The HTTP client is the only
// stub: it serves the answers and records what the page sends.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { CalendarDays } from '@/components/icons';
import { ApiError } from '@/lib/api/errors';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import {
  COUNTRY_FROM_TIMEZONE,
  COUNTRY_UNSET,
  DETAIL_BUDGET,
  DETAIL_QUINCENA,
  EVENTS_BRAND_ID,
  EVENTS_READ,
  MARK_BARE,
  MARK_BUDGET,
  MARK_QUINCENA,
  OWN_DATE_ID,
  REPLAY,
} from './__fixtures__/events';
import type * as EventsModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];

type Answers = {
  detail: (ref: string) => unknown;
  country: unknown;
  replay: unknown;
  create: (body: unknown) => unknown;
};
const defaults = (): Answers => ({
  detail: (ref) => {
    if (ref === MARK_BUDGET.ref) return { detail: DETAIL_BUDGET };
    if (ref === MARK_QUINCENA.ref) return { detail: DETAIL_QUINCENA };
    throw new ApiError('not found', 404, undefined, { error: 'event_not_found' });
  },
  country: COUNTRY_FROM_TIMEZONE,
  replay: { replay: REPLAY },
  create: () => ({ event: EVENTS_READ.events[0] }),
});
let answers = defaults();

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    const url = new URL(path, 'http://backend.test');
    if (url.pathname === '/api/live/events/detail')
      return answers.detail(url.searchParams.get('ref') ?? '');
    if (url.pathname === '/api/live/events/country') {
      if (method === 'PUT') {
        const { country } = body as { country: string };
        // The Backend remembers the choice: the refetch after the write reads it back.
        answers.country = { country, source: 'setting', timezone: 'America/Mexico_City' };
        return answers.country;
      }
      return answers.country;
    }
    if (url.pathname === '/api/live/events/replay') {
      if (answers.replay === 'fail') throw new Error('boom');
      return answers.replay;
    }
    if (url.pathname === '/api/live/events' && method === 'GET') return EVENTS_READ;
    if (url.pathname === '/api/live/events' && method === 'POST') return answers.create(body);
    if (url.pathname.startsWith('/api/live/events/') && method === 'DELETE')
      return { deleted: true };
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Events: typeof EventsModule;
beforeAll(async () => {
  Events = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  answers = defaults();
});

function Providers({ locale = 'es', children }: { locale?: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        // The shared Live states (states/) speak from the dashboard catalog.
        messages={{ dashboard: locale === 'en' ? dashboardEn : dashboardEs }}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('EventDetailPopover', () => {
  const open = (mark = MARK_BUDGET, locale = 'es') => {
    render(
      <Providers locale={locale}>
        <Events.EventDetailPopover brandId={EVENTS_BRAND_ID} mark={mark}>
          <span>{mark.label}</span>
        </Events.EventDetailPopover>
      </Providers>,
    );
    fireEvent.click(screen.getByTestId('event-mark'));
  };

  it('reads nothing until the mark is touched, then asks for the row its ref names', async () => {
    render(
      <Providers>
        <Events.EventDetailPopover brandId={EVENTS_BRAND_ID} mark={MARK_BUDGET}>
          <span>{MARK_BUDGET.label}</span>
        </Events.EventDetailPopover>
      </Providers>,
    );
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByTestId('event-mark'));
    await screen.findByTestId('event-detail-lines');
    const read = sent.find((s) => s.path.startsWith('/api/live/events/detail'));
    const url = new URL(read?.path ?? '', 'http://backend.test');
    expect(url.searchParams.get('brandId')).toBe(EVENTS_BRAND_ID);
    expect(url.searchParams.get('ref')).toBe(MARK_BUDGET.ref);
    expect(url.searchParams.get('date')).toBe(MARK_BUDGET.date);
    expect(url.searchParams.get('locale')).toBe('es');
  });

  it('shows the detail lines and says where they were read from', async () => {
    open();
    const lines = await screen.findByTestId('event-detail-lines');
    expect(within(lines).getAllByText(/→/)).toHaveLength(2);
    expect(within(lines).getByText('adset-1')).toBeTruthy();
    const source = screen.getByTestId('event-detail-source');
    expect(source.textContent).toContain('Fuente: Optimizer');
    expect(source.textContent).toContain('optimizer_list_actions');
    expect(screen.getByTestId('event-detail-title').textContent).toBe(
      'Presupuesto · Portafolio de prueba',
    );
  });

  it('draws the type icon the caller passes in the detail header', async () => {
    render(
      <Providers>
        <Events.EventDetailPopover brandId={EVENTS_BRAND_ID} mark={MARK_BARE} icon={CalendarDays}>
          <span>{MARK_BARE.label}</span>
        </Events.EventDetailPopover>
      </Providers>,
    );
    fireEvent.click(screen.getByTestId('event-mark'));
    const header = (await screen.findByTestId('event-detail')).querySelector('header');
    expect(header?.querySelector('svg')).not.toBeNull();
  });

  it('shows a country date with its note', async () => {
    open(MARK_QUINCENA);
    await screen.findByTestId('event-detail-lines');
    expect(screen.getByText('Día de pago: el consumo se mueve.')).toBeTruthy();
    expect(screen.getByTestId('event-detail-source').textContent).toContain('live_local_dates');
  });

  it('opens a mark that has no ref with its date and source, and reads nothing', async () => {
    open(MARK_BARE);
    await screen.findByTestId('event-detail');
    expect(screen.getByTestId('event-detail-source').textContent).toContain('Fuente: Equipo');
    expect(screen.getByText('Esta marca no trae más que su fecha y su fuente.')).toBeTruthy();
    expect(sent).toHaveLength(0);
  });

  it('says the source no longer has the mark (404) with no retry, and offers one on a failure', async () => {
    answers.detail = () => {
      throw new ApiError('not found', 404, undefined, { error: 'event_not_found' });
    };
    open();
    expect(await screen.findByText('La fuente ya no tiene esta marca.')).toBeTruthy();
    expect(screen.queryByText('Reintentar')).toBeNull();
    cleanup();

    answers.detail = () => {
      throw new Error('boom');
    };
    open();
    expect(await screen.findByText('No pude leer el detalle de esta marca.')).toBeTruthy();
    expect(screen.getByText('Reintentar')).toBeTruthy();
  });

  it('speaks English when the locale is English and asks the Backend for English', async () => {
    open(MARK_BUDGET, 'en');
    await screen.findByTestId('event-detail-lines');
    expect(screen.getByTestId('event-detail-source').textContent).toContain('Source: Optimizer');
    const read = sent.find((s) => s.path.startsWith('/api/live/events/detail'));
    expect(new URL(read?.path ?? '', 'http://backend.test').searchParams.get('locale')).toBe('en');
  });
});

describe('BrandDatesSettings', () => {
  const NOW = new Date('2026-12-03T12:00:00.000Z');
  const mount = (props: { canEdit?: boolean } = {}) =>
    render(
      <Providers>
        <Events.BrandDatesSettings brandId={EVENTS_BRAND_ID} now={NOW} {...props} />
      </Providers>,
    );

  it("says where the country came from and lists the team's own dates and the country's", async () => {
    mount();
    expect((await screen.findByTestId('brand-country-source')).textContent).toBe(
      'Tomado de la zona horaria de la marca (America/Mexico_City).',
    );
    const own = await screen.findByTestId('own-dates');
    expect(within(own).getAllByRole('listitem')).toHaveLength(1);
    expect(own.textContent).toContain('Venta de aniversario');
    const country = await screen.findByTestId('country-dates');
    // Quincenas are drawn on the charts; the list names the dates a person would not guess.
    expect(country.textContent).toContain('Navidad');
    expect(country.textContent).not.toContain('Quincena');
    const list = sent.find((s) => s.path.startsWith('/api/live/events?'));
    const url = new URL(list?.path ?? '', 'http://backend.test');
    expect(url.searchParams.get('from')).toBe('2026-11-03');
    expect(url.searchParams.get('to')).toBe('2027-02-02');
    expect(url.searchParams.get('country')).toBe('MX');
  });

  it('asks for a country when the timezone names none, and reads no country dates', async () => {
    answers.country = COUNTRY_UNSET;
    mount();
    expect((await screen.findByTestId('brand-country-source')).textContent).toContain('elige uno');
    await screen.findByTestId('own-dates');
    expect(screen.queryByTestId('country-dates')).toBeNull();
    const list = sent.find((s) => s.path.startsWith('/api/live/events?'));
    expect(new URL(list?.path ?? '', 'http://backend.test').searchParams.get('country')).toBeNull();
  });

  it('saves the country the team chooses and says so', async () => {
    mount();
    const trigger = await screen.findByTestId('brand-country');
    fireEvent.click(trigger);
    const option = await screen.findByRole('option', { name: 'Colombia' });
    for (const type of ['pointerDown', 'mouseDown', 'pointerUp', 'mouseUp', 'click'] as const)
      fireEvent[type](option);
    await waitFor(() => expect(sent.some((s) => s.method === 'PUT')).toBe(true));
    expect(sent.find((s) => s.method === 'PUT')?.body).toEqual({
      brandId: EVENTS_BRAND_ID,
      country: 'CO',
    });
    await waitFor(() =>
      expect(screen.getByTestId('brand-country-source').textContent).toBe('Elegido por el equipo.'),
    );
    expect(
      await screen.findByText('Las fechas de Colombia se dibujan en los gráficos.'),
    ).toBeTruthy();
  });

  it('adds an own date: the name goes out in both languages and the form clears', async () => {
    mount();
    await screen.findByTestId('own-dates');
    const form = screen.getByTestId('add-date-form');
    fireEvent.change(within(form).getByLabelText('Fecha'), { target: { value: '2026-12-20' } });
    fireEvent.change(within(form).getByLabelText('Nombre'), {
      target: { value: '  Venta de invierno ' },
    });
    fireEvent.submit(form);
    await waitFor(() => expect(sent.some((s) => s.method === 'POST')).toBe(true));
    expect(sent.find((s) => s.method === 'POST')?.body).toEqual({
      brandId: EVENTS_BRAND_ID,
      type: 'external_date',
      occurredAt: '2026-12-20',
      labelEs: 'Venta de invierno',
      labelEn: 'Venta de invierno',
    });
    await waitFor(() =>
      expect((within(form).getByLabelText('Nombre') as HTMLInputElement).value).toBe(''),
    );
  });

  it('says why an add was refused, in words', async () => {
    answers.create = () => {
      throw new ApiError('exists', 409, undefined, { error: 'event_exists' });
    };
    mount();
    await screen.findByTestId('own-dates');
    const form = screen.getByTestId('add-date-form');
    fireEvent.change(within(form).getByLabelText('Fecha'), { target: { value: '2026-12-12' } });
    fireEvent.change(within(form).getByLabelText('Nombre'), { target: { value: 'Venta' } });
    fireEvent.submit(form);
    expect(await screen.findByText('Esa fecha ya está marcada.')).toBeTruthy();
  });

  it('removes an own date by id', async () => {
    mount();
    const own = await screen.findByTestId('own-dates');
    fireEvent.click(
      within(own).getByRole('button', { name: 'Quitar la fecha Venta de aniversario' }),
    );
    await waitFor(() => expect(sent.some((s) => s.method === 'DELETE')).toBe(true));
    const del = sent.find((s) => s.method === 'DELETE');
    expect(del?.path).toBe(`/api/live/events/${OWN_DATE_ID}?brandId=${EVENTS_BRAND_ID}`);
  });

  it('shows the dates and none of the controls to a role that cannot edit', async () => {
    mount({ canEdit: false });
    const own = await screen.findByTestId('own-dates');
    expect(within(own).queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('add-date-form')).toBeNull();
    expect(screen.getByText('Tu rol puede ver estas fechas pero no cambiarlas.')).toBeTruthy();
  });
});

describe('BrandDatesButton', () => {
  it('opens the brand dates from the header and reads nothing until it is opened', async () => {
    render(
      <Providers>
        <Events.BrandDatesButton brandId={EVENTS_BRAND_ID} />
      </Providers>,
    );
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByTestId('brand-dates-button'));
    expect(await screen.findByTestId('brand-dates-settings')).toBeTruthy();
    await screen.findByTestId('own-dates');
    expect(sent.some((s) => s.path.startsWith('/api/live/events/country'))).toBe(true);
  });
});

describe('SessionReplay', () => {
  const mount = (props: Partial<Parameters<typeof Events.SessionReplay>[0]> = {}) =>
    render(
      <Providers>
        <Events.SessionReplay brandId={EVENTS_BRAND_ID} sessionId="session-demo" {...props} />
      </Providers>,
    );
  const current = () => screen.getByTestId('replay-current').textContent ?? '';
  const canvas = () =>
    within(screen.getByTestId('replay-canvas'))
      .getAllByRole('listitem')
      .map((li) => li.textContent);

  it('starts on the first step with the canvas as it stood, and asks for this session only', async () => {
    mount();
    await screen.findByTestId('session-replay');
    expect(current()).toContain('Paso 1 de 5');
    expect(current()).toContain('Colocó «Costo por lead»');
    expect(current()).toContain('El costo por lead subió.');
    expect(canvas()).toEqual(['Costo por lead']);
    const read = sent.find((s) => s.path.startsWith('/api/live/events/replay'));
    const url = new URL(read?.path ?? '', 'http://backend.test');
    expect(url.searchParams.get('sessionId')).toBe('session-demo');
  });

  it('moves a step at a time and draws the canvas after each step', async () => {
    mount();
    await screen.findByTestId('session-replay');
    expect((screen.getByTestId('replay-previous') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('replay-next'));
    expect(canvas()).toEqual(['Costo por lead', 'Gasto']);
    fireEvent.click(screen.getByTestId('replay-next'));
    expect(current()).toContain('Cambió el rango de «Costo por lead»');
    fireEvent.click(screen.getByTestId('replay-next'));
    fireEvent.click(screen.getByTestId('replay-next'));
    expect(current()).toContain('Paso 5 de 5');
    expect(canvas()).toEqual(['Costo por lead']);
    expect((screen.getByTestId('replay-next') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('replay-previous'));
    expect(canvas()).toEqual(['Costo por lead', 'Gasto']);
  });

  it('jumps to a step from the list of all steps', async () => {
    mount();
    const list = await screen.findByTestId('replay-steps');
    fireEvent.click(within(list).getByText('Propuso: Bajar el presupuesto'));
    expect(current()).toContain('Paso 4 de 5');
    const row = list.querySelector('[data-step="3"]');
    expect(row?.getAttribute('aria-current')).toBe('step');
  });

  it('plays through the steps and stops on the last, then plays again from the start', async () => {
    mount({ intervalMs: 10 });
    await screen.findByTestId('session-replay');
    fireEvent.click(screen.getByTestId('replay-play'));
    await waitFor(() => expect(current()).toContain('Paso 5 de 5'));
    await waitFor(() =>
      expect(screen.getByTestId('replay-play').getAttribute('aria-label')).toBe('Reproducir'),
    );
    fireEvent.click(screen.getByTestId('replay-play'));
    await waitFor(() => expect(current()).toContain('Paso 5 de 5'));
  });

  it('opens a module the session placed', async () => {
    const opened: string[] = [];
    mount({ onOpenModule: (id) => opened.push(id) });
    await screen.findByTestId('session-replay');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir: Costo por lead' }));
    expect(opened).toEqual(['00000000-0000-4000-8000-000000000001']);
  });

  it('says a session left nothing, and offers a retry when the read fails', async () => {
    answers.replay = { replay: { ...REPLAY, steps: [], from: null, to: null, moduleCount: 0 } };
    mount();
    expect((await screen.findByTestId('replay-empty')).textContent).toBe(
      'Esta sesión no dejó nada en el lienzo.',
    );
    cleanup();
    answers.replay = 'fail';
    mount();
    // The read retries once (a one second backoff) before it says it failed.
    expect(
      await screen.findByText('No pude leer el repaso de esta sesión.', {}, { timeout: 4000 }),
    ).toBeTruthy();
    expect(screen.getByText('Reintentar')).toBeTruthy();
  });
});
