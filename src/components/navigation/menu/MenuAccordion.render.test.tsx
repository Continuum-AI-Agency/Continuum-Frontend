// The open left menu and the phone drawer (navigation v2, screens 04 and 10): an open section lists
// its tools, a line, then «Live» — the section's board — with how many parts it has; the chevron
// folds its parts in place. Invented data; stand-in: navigation.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import navigation from '../../../../messages/navigation/es.json';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/dashboard',
  useParams: () => ({ locale: 'es' }),
}));

let MenuAccordion: typeof import('./MenuAccordion').MenuAccordion;
let buildMenuModel: typeof import('./menuModel').buildMenuModel;
let publishTabIndex: typeof import('@/components/live/index/store').publishTabIndex;
beforeAll(async () => {
  ({ MenuAccordion } = await import('./MenuAccordion'));
  ({ buildMenuModel } = await import('./menuModel'));
  ({ publishTabIndex } = await import('@/components/live/index/store'));
}, COLD_IMPORT_TIMEOUT_MS);

const BRAND = '7d3e5a10-2b4c-4d6e-8f01-a2b3c4d5e6f8';
const PAID = '0b6f2a52-6d5c-4c3e-9a57-9d8e2f1c4b11';

const messages = navigation as Record<string, string>;
const t = (key: string, values?: Record<string, string | number>) => {
  if (key === 'navTabLiveAria') return `Live · ${values?.section}`;
  if (key === 'navToolCount') return `${values?.count} herramientas`;
  return messages[key] ?? key;
};

function Page() {
  const model = buildMenuModel({
    t,
    access: { locked: [], automations: true, hasLive: true },
    pathname: '/dashboard',
    params: new URLSearchParams(),
    rendersReady: 0,
    isAdmin: false,
    live: { boards: { paid: PAID }, onBoard: null, executeCount: null },
  });
  const Harness = () => {
    const [boards, setBoards] = useState<ReadonlySet<string>>(() => new Set());
    return (
      <MenuAccordion
        model={model}
        tall
        openGroups={new Set(['paid'])}
        onToggleGroup={() => {}}
        handlers={{}}
        brandId={BRAND}
        boardsOpen={boards}
        onToggleBoard={(id) =>
          setBoards((open) => {
            const next = new Set(open);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          })
        }
      />
    );
  };
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ navigation }}>
        <Harness />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

async function until(holds: () => boolean, timeout = 3_000) {
  const start = Date.now();
  while (!holds()) {
    if (Date.now() - start > timeout) throw new Error(`still waiting after ${timeout}ms`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  }
}

describe('an open section in the wide menu', () => {
  it('lists its tools, a line, then «Live» with how many parts its board has', async () => {
    publishTabIndex(`${BRAND}|${PAID}`, 'base', {
      stream: { headline: null, sections: [] } as never,
      modules: [],
      sectionLabels: {},
      opening: { label: 'Conclusión y qué haría' },
    });
    Page();
    const list = screen.getByTestId('nav-board-paid').closest('#nav-accordion-paid') as HTMLElement;
    const divider = screen.getByTestId('nav-board-divider-paid');
    expect(list.contains(divider)).toBe(true);
    // The line sits between the last tool and «Live».
    const order = [...list.querySelectorAll('[data-testid]')].map((el) =>
      el.getAttribute('data-testid'),
    );
    const lastTool = order.reduce(
      (last, id, index) => (id?.startsWith('nav-row-') ? index : last),
      -1,
    );
    expect(lastTool).toBeGreaterThan(-1);
    expect(order.indexOf('nav-board-divider-paid')).toBeGreaterThan(lastTool);
    expect(order.indexOf('nav-board-divider-paid')).toBe(order.indexOf('nav-board-paid') - 1);
    await until(() => screen.queryByTestId('nav-board-parts-count') !== null);
    expect(screen.getByTestId('nav-board-parts-count').textContent).toBe('1 parte');
  });

  it('the chevron folds the parts in place, collapsed at first', async () => {
    Page();
    const fold = screen.getByTestId('nav-board-fold-paid');
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByTestId('nav-board-part')).toHaveLength(0);
    await act(async () => {
      fireEvent.click(fold);
    });
    await until(() => screen.queryAllByTestId('nav-board-part').length > 0);
    expect(screen.getByTestId('nav-board-fold-paid').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByTestId('nav-board-part')[0]?.textContent).toBe('Conclusión y qué haría');
  });
});
