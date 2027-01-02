// A tab's index on a phone (owner pick A, screens p1–p2, 2026-12-28): the sheet lists every tab as
// a chip and the open tab's parts below; a chip switches tabs and the list follows while the sheet
// stays open; a part closes the sheet, then the page scrolls to it and it glows once. Navigation v2
// (2027-01-01, NV6 a): the bar keeps Ahora fixed, the tabs people made scroll in a strip beside it,
// and «+N» (the tabs out of view) opens the sheet, as does the open tab pressed again. Invented ids
// and titles; stand-ins: matchMedia (a phone's width), the HTTP client, navigation, the toast and
// the brand-role read.

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import type { LiveCanvas } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { BRAND_ID, liveModule, moduleId } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BOARD_ID = '00000000-0000-4000-8000-0000000000c9';

// A phone's viewport (390px wide), restored after each test.
const realMatchMedia = window.matchMedia;
const phoneMatchMedia = ((query: string) => {
  const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
  const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
  const matches = (max ? 390 <= Number(max[1]) : true) && (min ? 390 >= Number(min[1]) : true);
  return {
    matches,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as MediaQueryList;
}) as typeof window.matchMedia;
mock.module('@/lib/api/http', () => {
  const request = () => new Promise(() => {});
  return { request, http: { request } };
});
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => 'owner' }));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'es' }),
}));
type ShownToast = {
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
};
const toasts: ShownToast[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: (toast: ShownToast) => toasts.push(toast) }),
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
  liveModule(2, { title: 'Oportunidades', archetype: 'feed' }),
  liveModule(3, { title: 'Campañas principales', archetype: 'table' }),
];

const layerOf = (headline: number, rest: number[]) => ({
  stream: {
    headline: moduleId(headline),
    latestTurn: null,
    sections: rest.length
      ? [
          {
            key: 'family:operations',
            kind: 'family' as const,
            family: 'operations' as const,
            placements: rest.map((n, index) => ({
              id: moduleId(n),
              col: 1,
              colSpan: 12,
              row: index + 1,
              rowSpan: 1,
            })),
            rows: rest.map(() => 'short' as const),
            columns: 12,
            band: 0,
            col: 1,
            leadId: moduleId(rest[0] ?? headline),
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ]
      : [],
  },
  modules: MODULES,
  sectionLabels: { 'family:operations': 'Operación' },
});

const opened: Array<string | null> = [];

function Page({ canvases = [board] }: { canvases?: LiveCanvas[] }) {
  const [canvasId, setCanvasId] = useState<string | null>(null);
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
            onOpenCanvas={(id) => {
              opened.push(id);
              setCanvasId(id);
            }}
            onShowSessions={() => {}}
          />
          <main>
            {MODULES.map((module) => (
              <div
                key={module.id}
                className="relative"
                data-testid="live-cell"
                data-module-id={module.id}
              >
                <ArrivalMark target={`module:${module.id}`} />
                {module.title}
              </div>
            ))}
          </main>
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

/** Waits, inside act, until `holds` is true (plain booleans only: see TabIndex.render.test). */
async function until(holds: () => boolean, timeout = 3_000) {
  const start = Date.now();
  while (!holds()) {
    if (Date.now() - start > timeout) throw new Error(`still waiting after ${timeout}ms`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  }
}

let scrolled: ReturnType<typeof spyOn>;
beforeEach(() => {
  window.matchMedia = phoneMatchMedia;
  scrolled = spyOn(window, 'scrollTo').mockImplementation(() => {});
  store.publishTabIndex(store.tabIndexKey(BRAND_ID, 'now'), 'base', layerOf(1, [2]));
  store.publishTabIndex(store.tabIndexKey(BRAND_ID, BOARD_ID), 'base', layerOf(3, []));
});
afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
  store.resetTabIndexStore();
  scrolled.mockRestore();
  opened.length = 0;
  toasts.length = 0;
  window.localStorage.clear();
});

const sheet = () => screen.queryByTestId('live-tabs-picker-menu');
const rowTitles = () =>
  within(sheet() as HTMLElement)
    .queryAllByTestId('live-tab-index-row')
    .map((row) => row.textContent);
const tap = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

describe('the phone’s tab sheet', () => {
  it('shows every tab as a chip, the open tab’s parts, and the "+" entries', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    const chips = within(sheet() as HTMLElement).getAllByTestId('live-tabs-picker-item');
    expect(chips.map((chip) => chip.textContent)).toEqual(['Ahora', 'Revisión semanal']);
    expect(chips[0]?.getAttribute('aria-current')).toBe('page');
    expect(chips.every((chip) => chip.className.includes('h-[44px]'))).toBe(true);
    expect(within(sheet() as HTMLElement).getByTestId('live-tab-index-header').textContent).toBe(
      'En Ahora· 2 partes',
    );
    expect(rowTitles()).toEqual(['Resumen de Jaina', 'Oportunidades']);
    expect(within(sheet() as HTMLElement).getByText('Operación')).toBeTruthy();
    const actions = within(sheet() as HTMLElement).getByTestId('live-tabs-picker-actions');
    expect(
      within(actions)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      dashboard.live_topbar_new_panel,
      dashboard.live_topbar_sessions,
      expect.any(String),
      dashboard.live_topbar_library,
    ]);
  });

  it('dims the page with a scrim the light theme does not repaint opaque', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    const scrim = document.querySelector('[data-slot="sheet-overlay"]');
    expect(scrim !== null).toBe(true);
    // globals.css turns any `bg-black*` class into an opaque muted fill under data-theme=light.
    expect(String(scrim?.className).includes('bg-black')).toBe(false);
    expect(String(scrim?.className).includes('var(--live-ink)')).toBe(true);
  });

  it('a chip switches tabs and the list follows, with the sheet still open', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    const chips = within(sheet() as HTMLElement).getAllByTestId('live-tabs-picker-item');
    await tap(chips[1] as HTMLElement);
    expect(opened).toEqual([BOARD_ID]);
    await until(() => rowTitles().join() === 'Campañas principales');
    expect(sheet() !== null).toBe(true);
    expect(within(sheet() as HTMLElement).getByTestId('live-tab-index-header').textContent).toBe(
      'En Revisión semanal· 1 parte',
    );
    // The open tab's chip does nothing.
    await tap(
      within(sheet() as HTMLElement).getAllByTestId('live-tabs-picker-item')[1] as HTMLElement,
    );
    expect(opened).toEqual([BOARD_ID]);
  });

  it('a part closes the sheet, then the page scrolls to it and it glows', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    const row = within(sheet() as HTMLElement).getAllByTestId('live-tab-index-row')[1];
    expect(row?.className.includes('min-h-[46px]')).toBe(true);
    await tap(row as HTMLElement);
    await until(() => sheet() === null);
    await until(() => scrolled.mock.calls.length > 0);
    const cell = document.querySelector(`[data-module-id="${moduleId(2)}"]`) as HTMLElement;
    expect(within(cell).queryByTestId('live-index-arrival') !== null).toBe(true);
    expect(opened).toEqual([]);
  });

  it('a section title closes the sheet, then the page goes to that section', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    const title = within(sheet() as HTMLElement).getByTestId('live-tab-index-section');
    expect(title.textContent).toBe('Operación');
    expect(title.getAttribute('aria-label')).toBe('Ir a Operación');
    await tap(title);
    await until(() => sheet() === null);
    await until(() => scrolled.mock.calls.length > 0);
    const cell = document.querySelector(`[data-module-id="${moduleId(2)}"]`) as HTMLElement;
    expect(within(cell).queryByTestId('live-index-arrival') !== null).toBe(true);
    expect(opened).toEqual([]);
  });
});

