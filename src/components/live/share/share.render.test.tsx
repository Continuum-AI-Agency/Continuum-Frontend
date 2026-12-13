// Lane S's surfaces drawn in happy-dom from invented shape fixtures (no client data: the Frontend
// repo is public). The HTTP client is the only stub; it records what the components send.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_COMPARE_ARG,
  type LiveCompareLink,
  type LiveEnvelope,
  type LiveModule,
  type LiveSnapshotPublicResponse,
  liveCanvasPulseResponseSchema,
  liveReady,
  liveSnapshotPublicResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type * as ShareModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BRAND = '11111111-1111-4111-8111-111111111111';
const CANVAS = '22222222-2222-4222-8222-222222222222';

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];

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
    const url = new URL(path, 'http://x');
    if (method === 'PATCH' && url.pathname.endsWith('/visibility')) {
      return { module: { ...STRIP, visibility: (body as { visibility: string }).visibility } };
    }
    if (method === 'GET' && url.pathname === '/api/live/snapshots') return { snapshots: [] };
    if (url.pathname === `/api/live/canvases/${CANVAS}/pulse`) {
      if (method === 'GET') return { canvasId: CANVAS, schedule: null, canManageSchedule: true };
      if (method === 'PUT')
        return liveCanvasPulseResponseSchema.parse({
          canvasId: CANVAS,
          schedule: pulseOf(body),
          canManageSchedule: true,
        });
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

const USER = '55555555-5555-4555-8555-555555555555';

/** The canvas pulse the Backend answers for a PUT: the request plus its server fields. */
function pulseOf(body: unknown) {
  const { brandId, ...rest } = body as Record<string, unknown>;
  return {
    brandId,
    canvasId: CANVAS,
    ...rest,
    visibility: 'client',
    enabled: true,
    nextRunAt: '2026-12-07T15:00:00.000Z',
    lastRunAt: null,
    lastError: null,
    updatedAt: '2026-12-04T12:00:00.000Z',
  };
}

let Share: typeof ShareModule;
beforeAll(async () => {
  Share = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

const ready = <T,>(data: T): LiveEnvelope<unknown> =>
  liveReady({ surface: 'rpc' }, data, '2026-12-04T12:00:00.000Z');

function moduleOf(
  over: Partial<LiveModule> & Pick<LiveModule, 'id' | 'archetype' | 'envelope'>,
): LiveModule {
  return {
    brandId: BRAND,
    canvasId: CANVAS,
    type: 'paid-cost-per-result',
    title: 'Costo por resultado',
    reason: 'El CPA bajó',
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: 'stub', args: {} },
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 1,
    createdAt: '2026-12-04T10:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
    seq: 1,
    ...over,
  };
}

const STRIP = moduleOf({
  id: '33333333-3333-4333-8333-333333333333',
  type: 'paid-kpi-strip',
  archetype: 'kpi_strip',
  title: 'Pulso de la cuenta',
  envelope: ready({
    figures: [
      { label: 'Inversión', value: 1200, unit: 'currency', currency: 'MXN' },
      { label: 'CPM', value: 85, unit: 'currency', currency: 'MXN' },
      { label: 'Frecuencia', value: 2.4, unit: 'count' },
      { label: 'CPA', value: 180, unit: 'currency', currency: 'MXN' },
    ],
  }),
});

const hero = (id: string, value: number, extra: Partial<LiveModule> = {}) =>
  moduleOf({
    id,
    archetype: 'metric_hero',
    envelope: ready({ figure: { label: 'CPA', value, unit: 'currency', currency: 'MXN' } }),
    ...extra,
  });

function wrap(children: ReactNode, locale: 'es' | 'en' = 'es') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <NextIntlClientProvider locale={locale} messages={{}} onError={() => undefined}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}

describe('F11 explanation level', () => {
  it('switches one module to the client level: plain title, no CPM or frequency, names what it hid', () => {
    render(
      wrap(
        <Share.ExplainLevelProvider>
          <Share.ExplainToggle module={STRIP} />
          <Share.ExplainedModule module={STRIP} />
        </Share.ExplainLevelProvider>,
      ),
    );
    const body = screen.getByTestId('live-explained-module');
    expect(body.getAttribute('data-explain-level')).toBe('expert');
    expect(body.textContent).toContain('CPM');
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Cliente' }));
    });
    expect(body.getAttribute('data-explain-level')).toBe('client');
    const removed = screen.getByTestId('live-explain-removed').textContent ?? '';
    expect(removed).toContain('CPM');
    expect(removed).toContain('Frecuencia');
    const figures = within(body).queryAllByText('CPM');
    expect(figures).toHaveLength(0);
    expect(body.textContent).toContain('Costo por resultado');
    expect(screen.getByTestId('live-reading-sentence').textContent).toContain('Inversión');
  });

  it('a technical module says the client view leaves it out instead of drawing it', () => {
    const cpm = moduleOf({
      id: '44444444-4444-4444-8444-444444444444',
      archetype: 'metric_hero',
      envelope: ready({ figure: { label: 'CPM', value: 85, unit: 'currency', currency: 'MXN' } }),
    });
    render(
      wrap(
        <Share.ExplainLevelProvider initialClientView>
          <Share.ExplainedModule module={cpm} />
        </Share.ExplainLevelProvider>,
      ),
    );
    expect(screen.getByTestId('live-explain-technical')).toBeTruthy();
  });
});

