// A tab's index on a desktop (owner pick A, 2026-12-28), driven through the real tab bar: pressing
// a tab opens it and its index; pressing the open tab again closes the index without opening the
// panel again; ↑/↓ move, Enter goes (the canvas scrolls, the part glows once, focus moves to it),
// Esc closes and gives focus back to the tab; a right-click still opens the tab's own menu; and
// the index reads only what the page published (no request). Ejecutar lists its sections with
// their counts. Invented ids and titles; stand-ins: the HTTP client, navigation, the toast and the
// brand-role read.

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import type { LiveCanvas } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { BRAND_ID, liveModule, moduleId } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BOARD_ID = '00000000-0000-4000-8000-0000000000c9';

const sent: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({ path }: { path: string }) => {
    sent.push(path);
    return new Promise(() => {});
  };
  return { request, http: { request } };
});
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => 'owner' }));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'es' }),
}));
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: () => {} }),
}));

let LiveTabs: typeof import('../header/LiveTabs').LiveTabs;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let store: typeof import('./store');
let ArrivalMark: typeof import('./ArrivalMark').ArrivalMark;
beforeAll(async () => {
  ({ LiveTabs } = await import('../header/LiveTabs'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  store = await import('./store');
  ({ ArrivalMark } = await import('./ArrivalMark'));
}, COLD_IMPORT_TIMEOUT_MS);

const dashboard = (await import('../../../../messages/dashboard/es.json')).default;
const common = (await import('../../../../messages/common/es.json')).default;
const navigation = (await import('../../../../messages/navigation/es.json')).default;

const board: LiveCanvas = {
  id: BOARD_ID,
  brandId: BRAND_ID,
  name: 'Revisión semanal',
  kind: 'saved',
  locked: false,
  moduleIds: [],
  turn: 1,
  createdBy: null,
  createdAt: '2026-12-13T00:00:00.000Z',
  updatedAt: '2026-12-13T00:00:00.000Z',
  boardVisibility: 'account',
  mine: true,
};

const MODULES = [
  liveModule(1, { title: 'Resumen de Jaina', archetype: 'narrative' }),
  liveModule(2, { title: 'Semana orgánica', archetype: 'kpi_strip' }),
  liveModule(3, { title: 'Oportunidades', archetype: 'feed' }),
  liveModule(4, {
    title: 'Salud de la cuenta',
    archetype: 'alert',
    envelope: { status: 'pending' } as never,
  }),
];

const PACING = liveModule(5, { title: 'Ritmo de presupuesto', archetype: 'table' });

/** Ahora as its slots draw it: the pacing slot holds a module the page does not mark by id. */
function publishAhoraSlot() {
  return store.publishTabIndex(store.tabIndexKey(BRAND_ID, 'now'), 'base', {
    stream: {
      headline: moduleId(1),
      latestTurn: 3,
      sections: [
        {
          key: 'ahora:pacing',
          kind: 'ahora',
          family: null,
          placements: [{ id: moduleId(5), col: 1, colSpan: 12, row: 1, rowSpan: 1 }],
          rows: ['short'],
          columns: 12,
          band: 0,
          col: 1,
          leadId: moduleId(5),
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    } as never,
    modules: [MODULES[0] as (typeof MODULES)[number], PACING],
    sectionLabels: { 'ahora:pacing': 'Ritmo del mes' },
  });
}

function publishNow() {
  return store.publishTabIndex(store.tabIndexKey(BRAND_ID, 'now'), 'base', {
    stream: {
      headline: moduleId(1),
      latestTurn: 3,
      sections: [
        {
          key: 'kpis',
          kind: 'kpis',
          family: null,
          placements: [{ id: moduleId(2), col: 1, colSpan: 12, row: 1, rowSpan: 1 }],
          rows: ['short'],
          columns: 12,
          band: 0,
          col: 1,
          leadId: moduleId(2),
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          key: 'family:operations',
          kind: 'family',
          family: 'operations',
          placements: [
            { id: moduleId(3), col: 1, colSpan: 6, row: 1, rowSpan: 1 },
            { id: moduleId(4), col: 7, colSpan: 6, row: 1, rowSpan: 1 },
          ],
          rows: ['short'],
          columns: 12,
          band: 1,
          col: 1,
          leadId: moduleId(3),
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    },
    modules: MODULES,
    sectionLabels: { kpis: 'Cifras clave', 'family:operations': 'Operación' },
  });
}

const opened: Array<string | null> = [];
let executeOpened = 0;

function Cell({ module }: { module: (typeof MODULES)[number] }) {
  return (
    <div className="relative" data-testid="live-cell" data-module-id={module.id}>
      <ArrivalMark target={`module:${module.id}`} />
      {module.title}
    </div>
  );
}

/** Canales pagos as the Backend makes it: a starter panel, so its index ends with its tools. */
const PAID: LiveCanvas = {
  ...board,
  id: '00000000-0000-4000-8000-0000000000ca',
  name: 'Canales pagos',
};

/** The tab bar over a page that draws Ahora's cells, as the canvas would. */
function Page({ canvases = [board] }: { canvases?: LiveCanvas[] }) {
  const [canvasId, setCanvasId] = useState<string | null>(null);
  const [inExecute, setInExecute] = useState(false);
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider
        locale="es"
        timeZone="UTC"
        messages={{ dashboard, common, navigation }}
      >
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId, canvasLocked: false }}>
          <LiveTabs
            canvases={canvases}
            inExecute={inExecute}
            onOpenCanvas={(id) => {
              opened.push(id);
              setInExecute(false);
              setCanvasId(id);
            }}
            onOpenExecute={() => {
              executeOpened += 1;
              setInExecute(true);
            }}
          />
          <main>
            {MODULES.slice(0, 2).map((module) => (
              <Cell key={module.id} module={module} />
            ))}
            <section data-testid="live-canvas-section" data-section="family:operations">
              {MODULES.slice(2).map((module) => (
                <Cell key={module.id} module={module} />
              ))}
            </section>
            {/* A section that draws its module itself (an Ahora slot): no cell marks the module. */}
            <section data-testid="live-canvas-section" data-section="ahora:pacing">
              Ritmo del mes
            </section>
          </main>
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

let scrolled: ReturnType<typeof spyOn>;
beforeEach(() => {
  scrolled = spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  store.resetTabIndexStore();
  scrolled.mockRestore();
  sent.length = 0;
  opened.length = 0;
  executeOpened = 0;
});

const menu = () => screen.queryByTestId('live-tab-index');
const rows = () => within(menu() as HTMLElement).getAllByTestId('live-tab-index-row');
const press = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};
/**
 * Waits, inside act, until `holds` is true. Every check here is a plain boolean or string: an
 * assertion that fails on a DOM element makes the runner print the whole element (React's fiber
 * included) on each poll, which never finishes under happy-dom.
 */
async function until(holds: () => boolean, timeout = 3_000) {
  const start = Date.now();
  while (!holds()) {
    if (Date.now() - start > timeout) throw new Error(`still waiting after ${timeout}ms`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  }
}
const isOpen = () => menu() !== null;
const key = async (k: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: k });
  });
};

describe('pressing the open tab', () => {
  it('opens its index under it: its parts in page order, grouped by section', async () => {
    publishNow();
    render(<Page />);
    const now = screen.getByTestId('live-tab-now');
    expect(now.getAttribute('role')).toBe('tab');
    expect(now.getAttribute('aria-haspopup')).toBe('menu');
    await press(now);
    expect(isOpen()).toBe(true);
    expect(menu()?.getAttribute('aria-label')).toBe('Partes de Ahora');
    // A row's text is its part's name, then its right side ("leyendo" while it reads).
    expect(rows().map((row) => row.textContent)).toEqual([
      'Resumen de Jaina',
      'Semana orgánica',
      'Oportunidades',
      'Salud de la cuentaleyendo',
    ]);
    const groups = within(menu() as HTMLElement).getAllByTestId('live-tab-index-group');
    expect(groups.map((group) => group.getAttribute('data-group'))).toEqual([
      'top',
      'kpis',
      'family:operations',
    ]);
    expect(within(menu() as HTMLElement).getByText('Operación')).toBeTruthy();
    expect(
      within(menu() as HTMLElement).getByTestId('live-tab-index-header').textContent,
    ).toContain('4 partes');
    expect(rows()[3]?.getAttribute('data-state')).toBe('loading');
    // The open tab is not opened again.
    expect(opened).toEqual([]);
  });

  it('pressing it again closes the index, still without reopening the panel', async () => {
    publishNow();
    render(<Page />);
    const now = screen.getByTestId('live-tab-now');
    await press(now);
    expect(isOpen()).toBe(true);
    await press(now);
    await until(() => !isOpen());
    expect(opened).toEqual([]);
  });

  it('asks nothing of the Backend to list the parts', async () => {
    publishNow();
    render(<Page />);
    const before = [...sent];
    await press(screen.getByTestId('live-tab-now'));
    expect(rows()).toHaveLength(4);
    expect(sent).toEqual(before);
  });

  it('says it is reading while the page has not drawn yet', async () => {
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    expect(within(menu() as HTMLElement).getByTestId('live-tab-index-reading').textContent).toBe(
      'Leyendo esta pestaña…',
    );
    // The page draws: the open index fills in.
    act(() => {
      publishNow();
    });
    expect(rows()).toHaveLength(4);
  });
});

describe('the keyboard', () => {
  it('↓ moves through the rows and Enter goes: the canvas scrolls, the part glows, focus lands on it', async () => {
    publishNow();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    const first = rows()[0] as HTMLElement;
    act(() => first.focus());
    await key('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Semana orgánica');
    await key('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Oportunidades');
    await key('ArrowUp');
    expect(document.activeElement?.textContent).toBe('Semana orgánica');
    await key('Enter');
    await until(() => !isOpen());
    expect(scrolled).toHaveBeenCalled();
    const cell = document.querySelector(`[data-module-id="${moduleId(2)}"]`) as HTMLElement;
    expect(within(cell).getByTestId('live-index-arrival')).toBeTruthy();
    // Only the chosen part glows.
    expect(document.querySelectorAll('[data-testid="live-index-arrival"]')).toHaveLength(1);
    await until(() => document.activeElement === cell);
    expect(opened).toEqual([]);
  });

  it('Esc closes the index and gives focus back to the tab', async () => {
    publishNow();
    render(<Page />);
    const now = screen.getByTestId('live-tab-now');
    await press(now);
    act(() => (rows()[0] as HTMLElement).focus());
    await key('Escape');
    await until(() => !isOpen());
    await until(() => document.activeElement === now);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('a click on a section title goes to that section: the canvas scrolls, its first part glows', async () => {
    publishNow();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    const title = within(menu() as HTMLElement)
      .getAllByTestId('live-tab-index-section')
      .find((node) => node.getAttribute('data-group') === 'family:operations') as HTMLElement;
    expect(title.textContent).toBe('Operación');
    await press(title);
    await until(() => !isOpen());
    expect(scrolled).toHaveBeenCalled();
    const cell = document.querySelector(`[data-module-id="${moduleId(3)}"]`) as HTMLElement;
    expect(within(cell).getByTestId('live-index-arrival')).toBeTruthy();
    expect(document.querySelectorAll('[data-testid="live-index-arrival"]')).toHaveLength(1);
    await until(() => document.activeElement === cell);
    expect(opened).toEqual([]);
  });

  it('a section that is not drawn as one on the page goes to its first part', async () => {
    publishNow();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    const title = within(menu() as HTMLElement)
      .getAllByTestId('live-tab-index-section')
      .find((node) => node.getAttribute('data-group') === 'kpis') as HTMLElement;
    await press(title);
    await until(() => !isOpen());
    const cell = document.querySelector(`[data-module-id="${moduleId(2)}"]`) as HTMLElement;
    expect(within(cell).getByTestId('live-index-arrival')).toBeTruthy();
  });

  it('a part inside a section that draws its modules itself goes to that section', async () => {
    publishAhoraSlot();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    const row = rows().find((node) => node.textContent?.includes('Ritmo de presupuesto'));
    expect(row !== undefined).toBe(true);
    await press(row as HTMLElement);
    await until(() => !isOpen());
    expect(scrolled).toHaveBeenCalled();
    const section = document.querySelector('[data-section="ahora:pacing"]') as HTMLElement;
    await until(() => document.activeElement === section);
  });

  it('that section’s title goes there too', async () => {
    publishAhoraSlot();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    const title = within(menu() as HTMLElement)
      .getAllByTestId('live-tab-index-section')
      .find((node) => node.getAttribute('data-group') === 'ahora:pacing') as HTMLElement;
    expect(title.textContent).toBe('Ritmo del mes');
    await press(title);
    await until(() => !isOpen());
    expect(scrolled).toHaveBeenCalled();
    const section = document.querySelector('[data-section="ahora:pacing"]') as HTMLElement;
    await until(() => document.activeElement === section);
  });

  it('a click on a part goes there too', async () => {
    publishNow();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    await press(rows()[2] as HTMLElement);
    await until(() => !isOpen());
    const cell = document.querySelector(`[data-module-id="${moduleId(3)}"]`) as HTMLElement;
    expect(within(cell).getByTestId('live-index-arrival')).toBeTruthy();
  });
});

describe('the other tabs', () => {
  it('pressing another tab opens it and its index', async () => {
    store.publishTabIndex(store.tabIndexKey(BRAND_ID, BOARD_ID), 'base', {
      stream: { headline: moduleId(3), latestTurn: null, sections: [] },
      modules: [MODULES[2] as (typeof MODULES)[number]],
      sectionLabels: {},
    });
    render(<Page />);
    await press(screen.getByTestId('live-tab'));
    expect(opened).toEqual([BOARD_ID]);
    await until(() => menu()?.getAttribute('data-tab') === BOARD_ID);
    expect(rows().map((row) => row.textContent)).toEqual(['Oportunidades']);
  });

  it('a right-click on a saved tab still opens its own menu, and not the index', async () => {
    render(<Page />);
    await act(async () => {
      fireEvent.contextMenu(screen.getByTestId('live-tab'));
    });
    expect(
      await screen.findByRole('menuitem', { name: dashboard.live_canvases_rename }),
    ).toBeTruthy();
    expect(isOpen()).toBe(false);
    expect(opened).toEqual([]);
  });

  it('Ejecutar lists its sections in page order with their counts; an empty one is grey', async () => {
    store.publishTabIndex(store.tabIndexKey(BRAND_ID, 'execute'), 'execute', {
      hero: { id: 'execute-hero', label: 'La semana en una frase' },
      sectionsLabel: 'Secciones',
      sections: [
        {
          id: 'execute-acciones',
          icon: 'execute-acciones',
          label: 'Acciones',
          count: 7,
          emptyNote: 'nada aún',
        },
        {
          id: 'execute-plan',
          icon: 'execute-plan',
          label: 'Plan de la semana',
          count: 5,
          emptyNote: 'nada esta semana',
        },
        {
          id: 'execute-falta',
          icon: 'execute-falta',
          label: 'Qué falta del cliente',
          count: 2,
          hot: true,
          emptyNote: 'nada pendiente',
        },
        {
          id: 'execute-lanzamientos',
          icon: 'execute-lanzamientos',
          label: 'Lanzamientos',
          count: 0,
          emptyNote: 'nada listo',
        },
      ],
    });
    render(<Page />);
    await press(screen.getByTestId('live-tab-execute'));
    expect(executeOpened).toBe(1);
    await until(() => menu()?.getAttribute('data-tab') === 'execute');
    expect(rows().map((row) => row.textContent)).toEqual([
      'La semana en una frase',
      'Acciones7',
      'Plan de la semana5',
      'Qué falta del cliente2',
      'Lanzamientosnada listo',
    ]);
    expect(rows()[4]?.getAttribute('data-state')).toBe('empty');
  });
});

// Each default tab's index ends with its «Herramientas» (owner, 2026-12-31 night): links to the
// tool pages of the tab, in the same keyboard list as the parts. A tab a person made has none.
describe('«Herramientas» at the end of a default tab’s index', () => {
  const tools = () => within(menu() as HTMLElement).queryAllByTestId('live-tab-index-tool');

  it('Ahora ends with its tools, after every part: icon, name, one line and a link', async () => {
    publishNow();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    const group = within(menu() as HTMLElement).getByTestId('live-tab-index-tools');
    expect(group.textContent?.startsWith('Herramientas')).toBe(true);
    expect(tools().map((tool) => tool.getAttribute('data-tool'))).toEqual([
      'goals',
      'reports',
      'competition',
      'listening',
    ]);
    expect(tools()[0]?.textContent).toBe('MetasTus objetivos del mes');
    expect(tools()[0]?.getAttribute('href')).toBe('/goals');
    expect(tools()[1]?.getAttribute('href')).toBe('/scale?tab=reports');
    // Escucha has no page: it is a menu item that opens Live's sheet.
    expect(tools()[3]?.tagName).not.toBe('A');
    // The group comes after the last part, in the menu's one list of items.
    const items = Array.from((menu() as HTMLElement).querySelectorAll('[role="menuitem"]'));
    const lastPart = items.indexOf(rows().at(-1) as HTMLElement);
    expect(items.indexOf(tools()[0] as HTMLElement)).toBe(lastPart + 1);
    expect(within(menu() as HTMLElement).getByTestId('live-tab-index-keys').textContent).toContain(
      'ir o abrir',
    );
  });

  it('↓ runs from the last part into the tools as one list', async () => {
    publishNow();
    render(<Page />);
    await press(screen.getByTestId('live-tab-now'));
    act(() => (rows().at(-1) as HTMLElement).focus());
    await key('ArrowDown');
    expect(document.activeElement?.getAttribute('data-tool')).toBe('goals');
    await key('ArrowDown');
    expect(document.activeElement?.getAttribute('data-tool')).toBe('reports');
    await key('ArrowUp');
    await key('ArrowUp');
    expect(document.activeElement?.textContent).toBe('Salud de la cuentaleyendo');
  });

  it('Escucha asks Live’s header for its sheet and closes the index', async () => {
    publishNow();
    const asked: string[] = [];
    const listener = (event: Event) => {
      asked.push(String((event as CustomEvent).detail));
      event.preventDefault();
    };
    window.addEventListener('live:open-sheet', listener);
    try {
      render(<Page />);
      await press(screen.getByTestId('live-tab-now'));
      await press(tools()[3] as HTMLElement);
      expect(asked).toEqual(['listening']);
      await until(() => !isOpen());
    } finally {
      window.removeEventListener('live:open-sheet', listener);
    }
  });

  it('a starter panel lists its own tools; a tab a person made has none', async () => {
    store.publishTabIndex(store.tabIndexKey(BRAND_ID, PAID.id), 'base', {
      stream: { headline: moduleId(3), latestTurn: null, sections: [] },
      modules: [MODULES[2] as (typeof MODULES)[number]],
      sectionLabels: {},
    });
    store.publishTabIndex(store.tabIndexKey(BRAND_ID, BOARD_ID), 'base', {
      stream: { headline: moduleId(3), latestTurn: null, sections: [] },
      modules: [MODULES[2] as (typeof MODULES)[number]],
      sectionLabels: {},
    });
    render(<Page canvases={[PAID, board]} />);
    const [paidTab, boardTab] = screen.getAllByTestId('live-tab');
    await press(paidTab as HTMLElement);
    await until(() => menu()?.getAttribute('data-tab') === PAID.id);
    expect(tools().map((tool) => tool.getAttribute('data-tool'))).toEqual([
      'optimizer',
      'reports',
      'adWatches',
    ]);
    expect(tools()[0]?.textContent).toBe('OptimizadorAjustes de presupuesto por portafolio');
    await press(paidTab as HTMLElement);
    await until(() => !isOpen());
    await press(boardTab as HTMLElement);
    await until(() => menu()?.getAttribute('data-tab') === BOARD_ID);
    expect(within(menu() as HTMLElement).queryByTestId('live-tab-index-tools')).toBeNull();
    expect(
      within(menu() as HTMLElement).getByTestId('live-tab-index-keys').textContent,
    ).not.toContain('abrir');
  });

  it('Ejecutar ends with its tools, without Automatizaciones where it cannot be used', async () => {
    store.publishTabIndex(store.tabIndexKey(BRAND_ID, 'execute'), 'execute', {
      hero: { id: 'execute-hero', label: 'La semana en una frase' },
      sectionsLabel: 'Secciones',
      sections: [],
    });
    render(<Page />);
    await press(screen.getByTestId('live-tab-execute'));
    await until(() => menu()?.getAttribute('data-tab') === 'execute');
    expect(tools().map((tool) => tool.getAttribute('data-tool'))).toEqual([
      'optimizer',
      'adWatches',
      'commentRules',
    ]);
  });
});
