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
beforeAll(async () => {
  ({ LiveGrid } = await import('./LiveGrid'));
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
const goal = moduleOf('M', 0, { archetype: 'metric_hero' });
const seeded = moduleOf('M', 0, { type: 'creative-dna' });
const first = moduleOf('L', 2, { type: 'paid-account-read' });
const firstSmall = moduleOf('S', 2, { state: 'shelved', zone: 'shelf', type: 'competitor-ads' });
const latest = moduleOf('M', 5, { type: 'paid-account-read' });
const modules = [head, goal, seeded, first, firstSmall, latest];
const order = [head.id, goal.id, latest.id, first.id, firstSmall.id, seeded.id];

describe('LiveGrid — the open canvas', () => {
  it('draws the headline, the key figures, the protagonists, then named sections', () => {
    render(<Grid modules={modules} order={order} />);
    const grid = screen.getByTestId('live-grid');
    expect(grid.getAttribute('data-scroll')).toBe('true');
    expect(grid.className).toContain('md:overflow-y-auto');
    expect(grid.className).toContain('overflow-x-hidden');
    const headline = screen.getByTestId('live-zone-headline');
    expect(headline.textContent).toBe(head.title);
    const sections = screen.getAllByTestId('live-canvas-section');
    expect(sections.map((s) => s.getAttribute('data-section'))).toEqual([
      'kpis',
      'lead',
      'family:content',
      'family:competition',
    ]);
    // Named sections carry a visible title; the key figures and the protagonists a hidden one.
    const labels = screen.getAllByTestId('live-canvas-section-label');
    expect(labels.map((label) => label.textContent)).toEqual([
      'Key figures',
      'Highlights',
      'Content',
      'Competition',
    ]);
    expect(labels[0]?.className).toContain('sr-only');
    expect(labels[2]?.className).not.toContain('sr-only');
    // Nothing ages off: the shelved module is drawn like the others.
    expect(screen.getAllByTestId('piece').map((p) => p.textContent)).toEqual([
      head.title,
      goal.title,
      latest.title,
      first.title,
      seeded.title,
      firstSmall.title,
    ]);
  });

  it('a named section off screen is skipped until it nears the view, sized by its rows', () => {
    render(<Grid modules={modules} order={order} />);
    const sections = screen.getAllByTestId('live-canvas-section');
    const skipped = (section: HTMLElement | undefined) =>
      section?.className.includes('[content-visibility:auto]') ?? false;
    // The key figures and the protagonists are the top of the canvas: always drawn.
    expect(sections.slice(0, 2).map(skipped)).toEqual([false, false]);
    expect(sections.slice(2).map(skipped)).toEqual([true, true]);
    const content = sections[2];
    expect(content?.className).toContain('[overflow-clip-margin:1rem]');
    // One short row (18rem) and the title above it (2.5rem).
    expect(content?.style.getPropertyValue('--section-h')).toBe('20.5rem');
  });

  it('two short sections share one band of the canvas', () => {
    render(<Grid modules={modules} order={order} />);
    const bands = screen.getAllByTestId('live-canvas-band');
    expect(
      bands.map((band) =>
        Array.from(band.querySelectorAll('[data-testid="live-canvas-section"]')).map((s) =>
          s.getAttribute('data-section'),
        ),
      ),
    ).toEqual([['kpis'], ['lead'], ['family:content', 'family:competition']]);
  });

  it('marks the latest answer', () => {
    render(<Grid modules={modules} order={order} />);
    const marked = screen
      .getAllByTestId('live-cell')
      .filter((cell) => cell.getAttribute('data-latest') === 'true')
      .map((cell) => cell.getAttribute('data-module-id'));
    expect(marked).toEqual([latest.id]);
  });

  it('every section cell is a fixed-height piece with its grid placement', () => {
    render(<Grid modules={modules} order={order} />);
    const cells = screen
      .getAllByTestId('live-cell')
      .filter((cell) => cell.getAttribute('data-section') !== 'headline');
    expect(cells).toHaveLength(5);
    for (const cell of cells) {
      expect(cell.className).toContain('[container-type:size]');
      // The key-figure band is compact (14rem); other rows are short (18rem) or tall (22rem).
      // Stacked on a touch screen, a card with window chips is taller by the chips' own row.
      expect(cell.className).toMatch(/(^|\s)h-\[calc\((14|18|22)rem\+var\(--chips-row,0rem\)\)\]/);
      expect(cell.getAttribute('data-module-id')).toBeTruthy();
      expect(Number(cell.getAttribute('data-span'))).toBeGreaterThan(0);
    }
    const tall = cells.find((cell) => cell.getAttribute('data-module-id') === first.id);
    expect(tall?.className).toContain('h-[calc(22rem+var(--chips-row,0rem))]');
    const figure = cells.find((cell) => cell.getAttribute('data-module-id') === goal.id);
    expect(figure?.className).toContain('h-[calc(14rem+var(--chips-row,0rem))]');
  });

  it('a module that draws in flow is as tall as it draws, up to its row; its own row fits it', () => {
    const ready = { status: 'ready', data: {}, source: { surface: 'http' } } as const;
    const alert = moduleOf('M', 0, {
      archetype: 'alert',
      type: 'watchman-paid-alert',
      envelope: ready,
    });
    const week = moduleOf('L', 0, {
      archetype: 'calendar',
      type: 'home-checklist',
      envelope: ready,
    });
    const flowing = [alert, week];
    render(<Grid modules={flowing} order={flowing.map((m) => m.id)} />);
    const cells = screen
      .getAllByTestId('live-cell')
      .filter((cell) => cell.getAttribute('data-section') !== 'headline');
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      expect(cell.getAttribute('data-flow')).toBe('true');
      expect(cell.className).toContain('[container-type:inline-size]');
      expect(cell.className).toContain('max-h-[calc(18rem+var(--chips-row,0rem))]');
      expect(cell.className).not.toMatch(/(^|\s)h-\[calc\(/);
    }
    const tracks = [
      ...document.querySelectorAll<HTMLElement>('[data-testid=live-canvas-section] > div'),
    ]
      .map((grid) => grid.style.getPropertyValue('--rows'))
      .filter(Boolean);
    expect(tracks.some((rows) => rows.includes('fit-content(18rem)'))).toBe(true);
  });

  it('a session flow lets the page scroll instead', () => {
    render(<Grid modules={modules} order={order} scroll={false} />);
    const grid = screen.getByTestId('live-grid');
    expect(grid.getAttribute('data-scroll')).toBe('false');
    expect(grid.className).not.toContain('md:overflow-y-auto');
  });

  it('returns to the top when a newer answer arrives', () => {
    const view = render(<Grid modules={modules} order={order} />);
    const grid = screen.getByTestId('live-grid');
    grid.scrollTop = 400;
    const newer = moduleOf('S', 8);
    view.rerender(
      <Grid modules={[...modules, newer]} order={[head.id, newer.id, ...order.slice(1)]} />,
    );
    const lead = screen
      .getAllByTestId('live-canvas-section')
      .find((section) => section.getAttribute('data-section') === 'lead');
    expect(lead?.querySelector(`[data-module-id="${newer.id}"]`)).not.toBeNull();
    expect(grid.scrollTop).toBe(0);
  });
});
