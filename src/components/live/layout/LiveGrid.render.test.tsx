// The canvas stream, drawn: the headline first, then one section per turn, newest first, each a
// grid of fixed-height pieces (size containers, so the forms fit them). The stage scrolls down and
// returns to the top when a newer section arrives.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveModule, LiveSize } from '@continuum/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type * as LiveGridModule from './LiveGrid';
import { solveLiveStream } from './solver';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

let LiveGrid: typeof LiveGridModule.LiveGrid;
let sectionLabel: typeof LiveGridModule.sectionLabel;
beforeAll(async () => {
  ({ LiveGrid, sectionLabel } = await import('./LiveGrid'));
}, COLD_IMPORT_TIMEOUT_MS);

afterEach(cleanup);

const dashboard = (await import('../../../../messages/dashboard/en.json')).default;

function Providers({ locale = 'en', children }: { locale?: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{ dashboard }}>
      {children}
    </NextIntlClientProvider>
  );
}

let counter = 0;
function moduleOf(size: LiveSize, turn: number, overrides: Partial<LiveModule> = {}): LiveModule {
  counter += 1;
  const n = counter.toString(16).padStart(12, '0');
  const at = new Date(Date.UTC(2026, 11, 2, 0, 0, counter)).toISOString();
  return {
    id: `00000000-0000-4000-8000-${n}`,
    brandId: '00000000-0000-4000-8000-2000000000a1',
    canvasId: '00000000-0000-4000-8000-1000000000a1',
    type: 'home-opportunities',
    archetype: 'ranked_list',
    title: `Module ${counter}`,
    reason: 'Por tu conversación con Jaina',
    origin: turn === 0 ? 'system' : 'jaina',
    sessionRef: null,
    params: {},
    spec: { tool: 'home', args: {} },
    envelope: { status: 'pending', source: { surface: 'http' } },
    zone: 'focus',
    size,
    pinned: false,
    locked: false,
    state: 'active',
    turn,
    createdAt: at,
    updatedAt: at,
    seq: counter,
    ...overrides,
  };
}

function Grid({
  modules,
  order,
  scroll = true,
}: {
  modules: LiveModule[];
  order: string[];
  scroll?: boolean;
}) {
  return (
    <Providers>
      <LiveGrid
        modules={modules}
        renderModule={(module) => <div data-testid="piece">{module.title}</div>}
        scroll={scroll}
        stream={solveLiveStream(modules, order)}
      />
    </Providers>
  );
}

const head = moduleOf('XL', 0);
const seeded = moduleOf('M', 0);
const first = moduleOf('L', 2);
const firstSmall = moduleOf('S', 2, { state: 'shelved', zone: 'shelf' });
const latest = moduleOf('M', 5);
const modules = [head, seeded, first, firstSmall, latest];
const order = [head.id, latest.id, first.id, firstSmall.id, seeded.id];

describe('LiveGrid — the canvas stream', () => {
  it('draws the headline first, then sections newest first, "on open" last', () => {
    render(<Grid modules={modules} order={order} />);
    const grid = screen.getByTestId('live-grid');
    expect(grid.getAttribute('data-scroll')).toBe('true');
    expect(grid.className).toContain('md:overflow-y-auto');
    expect(grid.className).toContain('overflow-x-hidden');
    const headline = screen.getByTestId('live-zone-headline');
    expect(headline.textContent).toBe(head.title);
    const sections = screen.getAllByTestId('live-canvas-section');
    expect(sections.map((s) => s.getAttribute('data-section-turn'))).toEqual(['5', '2', 'open']);
    // Nothing ages off: the shelved module is drawn like the others.
    expect(screen.getAllByTestId('piece').map((p) => p.textContent)).toEqual([
      head.title,
      latest.title,
      first.title,
      firstSmall.title,
      seeded.title,
    ]);
  });

  it('every section cell is a fixed-height piece with its grid placement', () => {
    render(<Grid modules={modules} order={order} />);
    const cells = screen
      .getAllByTestId('live-cell')
      .filter((cell) => cell.getAttribute('data-section') !== 'headline');
    expect(cells).toHaveLength(4);
    for (const cell of cells) {
      expect(cell.className).toContain('[container-type:size]');
      expect(cell.className).toMatch(/h-\[(18|22)rem\]/);
      expect(cell.getAttribute('data-module-id')).toBeTruthy();
      expect(Number(cell.getAttribute('data-span'))).toBeGreaterThan(0);
    }
    const tall = cells.find((cell) => cell.getAttribute('data-module-id') === first.id);
    expect(tall?.className).toContain('h-[22rem]');
  });

  it('a session flow lets the page scroll instead', () => {
    render(<Grid modules={modules} order={order} scroll={false} />);
    const grid = screen.getByTestId('live-grid');
    expect(grid.getAttribute('data-scroll')).toBe('false');
    expect(grid.className).not.toContain('md:overflow-y-auto');
  });

  it('returns to the top when a newer section arrives', () => {
    const view = render(<Grid modules={modules} order={order} />);
    const grid = screen.getByTestId('live-grid');
    grid.scrollTop = 400;
    const newer = moduleOf('S', 8);
    view.rerender(
      <Grid modules={[...modules, newer]} order={[head.id, newer.id, ...order.slice(1)]} />,
    );
    expect(screen.getAllByTestId('live-canvas-section')[0]?.getAttribute('data-section-turn')).toBe(
      '8',
    );
    expect(grid.scrollTop).toBe(0);
  });
});

describe('sectionLabel', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z');
  it('names where a section came from and when', () => {
    expect(
      sectionLabel(
        { turn: 4, updatedAt: '2026-12-08T11:55:00.000Z' },
        { reason: 'Por tu conversación con Jaina' },
        'es',
        now,
      ),
    ).toBe('Por tu conversación con Jaina · hace 5 min');
    expect(
      sectionLabel(
        { turn: 4, updatedAt: '2026-12-08T09:00:00.000Z' },
        { reason: 'From your conversation with Claude' },
        'en',
        now,
      ),
    ).toBe('From your conversation with Claude · 3 hr. ago');
  });
  it('calls the seeded section "on open"', () => {
    expect(
      sectionLabel({ turn: null, updatedAt: '2026-12-08T11:59:50.000Z' }, undefined, 'es', now),
    ).toBe('Al abrir · ahora');
  });
});