describe('F40 visibility', () => {
  it('the module switch writes the visibility through the Backend', async () => {
    render(wrap(<Share.ModuleVisibilitySwitch brandId={BRAND} module={STRIP} />));
    const row = screen.getByTestId('live-module-visibility');
    expect(row.getAttribute('data-visibility')).toBe('agency');
    await act(async () => {
      fireEvent.click(within(row).getByRole('switch'));
    });
    expect(sent.at(-1)).toMatchObject({
      method: 'PATCH',
      path: `/api/live/modules/${STRIP.id}/visibility`,
      body: { brandId: BRAND, visibility: 'client' },
    });
  });
});

describe('F10 compare pair', () => {
  const original = hero('55555555-5555-4555-8555-555555555555', 180);
  const link: LiveCompareLink = {
    with: original.id,
    withType: original.type,
    withParams: {},
    ingredient: 'range',
    from: { es: 'Últimos 7 días', en: 'Last 7 days' },
    to: { es: 'Últimos 14 días', en: 'Last 14 days' },
  };
  const copy = hero('66666666-6666-4666-8666-666666666666', 240, {
    params: { window: 'd14' },
    spec: { tool: 'stub', args: { [LIVE_COMPARE_ARG]: link } },
  });

  it('pairs the copy with its original and draws both on one scale', () => {
    const pairing = Share.comparePairing([original, copy]);
    expect(pairing.modules.map((m) => m.id)).toEqual([original.id]);
    const pair = pairing.pairOf(original.id);
    expect(pair?.copy.id).toBe(copy.id);
    render(wrap(<Share.ComparePair original={original} copy={copy} link={link} />));
    const node = screen.getByTestId('live-compare-pair');
    expect(node.getAttribute('data-scale-min')).toBe('0');
    expect(node.getAttribute('data-scale-max')).toBe('240');
    expect(screen.getByTestId('live-compare-shared')).toBeTruthy();
    const positions = [...node.querySelectorAll('[data-scale-position]')].map((el) =>
      el.getAttribute('data-scale-position'),
    );
    expect(positions).toEqual(['0.7500', '1.0000']);
    expect(node.textContent).toContain('Últimos 7 días');
    expect(node.textContent).toContain('Últimos 14 días');
  });

  it('overlays two timeseries windows from their start when the range changed', () => {
    const series = (values: number[]) =>
      ready({
        unit: 'currency',
        currency: 'MXN',
        granularity: 'day',
        series: [
          {
            key: 's',
            label: 'CPA',
            points: values.map((value, i) => ({
              t: `2026-11-${String(i + 1).padStart(2, '0')}`,
              value,
            })),
          },
        ],
      });
    const a = moduleOf({
      id: '77777777-7777-4777-8777-777777777777',
      archetype: 'timeseries',
      envelope: series([1, 2]),
    });
    const b = moduleOf({
      id: '88888888-8888-4888-8888-888888888888',
      archetype: 'timeseries',
      envelope: series([3, 4, 5]),
    });
    expect(Share.pairChartRows(a, b, false)).toEqual([
      { t: '1', a: 1, b: 3 },
      { t: '2', a: 2, b: 4 },
      { t: '3', a: null, b: 5 },
    ]);
  });
});