// A default tab's parts end with its «Herramientas» (owner, 2026-12-31 night); a tab a person
// made has none.
describe('«Herramientas» in the phone’s sheet', () => {
  const tools = () => within(sheet() as HTMLElement).queryAllByTestId('live-tab-index-tool');

  it('Ahora’s parts end with its tools, each a link with its name and one line', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    const group = within(sheet() as HTMLElement).getByTestId('live-tab-index-tools');
    expect(group.getAttribute('aria-label')).toBe('Herramientas');
    expect(tools().map((tool) => tool.getAttribute('data-tool'))).toEqual([
      'goals',
      'reports',
      'competition',
      'listening',
    ]);
    expect(tools()[0]?.getAttribute('href')).toBe('/goals');
    expect(tools()[0]?.textContent).toBe('MetasTus objetivos del mes');
    expect(tools().every((tool) => tool.className.includes('min-h-[52px]'))).toBe(true);
    // After the parts, inside the same list.
    const list = within(sheet() as HTMLElement).getByTestId('live-tab-index-list');
    expect(list.lastElementChild).toBe(group);
  });

  it('following a tool closes the sheet', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    await tap(tools()[0] as HTMLElement);
    await until(() => sheet() === null);
  });

  it('Escucha closes the sheet, then asks Live’s header for its own sheet', async () => {
    const asked: string[] = [];
    const listener = (event: Event) => {
      asked.push(String((event as CustomEvent).detail));
      event.preventDefault();
    };
    window.addEventListener('live:open-sheet', listener);
    try {
      render(<Page />);
      await tap(screen.getByTestId('live-tabs-picker'));
      await until(() => sheet() !== null);
      await tap(tools()[3] as HTMLElement);
      await until(() => sheet() === null);
      await until(() => asked.length > 0);
      expect(asked).toEqual(['listening']);
    } finally {
      window.removeEventListener('live:open-sheet', listener);
    }
  });

  it('a tab a person made has no tools', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tabs-picker'));
    await until(() => sheet() !== null);
    const chips = within(sheet() as HTMLElement).getAllByTestId('live-tabs-picker-item');
    await tap(chips[1] as HTMLElement);
    await until(() => rowTitles().join() === 'Campañas principales');
    expect(within(sheet() as HTMLElement).queryByTestId('live-tab-index-tools')).toBeNull();
  });
});

