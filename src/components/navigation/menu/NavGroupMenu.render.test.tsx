// A rail section and its panel (owner-approved menu A, 2026-12-31; navigation v2, 2027-01-01
// night): the section is a button with aria-haspopup="menu" and aria-expanded; the panel is
// role="menu", named after it; ↓, →, Enter open it; ↑ ↓ move; ← and Esc close it and give focus
// back to the section. It lists the section's tools, then «Live» — the section's board — whose
// chevron folds the board's parts in place: the label opens the board, a part opens it there. A
// grey row is disabled, the page the person is on says so, and a section with news is named by it.
// Invented data; stand-ins: navigation and the HTTP client (Ejecutar's four lists).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { liveExecutionsHttpPath } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { executeViews } from '@/components/live/execute/__fixtures__/executions';
import { ApiError } from '@/lib/api/errors';
import navigation from '../../../../messages/navigation/es.json';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/dashboard',
  useParams: () => ({ locale: 'es' }),
}));

// Ejecutar's four lists, answered from the invented views its page's tests use; anything else is
// not served (a board's own read is not needed here: the paid board's parts are published).
const executeReads: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = async ({ path }: { path: string }) => {
    const url = new URL(path, 'http://x');
    if (url.pathname === liveExecutionsHttpPath('list')) {
      const view = url.searchParams.get('view') as keyof ReturnType<typeof executeViews>;
      executeReads.push(view);
      return executeViews()[view];
    }
    throw new ApiError(`${path} is not served here`, 404);
  };
  return { request, http: { request } };
});

let NavGroupMenu: typeof import('./NavGroupMenu').NavGroupMenu;
let buildMenuModel: typeof import('./menuModel').buildMenuModel;
let publishTabIndex: typeof import('@/components/live/index/store').publishTabIndex;
beforeAll(async () => {
  ({ NavGroupMenu } = await import('./NavGroupMenu'));
  ({ buildMenuModel } = await import('./menuModel'));
  ({ publishTabIndex } = await import('@/components/live/index/store'));
}, COLD_IMPORT_TIMEOUT_MS);

const BRAND = '7d3e5a10-2b4c-4d6e-8f01-a2b3c4d5e6f7';
const PAID = '0b6f2a52-6d5c-4c3e-9a57-9d8e2f1c4b10';

const messages = navigation as Record<string, string>;
const t = (key: string, values?: Record<string, string | number>) => {
  if (key === 'navTrailReady') return `${values?.count} listos`;
  if (key === 'navToolCount') return `${values?.count} herramientas`;
  if (key === 'navGroupNews') return `${values?.group}: ${values?.tool} · ${values?.trail}`;
  if (key === 'navTabLiveAria') return `Live · ${values?.section}`;
  if (key === 'navExecuteCount') return `${values?.section}: ${values?.count} pendientes`;
  return messages[key] ?? key;
};

function groupOf(
  id: string,
  over: { rendersReady?: number; automations?: boolean; path?: string },
) {
  const model = buildMenuModel({
    t,
    access: { locked: [], automations: over.automations ?? true, hasLive: true },
    pathname: over.path ?? '/dashboard',
    params: new URLSearchParams(),
    rendersReady: over.rendersReady ?? 0,
    isAdmin: false,
    live: { boards: { paid: PAID }, onBoard: null, executeCount: 4 },
  });
  const group = model.groups.find((one) => one.id === id);
  if (!group) throw new Error(`no group ${id}`);
  return group;
}

const picked: string[] = [];
function renderGroup(
  id: string,
  over: Parameters<typeof groupOf>[1] & { boardOpen?: boolean } = {},
) {
  const Harness = () => {
    const [boardOpen, setBoardOpen] = useState(Boolean(over.boardOpen));
    return (
      <NavGroupMenu
        group={groupOf(id, over)}
        brandId={BRAND}
        boardOpen={boardOpen}
        onToggleBoard={() => setBoardOpen((open) => !open)}
        handlers={{
          onAction: (row) => picked.push(`action:${row.id}`),
          onBoard: (board, part, event) => {
            event?.preventDefault();
            picked.push(`board:${board.ariaLabel}${part ? `>${part.title}` : ''}`);
          },
        }}
      />
    );
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ navigation }}>
        <Harness />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  picked.length = 0;
  executeReads.length = 0;
});

