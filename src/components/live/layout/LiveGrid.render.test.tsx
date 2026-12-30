// The canvas stream, drawn: the headline first, then one section per turn, newest first, each a
// grid of fixed-height pieces (size containers, so the forms fit them). The stage scrolls down and
// returns to the top when a newer section arrives.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { LiveModule, LiveSize } from '@continuum/contracts';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type * as LiveSkyModule from '../backdrop/LiveSky';
import type { LiveBackdrop } from '../backdrop/liveBackdrop';
import { LIVE_SKY_HALO } from '../shell/frame';
import type * as LiveGridModule from './LiveGrid';
import { solveLiveStream } from './solver';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

let LiveGrid: typeof LiveGridModule.LiveGrid;
let LiveSkyHost: typeof LiveSkyModule.LiveSkyHost;
beforeAll(async () => {
  ({ LiveGrid } = await import('./LiveGrid'));
  ({ LiveSkyHost } = await import('../backdrop/LiveSky'));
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

describe('LiveGrid — under the "Estrellas" backdrop (owner pick 2B)', () => {
  function SkyGrid({ backdrop, after }: { backdrop: LiveBackdrop | null; after?: ReactNode }) {
    return (
      <Providers>
        <LiveSkyHost backdrop={backdrop}>
          <LiveGrid
            after={after}
            lede={<p>Filters</p>}
            modules={modules}
            renderModule={(module) => <div data-testid="piece">{module.title}</div>}
            scroll
            stream={solveLiveStream(modules, order)}
          />
        </LiveSkyHost>
      </Providers>
    );
  }

  it('draws one sky behind the canvas, with room at its foot, and none under another backdrop', () => {
    const view = render(<SkyGrid backdrop="stars" />);
    const sky = screen.getByTestId('live-sky');
    expect(sky.getAttribute('aria-hidden')).toBe('true');
    expect(sky.className).toContain('-z-10');
    expect(sky.className).toContain('pointer-events-none');
    expect(screen.getByTestId('live-grid').className).toContain('pb-36');
    view.rerender(<SkyGrid backdrop="dots" />);
    expect(screen.queryByTestId('live-sky')).toBeNull();
    expect(screen.getByTestId('live-grid').className).not.toContain('pb-36');
  });

  it("a grid inside the canvas's own (Now's personal layer) draws no second sky", () => {
    const personal = moduleOf('M', 9, { type: 'paid-account-read' });
    render(
      <SkyGrid
        after={
          <LiveGrid
            modules={[personal]}
            renderModule={(module) => <div data-testid="piece">{module.title}</div>}
            stream={solveLiveStream([personal], [personal.id])}
          />
        }
        backdrop="stars"
      />,
    );
    expect(screen.getAllByTestId('live-grid')).toHaveLength(2);
    expect(screen.getAllByTestId('live-sky')).toHaveLength(1);
  });

  it('gives every module, the lede and each section title a halo of the canvas colour', () => {
    render(<SkyGrid backdrop="stars" />);
    const halo = LIVE_SKY_HALO.split(' ');
    for (const cell of screen.getAllByTestId('live-cell')) {
      for (const cls of halo) expect(cell.className).toContain(cls);
    }
    // Keyed on the backdrop layer the canvas follows, so it shows only under "Estrellas".
    for (const cls of halo) expect(cls.startsWith('[[data-live-backdrop=stars]~*_&]:')).toBe(true);
    expect(LIVE_SKY_HALO).toContain('var(--live-canvas)');
    const lede = screen.getByText('Filters').closest('[data-live-sky-avoid]');
    expect(lede?.className).toContain(halo[0] ?? '');
    for (const label of screen.getAllByTestId('live-canvas-section-label')) {
      expect(label.querySelector('[data-live-sky-avoid]')?.textContent).toBe(label.textContent);
    }
  });

  it('places the constellations once the canvas settles, in its free room', async () => {
    render(<SkyGrid backdrop="stars" />);
    const grid = screen.getByTestId('live-grid');
    // The test DOM lays nothing out: give the canvas a size (its modules measure as empty).
    Object.defineProperty(grid, 'clientWidth', { configurable: true, value: 1200 });
    Object.defineProperty(grid, 'scrollHeight', { configurable: true, value: 1600 });
    await waitFor(() =>
      expect(
        [...grid.querySelectorAll('[data-sky-figure]')].map((figure) =>
          figure.getAttribute('data-sky-figure'),
        ),
      ).toEqual(['cassiopeia', 'ursa-major', 'orion', 'crux']),
    );
    const figures = [...grid.querySelectorAll<SVGElement>('[data-sky-figure]')];
    for (const figure of figures) {
      expect(Number.parseFloat(figure.style.left)).toBeGreaterThanOrEqual(0);
      expect(Number.parseFloat(figure.style.top)).toBeGreaterThanOrEqual(0);
    }
    // One bright star per figure twinkles, slowly.
    expect(grid.querySelectorAll('animate')).toHaveLength(4);
  });
});