describe('F39 presentation and the shared link', () => {
  const clientHero = hero('99999999-9999-4999-8999-999999999999', 150, {
    visibility: 'client',
    title: 'Resultado',
  });
  const inbox = moduleOf({
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    type: 'opt-decisions',
    archetype: 'ranked_list',
    visibility: 'client',
    envelope: ready({ rankedBy: 'Dinero', items: [] }),
  });

  it('presents one module per screen with its reading sentence, moving with the keyboard', () => {
    const onClose = mock(() => undefined);
    render(
      wrap(
        <Share.PresentationMode
          open
          onClose={onClose}
          title="Reunión"
          modules={[STRIP, clientHero, inbox]}
        />,
      ),
    );
    const deck = screen.getByTestId('live-presentation');
    expect(deck.getAttribute('data-slides')).toBe('3');
    expect(screen.getByTestId('live-presentation-reading').textContent).toBe('El CPA bajó');
    act(() => {
      fireEvent.keyDown(deck, { key: 'ArrowRight' });
    });
    expect(deck.getAttribute('data-slide')).toBe('2');
    act(() => {
      fireEvent.click(within(deck).getByRole('button', { name: 'Cliente' }));
    });
    // The client level: only the client-marked, client-safe module is a slide.
    expect(deck.getAttribute('data-slides')).toBe('1');
    expect(screen.getByTestId('live-presentation-reading').textContent).toContain('$150');
    act(() => {
      fireEvent.keyDown(deck, { key: 'Escape' });
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('the public snapshot draws only the frozen modules, with the time they are true as of', () => {
    const snapshot: LiveSnapshotPublicResponse = liveSnapshotPublicResponseSchema.parse({
      snapshot: {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        brandId: BRAND,
        canvasId: CANVAS,
        title: 'Reunión semanal',
        frozenAt: '2026-12-04T12:00:00.000Z',
        visibility: 'client',
        explain: 'client',
      },
      brandName: 'Marca de prueba',
      payload: {
        canvas: {
          id: CANVAS,
          brandId: BRAND,
          name: 'Reunión semanal',
          kind: 'saved',
          locked: true,
          moduleIds: [clientHero.id],
          turn: 0,
          createdBy: null,
          createdAt: '2026-12-04T12:00:00.000Z',
          updatedAt: '2026-12-04T12:00:00.000Z',
        },
        modules: [clientHero],
      },
    });
    render(wrap(<Share.SnapshotView snapshot={snapshot} />));
    // The open-canvas document: one section, its one module, and no module actions.
    expect(screen.getAllByTestId('live-doc-module')).toHaveLength(1);
    expect(screen.getAllByTestId('live-doc-section')).toHaveLength(1);
    expect(screen.queryByTestId('live-module-menu')).toBeNull();
    expect(screen.queryByTestId('live-doc-source')).toBeNull();
    expect(screen.getByTestId('live-snapshot-frozen-at').textContent).toContain('2026');
    expect(screen.getByText('Compartido por Marca de prueba')).toBeTruthy();
  });

  it('an unavailable link says why', () => {
    render(wrap(<Share.SnapshotUnavailable reason="revoked" />));
    expect(screen.getByTestId('live-snapshot-unavailable').textContent).toContain('lo desactivó');
  });

  it('builds the link and the recipient list', () => {
    expect(Share.shareUrl('/live-share/abc', 'https://app.example.com')).toBe(
      'https://app.example.com/live-share/abc',
    );
    expect(Share.parseEmails('a@b.co, nope ; A@B.co c@d.io')).toEqual({
      emails: ['a@b.co', 'c@d.io'],
      invalid: ['nope'],
    });
  });
});

describe('F39 the canvas pulse', () => {
  const fixed = {
    id: CANVAS,
    brandId: BRAND,
    name: 'Resumen semanal',
    kind: 'saved' as const,
    locked: true,
    moduleIds: [],
    turn: 0,
    createdBy: null,
    createdAt: '2026-12-04T12:00:00.000Z',
    updatedAt: '2026-12-04T12:00:00.000Z',
  };

  it('says the email shows this canvas and saves to the canvas pulse route', async () => {
    await act(async () => {
      render(
        wrap(
          <Share.PulseScheduleDialog
            brandId={BRAND}
            canvas={fixed}
            userId={USER}
            open
            onOpenChange={() => undefined}
          />,
        ),
      );
    });
    const dialog = screen.getByTestId('live-pulse-dialog');
    expect(dialog.textContent).toContain('El email muestra este canvas');
    expect(screen.getByTestId('live-pulse-current').textContent).toContain('no tiene un envío');
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-pulse-save'));
    });
    const put = sent.find((call) => call.method === 'PUT');
    expect(put?.path).toBe(`/api/live/canvases/${CANVAS}/pulse`);
    expect(put?.body).toMatchObject({
      brandId: BRAND,
      cadence: 'weekly',
      dayOfMonth: null,
      recipients: { memberUserIds: [USER], externalEmails: [] },
    });
    expect((await screen.findByTestId('live-pulse-message')).textContent).toBe('Reporte guardado');
  });

  it('sends every other week on a weekday', async () => {
    await act(async () => {
      render(
        wrap(
          <Share.PulseScheduleDialog
            brandId={BRAND}
            canvas={fixed}
            userId={USER}
            open
            onOpenChange={() => undefined}
          />,
        ),
      );
    });
    const dialog = screen.getByTestId('live-pulse-dialog');
    await act(async () => {
      fireEvent.click(within(dialog).getByText('Cada dos semanas'));
    });
    expect(within(dialog).getByText('Día')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-pulse-save'));
    });
    const put = sent.find((call) => call.method === 'PUT');
    expect(put?.body).toMatchObject({ brandId: BRAND, cadence: 'biweekly', dayOfMonth: null });
    expect((put?.body as { dayOfWeek: unknown }).dayOfWeek).toEqual(expect.any(Number));
    expect((await screen.findByTestId('live-pulse-message')).textContent).toBe('Reporte guardado');
  });

  it('reads in English too', async () => {
    await act(async () => {
      render(
        wrap(
          <Share.PulseScheduleDialog
            brandId={BRAND}
            canvas={fixed}
            userId={USER}
            open
            onOpenChange={() => undefined}
          />,
          'en',
        ),
      );
    });
    expect(screen.getByTestId('live-pulse-dialog').textContent).toContain(
      'The email shows this canvas',
    );
    expect(screen.getByTestId('live-pulse-dialog').textContent).toContain('Every two weeks');
  });
});
