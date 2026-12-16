// Present, reworked (demo 2026-12-14): one module or one section per slide, the window each
// module covers, the keyboard (arrows, Home / End, Escape) and "Solo lo que ve el cliente", which
// leaves out actions and agency-only modules. Invented shape fixtures only (public repo).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type LiveEnvelope, type LiveModule, liveReady } from '@continuum/contracts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type * as PresentModule from './PresentationMode';
import { presentationDeckOf } from './presentationDeck';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';
const CANVAS = '22222222-2222-4222-8222-222222222222';

mock.module('@/lib/api/http', () => ({
  request: async ({ path }: { path: string }) => {
    throw new Error(`unexpected ${path}`);
  },
}));

let Present: typeof PresentModule;
beforeAll(async () => {
  Present = await import('./PresentationMode');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => cleanup());

const ready = (data: unknown): LiveEnvelope<unknown> =>
  liveReady({ surface: 'rpc' }, data, '2026-12-04T12:00:00.000Z');

function moduleOf(
  over: Partial<LiveModule> & Pick<LiveModule, 'id' | 'type' | 'archetype' | 'envelope'>,
): LiveModule {
  return {
    brandId: BRAND,
    canvasId: CANVAS,
    title: 'Módulo',
    reason: 'Lectura',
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

const KPIS = moduleOf({
  id: '33333333-3333-4333-8333-333333333333',
  type: 'paid-meta-account-kpis',
  archetype: 'kpi_strip',
  title: 'Cuenta de Meta',
  reason: 'La inversión subió',
  params: { range: 'last_30d' },
  envelope: ready({
    figures: [
      { label: 'Inversión', value: 1200, unit: 'currency', currency: 'MXN' },
      { label: 'CPA', value: 180, unit: 'currency', currency: 'MXN' },
    ],
  }),
});
const VERDICTS = moduleOf({
  id: '44444444-4444-4444-8444-444444444444',
  type: 'creative-spend-summary',
  archetype: 'kpi_strip',
  title: 'Gasto en creativos',
  envelope: ready({ figures: [{ label: 'Gasto', value: 90, unit: 'currency', currency: 'MXN' }] }),
});
/** An action: never in front of a client. */
const ACTION = moduleOf({
  id: '55555555-5555-4555-8555-555555555555',
  type: 'paid-google-budget',
  archetype: 'executable_form',
  title: 'Presupuesto',
  envelope: ready({}),
});

const MODULES = [KPIS, VERDICTS, ACTION];

function wrap(children: ReactNode) {
  return (
    <NextIntlClientProvider locale="es" messages={{}} onError={() => undefined}>
      {children}
    </NextIntlClientProvider>
  );
}

describe('presentationDeckOf', () => {
  it('one module per slide in the canvas order, each knowing its section', () => {
    const deck = presentationDeckOf(MODULES, { by: 'module', clientSafe: false, locale: 'es' });
    expect(deck.map((slide) => slide.kind)).toEqual(['module', 'module', 'module']);
    expect(deck.every((slide) => slide.kind !== 'module' || slide.section !== null)).toBe(true);
  });

  it('one section per slide covers every module once', () => {
    const deck = presentationDeckOf(MODULES, { by: 'section', clientSafe: false, locale: 'es' });
    const ids = deck.flatMap((slide) =>
      slide.kind === 'section' ? slide.section.modules.map((m) => m.id) : [],
    );
    expect(ids.sort()).toEqual(MODULES.map((m) => m.id).sort());
    expect(deck.every((slide) => slide.kind === 'section')).toBe(true);
  });

  it('client-safe leaves out actions and modules with no data', () => {
    const pending = moduleOf({
      id: '66666666-6666-4666-8666-666666666666',
      type: 'paid-google-account-kpis',
      archetype: 'kpi_strip',
      envelope: { status: 'pending', reasonCode: 'job_running', source: { surface: 'rpc' } },
    });
    const deck = presentationDeckOf([...MODULES, pending], {
      by: 'module',
      clientSafe: true,
      locale: 'es',
    });
    expect(deck.map((slide) => (slide.kind === 'module' ? slide.module.id : slide.key))).toEqual([
      KPIS.id,
      VERDICTS.id,
    ]);
  });
});

describe('PresentationMode', () => {
  it('says the module, its window and reading; moves with the keyboard; Escape leaves', () => {
    const onClose = mock(() => undefined);
    render(
      wrap(<Present.PresentationMode open onClose={onClose} title="Pagos" modules={MODULES} />),
    );
    const deck = screen.getByTestId('live-presentation');
    expect(deck.getAttribute('data-slides')).toBe('3');
    expect(screen.getByTestId('live-presentation-canvas').textContent).toBe('Pagos');
    expect(screen.getByTestId('live-presentation-reading').textContent).toBe('La inversión subió');
    expect(screen.getByTestId('live-presentation-window').textContent).toContain('Periodo');
    act(() => {
      fireEvent.keyDown(deck, { key: 'End' });
    });
    expect(deck.getAttribute('data-slide')).toBe('3');
    act(() => {
      fireEvent.keyDown(deck, { key: 'Home' });
    });
    expect(deck.getAttribute('data-slide')).toBe('1');
    act(() => {
      fireEvent.keyDown(deck, { key: 'ArrowRight' });
    });
    expect(deck.getAttribute('data-slide')).toBe('2');
    act(() => {
      fireEvent.keyDown(deck, { key: 'Escape' });
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('switches to one section per slide', () => {
    render(
      wrap(
        <Present.PresentationMode open onClose={() => undefined} title="Pagos" modules={MODULES} />,
      ),
    );
    act(() => {
      fireEvent.click(screen.getByTestId('live-presentation-by-section'));
    });
    const deck = screen.getByTestId('live-presentation');
    expect(deck.getAttribute('data-by')).toBe('section');
    expect(screen.getByTestId('live-presentation-slide').getAttribute('data-slide-kind')).toBe(
      'section',
    );
  });

  it('client-safe hides actions; on a client link it is forced, with no switch', () => {
    render(
      wrap(
        <Present.PresentationMode open onClose={() => undefined} title="Pagos" modules={MODULES} />,
      ),
    );
    act(() => {
      fireEvent.click(screen.getByTestId('live-presentation-client-safe'));
    });
    expect(screen.getByTestId('live-presentation').getAttribute('data-slides')).toBe('2');
    cleanup();
    render(
      wrap(
        <Present.PresentationMode
          open
          onClose={() => undefined}
          title="Pagos"
          modules={MODULES}
          clientSafe
        />,
      ),
    );
    expect(screen.getByTestId('live-presentation').getAttribute('data-client-safe')).toBe('true');
    expect(screen.getByTestId('live-presentation').getAttribute('data-slides')).toBe('2');
    expect(screen.queryByTestId('live-presentation-client-safe')).toBeNull();
  });
});