// NV6 a (screen 09): Ahora fixed, the tabs people made in a strip that scrolls sideways, «+N».
describe('the phone’s bar', () => {
  it('keeps Ahora fixed and scrolls the other tabs in a strip beside it', () => {
    render(<Page />);
    const now = screen.getByTestId('live-tab-now');
    expect(now.className.split(/\s+/)).toContain('shrink-0');
    expect(now.getAttribute('aria-selected')).toBe('true');
    const strip = screen.getByTestId('live-tabs-strip');
    const classes = strip.className.split(/\s+/);
    expect(classes).toContain('overflow-x-auto');
    expect(classes).toContain('min-w-0');
    expect(within(strip).getByTestId('live-tab').textContent).toBe('Revisión semanal');
    expect(within(strip).queryByTestId('live-tab-now')).toBeNull();
  });

  // Room on a 390px bar: «+N» (or its chevron) is the sheet's one door, so no tab wears a chevron,
  // and the strip fades at its end while tabs run past it (the mockup's fade).
  it('no tab wears a chevron; the strip fades while tabs run past its end', () => {
    render(<Page />);
    const bar = screen.getByTestId('live-tabs');
    expect(
      bar.querySelector('[role="tab"] svg.lucide-chevron-down, [role="tab"] svg.icon-chevron-down'),
    ).toBeNull();
    expect(screen.getByTestId('live-tabs-strip').getAttribute('data-fade')).toBe('true');
  });

  it('«+N» counts the tabs out of view and opens the sheet', async () => {
    render(<Page />);
    // No layout here: the one tab of the strip counts as out of view.
    const more = screen.getByTestId('live-tabs-picker');
    expect(more.textContent).toBe('+1');
    // A soft pill inside the 44px target (the mockup's «+4»), not a 44px disc.
    const pill = within(more).getByTestId('live-tabs-picker-count');
    expect(pill.className).toContain('rounded-full');
    expect(more.className).not.toContain('rounded-full');
    expect(more.getAttribute('aria-haspopup')).toBe('dialog');
    expect(more.getAttribute('aria-label')).toBe(dashboard.live_topbar_tabs);
    await tap(more);
    await until(() => sheet() !== null);
  });

  it('a tab in the strip opens its board; the open tab pressed again opens the sheet', async () => {
    render(<Page />);
    await tap(screen.getByTestId('live-tab'));
    expect(opened).toEqual([BOARD_ID]);
    expect(sheet()).toBeNull();
    await tap(screen.getByTestId('live-tab'));
    await until(() => sheet() !== null);
    expect(opened).toEqual([BOARD_ID]);
    expect(within(sheet() as HTMLElement).getByTestId('live-tab-index-header').textContent).toBe(
      'En Revisión semanal· 1 parte',
    );
  });

  it('with no tabs of their own, the sheet still opens from a plain chevron', async () => {
    render(<Page canvases={[]} />);
    expect(screen.queryByTestId('live-tabs-strip')).toBeNull();
    const more = screen.getByTestId('live-tabs-picker');
    expect(more.textContent).toBe('');
    await tap(more);
    await until(() => sheet() !== null);
  });
});

// Mockups 08/12: a board a Claude conversation just opened is new until it is opened here.
describe('a board Claude opened', () => {
  const claudeBoard: LiveCanvas = {
    ...board,
    id: '5c1e0b9a-7d2f-4e3a-9b8c-1f2e3d4c5b6a',
    name: 'Claude · 1 ene · Ventas por ciudad',
    createdBy: '00000000-0000-4000-8000-0000000000aa',
    createdAt: new Date().toISOString(),
  };

  it('comes right after Ahora on a phone, outlined with a dot, and the page says so once', async () => {
    render(<Page canvases={[board, claudeBoard]} />);
    await until(() => screen.queryByTestId('live-tab-fresh') !== null);
    const tabs = within(screen.getByTestId('live-tabs-strip')).getAllByTestId('live-tab');
    expect(tabs.map((tab) => tab.textContent?.startsWith('Claude'))).toEqual([true, false]);
    expect(tabs[0]?.getAttribute('data-fresh')).toBe('true');
    expect(within(tabs[0] as HTMLElement).getByTestId('live-tab-fresh')).toBeTruthy();
    await until(() => toasts.length === 1);
    expect(toasts[0]?.title).toBe('Claude abrió un tablero: «Claude · 1 ene · Ventas por ciudad»');
    expect(toasts[0]?.description).toBe(dashboard.live_claude_board_body);
    expect(toasts[0]?.action?.label).toBe(dashboard.live_claude_board_open);
    await act(async () => toasts[0]?.action?.onClick());
    expect(opened).toEqual([claudeBoard.id]);
    await until(() => screen.queryByTestId('live-tab-fresh') === null);
    expect(toasts).toHaveLength(1);
  });

  it('stays last in the row on a wide screen', async () => {
    window.matchMedia = realMatchMedia;
    render(<Page canvases={[board, claudeBoard]} />);
    await until(() => screen.queryByTestId('live-tab-fresh') !== null);
    const tabs = screen.getAllByTestId('live-tab');
    expect(tabs.at(-1)?.textContent?.startsWith('Claude')).toBe(true);
  });
});