const trigger = (id: string) => screen.getByTestId(`nav-group-${id}`);
const panel = (id: string) => screen.queryByTestId(`nav-panel-${id}`);
const key = async (k: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: k });
  });
};
async function until(holds: () => boolean, timeout = 3_000) {
  const start = Date.now();
  while (!holds()) {
    if (Date.now() - start > timeout) throw new Error(`still waiting after ${timeout}ms`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  }
}

const openPanel = async (id: string) => {
  act(() => trigger(id).focus());
  await key('ArrowDown');
  await until(() => panel(id) !== null);
  return panel(id) as HTMLElement;
};

describe('a rail section', () => {
  it('is a button that says it opens a menu, closed at first', () => {
    renderGroup('paid');
    const button = trigger('paid');
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Canales Pagos');
    expect(button.textContent).toBe('Canales Pagos');
    expect(panel('paid')).toBeNull();
  });

  it('→ opens its panel: the tools first, then «Live», the section’s board', async () => {
    renderGroup('paid');
    act(() => trigger('paid').focus());
    await key('ArrowRight');
    await until(() => panel('paid') !== null);
    expect(trigger('paid').getAttribute('aria-expanded')).toBe('true');
    const menu = panel('paid') as HTMLElement;
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.getAttribute('aria-label')).toBe('Canales Pagos');
    expect(menu.textContent).toContain('3 herramientas');
    const rows = within(menu).getAllByRole('menuitem');
    expect(rows.map((row) => row.getAttribute('aria-label') ?? row.textContent)).toEqual([
      'Optimizador',
      'Reportes',
      'Monitoreo de anuncios',
      'Live · Canales Pagos',
    ]);
    const live = screen.getByTestId('nav-board-paid');
    expect(live.getAttribute('href')).toBe(`/dashboard?canvas=${PAID}`);
    expect(live.textContent).toContain('Live');
  });

  it('the label opens the board; the chevron only folds its parts, collapsed at first', async () => {
    publishTabIndex(`${BRAND}|${PAID}`, 'base', {
      stream: { headline: null, sections: [] } as never,
      modules: [],
      sectionLabels: {},
      opening: { label: 'Conclusión y qué haría' },
    });
    renderGroup('paid');
    await openPanel('paid');
    const fold = screen.getByTestId('nav-board-fold-paid');
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('nav-board-parts-paid')).toBeNull();
    await act(async () => {
      fireEvent.click(fold);
    });
    expect(picked).toEqual([]);
    await until(() => screen.queryByTestId('nav-board-parts-paid') !== null);
    expect(screen.getByTestId('nav-board-fold-paid').getAttribute('aria-expanded')).toBe('true');
    const part = await (async () => {
      await until(() => screen.queryAllByTestId('nav-board-part').length > 0);
      return screen.getAllByTestId('nav-board-part')[0] as HTMLElement;
    })();
    expect(part.textContent).toContain('Conclusión y qué haría');
    await act(async () => {
      fireEvent.click(part);
    });
    expect(picked).toEqual(['board:Live · Canales Pagos>Conclusión y qué haría']);
  });

  // Screens 01 and 05: «Live · 7 partes», folded or not, once the board's parts are known.
  it('«Live» says how many parts its board has, while still folded', async () => {
    publishTabIndex(`${BRAND}|${PAID}`, 'base', {
      stream: { headline: null, sections: [] } as never,
      modules: [],
      sectionLabels: {},
      opening: { label: 'Conclusión y qué haría' },
    });
    renderGroup('paid');
    await openPanel('paid');
    expect(screen.getByTestId('nav-board-fold-paid').getAttribute('aria-expanded')).toBe('false');
    await until(() => screen.queryByTestId('nav-board-parts-count') !== null);
    expect(screen.getByTestId('nav-board-parts-count').textContent).toBe('1 parte');
  });

  // Screen 06: «Acciones 10 · Plan de la semana 6 · Qué falta del cliente 4 (red)…» before the page
  // draws; its four lists are read when the row unfolds, never when the menu only opens.
  it('Ejecutar’s parts carry its sections’ counts once unfolded, what the client owes in red', async () => {
    renderGroup('execute');
    await openPanel('execute');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(executeReads).toEqual([]);
    await act(async () => {
      fireEvent.click(screen.getByTestId('nav-board-fold-execute'));
    });
    const part = (title: string) =>
      screen.queryAllByTestId('nav-board-part').find((row) => row.textContent?.startsWith(title)) ??
      null;
    await until(() => part('Plan de la semana')?.textContent === 'Plan de la semana6');
    expect(part('Lanzamientos')?.textContent).toBe('Lanzamientos3');
    const owed = part('Qué falta del cliente') as HTMLElement;
    expect(owed.textContent).toBe('Qué falta del cliente4');
    expect(owed.lastElementChild?.className).toContain('text-[var(--live-chrome-bad)]');
    expect([...executeReads].sort()).toEqual(['active', 'blockers', 'history', 'week']);
  });

  it('Ejecutar’s «Live» shows what waits, not its parts', async () => {
    renderGroup('execute');
    await openPanel('execute');
    expect(screen.getByTestId('nav-board-execute').textContent).toContain('4');
    expect(screen.queryByTestId('nav-board-parts-count')).toBeNull();
  });

  it('clicking «Live» opens the section’s board', async () => {
    renderGroup('paid');
    await openPanel('paid');
    await act(async () => {
      fireEvent.click(screen.getByTestId('nav-board-paid'));
    });
    expect(picked).toEqual(['board:Live · Canales Pagos']);
  });

  it('a section without its board keeps its tools and draws no «Live»', async () => {
    renderGroup('creative');
    await openPanel('creative');
    expect(screen.queryByTestId('nav-board-creative')).toBeNull();
    expect(screen.getByTestId('nav-row-canvas')).not.toBeNull();
  });

  it('↓ moves through the rows; ← closes the panel and gives focus back to the section', async () => {
    renderGroup('organic');
    await openPanel('organic');
    await until(() => document.activeElement?.textContent === 'Calendario');
    await key('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Análisis orgánico');
    await key('ArrowLeft');
    await until(() => panel('organic') === null);
    await until(() => document.activeElement === trigger('organic'));
  });

  it('Esc closes it too', async () => {
    renderGroup('organic');
    await openPanel('organic');
    await key('Escape');
    await until(() => panel('organic') === null);
    expect(trigger('organic').getAttribute('aria-expanded')).toBe('false');
  });

  it('Escucha, which has no page, runs its action', async () => {
    renderGroup('organic');
    await openPanel('organic');
    const escucha = screen.getByTestId('nav-row-listening');
    expect(escucha.tagName).not.toBe('A');
    await act(async () => {
      fireEvent.click(escucha);
    });
    expect(picked).toEqual(['action:listening']);
  });

  it('a grey Automatizaciones is disabled and says «Próximamente»', async () => {
    renderGroup('execute', { automations: false });
    await openPanel('execute');
    const row = screen.getByTestId('nav-row-automations');
    expect(row.getAttribute('aria-disabled')).toBe('true');
    expect(row.textContent).toContain(messages.comingSoon);
  });

  it('the page the person is on is marked in its panel, and its section too', async () => {
    renderGroup('execute', { path: '/automations' });
    expect(trigger('execute').getAttribute('data-current')).toBe('true');
    await openPanel('execute');
    expect(screen.getByTestId('nav-row-automations').getAttribute('aria-current')).toBe('page');
  });

  it('Ejecutar wears its open items on the entry and on its «Live» row', async () => {
    renderGroup('execute');
    expect(trigger('execute').getAttribute('aria-label')).toBe('Ejecutar: 4 pendientes');
    expect(screen.getByTestId('nav-badge-execute').textContent).toBe('4');
    await openPanel('execute');
    expect(screen.getByTestId('nav-board-execute').textContent).toContain('4');
  });

  it('a section with ready renders wears the dot and is named by the news', () => {
    renderGroup('creative', { rendersReady: 3 });
    expect(trigger('creative').getAttribute('aria-label')).toBe('Creativos: Forge · 3 listos');
    expect(trigger('creative').querySelector('[aria-hidden="true"].rounded-full')).not.toBeNull();
  });
});
