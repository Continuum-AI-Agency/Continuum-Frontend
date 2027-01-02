// A base tab opens like an answer (4B): the conclusion in large type with its figure marked, the
// one drawing that proves it, and one decision whose button shows the change before → after.
// Nothing applies from here: "Prepararlo para aprobar" only asks the chat to prepare it for
// Ejecutar. A tab with no data says so plainly, with no drawing and no decision.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import {
  type LiveAction,
  type LiveFigure,
  type LiveModule,
  liveTabHeadline,
} from '@continuum/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

let TabOpening: typeof import('./TabOpening').TabOpening;
let ArchetypeActionsProvider: typeof import('../archetypes/actions').ArchetypeActionsProvider;
beforeAll(async () => {
  ({ TabOpening } = await import('./TabOpening'));
  ({ ArchetypeActionsProvider } = await import('../archetypes/actions'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

let n = 0;
function moduleOf(type: string, data: unknown): LiveModule {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    brandId: '00000000-0000-4000-8000-00000000aaaa',
    canvasId: '00000000-0000-4000-8000-00000000bbbb',
    type,
    archetype: 'table',
    title: type,
    reason: '',
    origin: 'system',
    sessionRef: null,
    params: {},
    spec: { tool: 'live', args: {} },
    envelope: { status: 'ready', data, asOf: '2026-12-28T10:00:00Z', source: { surface: 'rpc' } },
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: true,
    state: 'active',
    turn: 0,
    createdAt: '2026-12-28T00:00:00Z',
    updatedAt: '2026-12-28T00:00:00Z',
    seq: n,
  };
}

const money = (label: string, value: number): LiveFigure => ({
  label,
  value,
  unit: 'currency',
  currency: 'MXN',
});
const count = (label: string, value: number): LiveFigure => ({ label, value, unit: 'count' });

const row = (key: string, label: string, spend: number, results: number, cost: number) => ({
  key,
  cells: {
    platform: { text: label },
    spend: { figure: money('Inversión', spend) },
    results: { figure: count('Contactos', results) },
    cpr: { figure: money('Costo por contacto', cost) },
  },
});

const paidModules = () => [
  moduleOf('paid-channels-glance', {
    columns: [{ key: 'platform', label: 'Canal', kind: 'text' }],
    rows: [row('meta_ads', 'Meta', 30_000, 300, 100), row('google_ads', 'Google', 9_000, 100, 90)],
  }),
];

function draw(modules: LiveModule[], tab: 'paid' | 'creative' = 'paid', locale = 'es' as const) {
  const asked: { moduleId: string; action: LiveAction }[] = [];
  const headline = liveTabHeadline({ tab, modules, locale });
  render(
    <ArchetypeActionsProvider
      value={{ onAction: (module, action) => asked.push({ moduleId: module.id, action }) }}
    >
      <TabOpening headline={headline} modules={modules} />
    </ArchetypeActionsProvider>,
  );
  return { asked, headline };
}

describe('TabOpening', () => {
  it('opens with the conclusion, its figure in violet, and the drawing that proves it', () => {
    draw(paidModules());
    const opening = screen.getByTestId('live-tab-opening');
    expect(opening.dataset.status).toBe('answer');
    expect(screen.getByTestId('live-tab-sentence').textContent).toBe(
      'Meta trae 3 de cada 4 contactos, pero en Google el costo por contacto es 10% menor.',
    );
    expect(screen.getByTestId('live-tab-emphasis').textContent).toBe('10% menor');
    expect(screen.getByText('Canales pagos · Últimos 7 días')).toBeTruthy();
    const proof = screen.getByTestId('live-tab-proof');
    expect(proof.dataset.proof).toBe('channels');
    expect(screen.getAllByTestId('live-tab-bar')).toHaveLength(2);
  });

  // P2 a (owner 2027-01-01): a lone channel is drawn against its own window before: the same
  // channel's colour, that window's block muted, this window's block as always.
  it('draws a lone channel against its own window before, that block muted', () => {
    const lone = row('meta_ads', 'Meta', 5_000, 50, 100);
    const delta = (value: number, baseline: number) => ({
      value,
      kind: 'percent' as const,
      direction: value < 0 ? ('down' as const) : ('up' as const),
      baseline,
    });
    lone.cells.results.figure = { ...count('Contactos', 50), delta: delta(25, 40) };
    lone.cells.cpr.figure = { ...money('Costo por contacto', 100), delta: delta(-20, 125) };
    draw([
      moduleOf('paid-channels-glance', {
        columns: [{ key: 'platform', label: 'Canal', kind: 'text' }],
        rows: [lone],
      }),
    ]);
    const bars = screen.getAllByTestId('live-tab-bar');
    expect(bars).toHaveLength(2);
    expect(bars.map((bar) => bar.dataset.earlier)).toEqual(['true', undefined]);
    expect(bars.map((bar) => bar.style.background)).toEqual([
      'var(--live-platform-meta)',
      'var(--live-platform-meta)',
    ]);
    expect(bars[0]?.style.opacity).toBe('0.45');
    expect(bars[1]?.style.opacity).toBe('');
    const proof = screen.getByTestId('live-tab-proof');
    expect(proof.textContent).toContain('Semana anterior');
    expect(proof.textContent).toContain('Últimos 7 días');
  });

  it('shows the change before → after only when asked, and asks Jaina to prepare it, nothing more', () => {
    const { asked, headline } = draw(paidModules());
    expect(screen.getByText('Pasar 10% de la inversión de Meta a Google')).toBeTruthy();
    expect(screen.queryByTestId('live-tab-change')).toBeNull();
    fireEvent.click(screen.getByTestId('live-tab-show-change'));
    const change = screen.getByTestId('live-tab-change');
    expect(change.textContent).toContain('$30,000 MXN');
    expect(change.textContent).toContain('$27,000 MXN');
    expect(change.textContent).toContain('$12,000 MXN');
    expect(screen.getByText('Nada cambia hasta que alguien lo apruebe en Ejecutar.')).toBeTruthy();
    expect(asked).toHaveLength(0);
    fireEvent.click(screen.getByTestId('live-tab-prepare'));
    expect(asked).toEqual([
      {
        moduleId: headline.from[0] as string,
        action: {
          kind: 'ask',
          label: 'Prepararlo para aprobar',
          value: headline.decision?.ask as string,
        },
      },
    ]);
  });

  it('says plainly when the tab has no data, with no drawing and no decision', () => {
    draw([], 'paid', 'es');
    expect(screen.getByTestId('live-tab-opening').dataset.status).toBe('missing');
    expect(screen.queryByTestId('live-tab-proof')).toBeNull();
    expect(screen.queryByTestId('live-tab-decision')).toBeNull();
  });

  it('proves a creative conclusion with the creatives themselves, the leader outlined', () => {
    const item = (
      id: string,
      name: string,
      group: string,
      cost: number,
      spend: number,
      results: number,
    ) => ({
      id,
      kind: 'video',
      thumbnailUrl: null,
      caption: name,
      group,
      figures: [
        money('Costo por contacto', cost),
        money('Inversión', spend),
        count('Contactos', results),
      ],
      entity: { level: 'ad', id, name, platform: 'meta' },
    });
    const grid = moduleOf('creative-scale-pause', {
      items: [
        item('a1', 'Video corto', 'scale', 80, 8_000, 100),
        item('a2', 'Carrusel', 'scale', 60, 3_000, 50),
        item('a3', 'Imagen', 'pause', 400, 4_000, 10),
      ],
      groups: [
        { key: 'scale', label: 'Escalar' },
        { key: 'pause', label: 'Apagar' },
      ],
    });
    draw([grid], 'creative');
    expect(screen.getByTestId('live-tab-proof').dataset.proof).toBe('creatives');
    expect(screen.getByText('Pausar Imagen')).toBeTruthy();
    fireEvent.click(screen.getByTestId('live-tab-show-change'));
    expect(screen.getByTestId('live-tab-change').textContent).toContain('En pausa');
  });
});
