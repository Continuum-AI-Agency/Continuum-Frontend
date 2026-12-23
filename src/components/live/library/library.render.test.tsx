// The Module library, drawn: the gallery groups by use case and previews each module's form over
// sample data; a module the brand cannot read says it needs a connection; configuring composes one
// statement from the chips and "Agregar al lienzo" sends the ordinary place op. The HTTP client is
// the only stub. Entries are synthetic (generic titles, no brand).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type {
  LiveCanvas,
  LiveLibraryConfigResponse,
  LiveLibraryEntry,
  LiveModule,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type * as LibraryModule from './index';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '00000000-0000-4000-8000-0000000000b1';
const SAVED = '00000000-0000-4000-8000-0000000000c2';
const NOW = '00000000-0000-4000-8000-0000000000c1';

const entry = (over: Partial<LiveLibraryEntry>): LiveLibraryEntry => ({
  type: 'sample-type',
  useCase: 'paid',
  archetype: 'kpi_strip',
  kind: 'read',
  size: 'M',
  title: { es: 'Resumen de pauta', en: 'Paid summary' },
  question: { es: '¿Cómo va la pauta?', en: 'How is paid doing?' },
  needs: ['meta_ads'],
  connected: true,
  configurable: true,
  ...over,
});

const ENTRIES: LiveLibraryEntry[] = [
  ...Array.from({ length: 8 }, (_, i) =>
    entry({
      type: `paid-sample-${i}`,
      archetype: i % 2 ? 'timeseries' : 'kpi_strip',
      title: { es: `Pauta ${i}`, en: `Paid ${i}` },
    }),
  ),
  entry({
    type: 'google-sample',
    title: { es: 'Búsqueda en Google', en: 'Google search' },
    needs: ['google_ads'],
    connected: false,
  }),
  entry({
    type: 'organic-sample',
    useCase: 'organic',
    archetype: 'breakdown',
    title: { es: 'Alcance orgánico', en: 'Organic reach' },
    needs: ['instagram'],
  }),
];

const CONFIG: LiveLibraryConfigResponse = {
  type: 'paid-sample-0',
  question: { es: '¿Cómo va la pauta?', en: 'How is paid doing?' },
  ingredients: [
    {
      kind: 'range',
      label: { es: 'Rango', en: 'Range' },
      param: 'range',
      current: { value: 'last_30d', label: { es: 'últimos 30 días', en: 'last 30 days' }, type: 'paid-sample-0', params: {} },
      alternatives: [
        { value: 'last_7d', label: { es: 'últimos 7 días', en: 'last 7 days' }, type: 'paid-sample-0', params: { range: 'last_7d' } },
      ],
    },
    {
      kind: 'filter',
      label: { es: 'Cuenta', en: 'Account' },
      param: 'adAccountId',
      current: { value: 'auto', label: { es: 'cuenta automática', en: 'automatic account' }, type: 'paid-sample-0', params: {} },
      alternatives: [
        { value: 'act_100', label: { es: 'Cuenta A', en: 'Account A' }, type: 'paid-sample-0', params: { adAccountId: 'act_100' } },
      ],
    },
  ],
  sizes: ['S', 'M', 'L', 'XL'],
  defaultSize: 'M',
};

const canvas = (id: string, kind: 'now' | 'saved', name: string, locked = false): LiveCanvas => ({
  id,
  brandId: BRAND,
  name,
  kind,
  locked,
  moduleIds: [],
  turn: 0,
  createdBy: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method = 'GET', body }: { path: string; method?: string; body?: unknown }) => {
    sent.push({ path, method, body });
    const url = new URL(path, 'http://x');
    if (url.pathname === '/api/live/library') return { entries: ENTRIES, connected: ['meta_ads', 'instagram'] };
    if (url.pathname.startsWith('/api/live/library/')) return CONFIG;
    if (url.pathname === '/api/live/canvases')
      return {
        canvases: [
          canvas(NOW, 'now', 'Now'),
          canvas(SAVED, 'saved', 'Tablero semanal'),
          canvas('00000000-0000-4000-8000-0000000000c3', 'saved', 'Bloqueado', true),
        ],
      };
    if (url.pathname === '/api/live/ops') return { modules: [] as LiveModule[] };
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Library: typeof LibraryModule;
beforeAll(async () => {
  Library = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

function Providers({ locale, children }: { locale: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC" onError={() => undefined}>
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const renderLibrary = (locale = 'es') =>
  render(
    <Providers locale={locale}>
      <Library.LibraryView brandId={BRAND} />
    </Providers>,
  );

describe('LibraryView', () => {
  it('groups by use case in Spanish, shows six per group and the rest on demand', async () => {
    renderLibrary();
    expect(await screen.findByText('Biblioteca de módulos')).toBeTruthy();
    const groups = await screen.findAllByTestId('live-library-group');
    expect(groups.map((g) => g.getAttribute('data-use-case'))).toEqual(['paid', 'organic']);
    const paid = groups[0] as HTMLElement;
    expect(within(paid).getAllByTestId('live-library-card')).toHaveLength(6);
    fireEvent.click(within(paid).getByTestId('live-library-more'));
    expect(within(paid).getAllByTestId('live-library-card')).toHaveLength(8);
  });

  it('hides what needs a connection by default and says so when shown', async () => {
    renderLibrary();
    await screen.findAllByTestId('live-library-group');
    expect(screen.queryByText('Búsqueda en Google')).toBeNull();
    fireEvent.click(screen.getByTestId('live-library-ready'));
    fireEvent.change(screen.getByLabelText('Buscar un módulo'), { target: { value: 'google' } });
    const card = (await screen.findByText('Búsqueda en Google')).closest('li') as HTMLElement;
    expect(card.getAttribute('data-connected')).toBe('false');
    expect(within(card).getByTestId('live-library-needs-connection')).toBeTruthy();
    expect(within(card).queryByTestId('live-library-open')).toBeNull();
  });

  it('every card carries a preview of its own form', async () => {
    renderLibrary();
    const cards = await screen.findAllByTestId('live-library-card');
    for (const card of cards) {
      expect(within(card).getByTestId('live-library-preview').getAttribute('data-archetype')).toBe(
        ENTRIES.find((e) => e.type === card.getAttribute('data-type'))?.archetype ?? null,
      );
    }
  });

  it('search narrows the gallery', async () => {
    renderLibrary();
    await screen.findAllByTestId('live-library-group');
    fireEvent.change(screen.getByLabelText('Buscar un módulo'), { target: { value: 'organico' } });
    await waitFor(() => expect(screen.getAllByTestId('live-library-card')).toHaveLength(1));
  });

  it('configures window, account, size and canvas, then sends one place op', async () => {
    renderLibrary();
    const cards = await screen.findAllByTestId('live-library-card');
    fireEvent.click(within(cards[0] as HTMLElement).getByTestId('live-library-open'));
    const dialog = await screen.findByTestId('live-library-configure');
    fireEvent.click(await within(dialog).findByText('últimos 7 días'));
    fireEvent.click(within(dialog).getByText('Cuenta A'));
    fireEvent.click(within(dialog).getByText('Grande'));
    const canvases = await within(dialog).findAllByTestId('live-library-canvas');
    expect(canvases.map((c) => c.textContent)).toEqual(['Ahora', 'Tablero semanal']);
    fireEvent.click(within(dialog).getByText('Tablero semanal'));
    fireEvent.click(within(dialog).getByTestId('live-library-add'));
    await waitFor(() => expect(sent.some((s) => s.path === '/api/live/ops')).toBe(true));
    const op = sent.find((s) => s.path === '/api/live/ops')?.body as {
      canvasId?: string;
      ops: Array<{ op: string; module: { type: string; params?: Record<string, string>; size?: string } }>;
    };
    expect(op.canvasId).toBe(SAVED);
    expect(op.ops[0]).toEqual({
      op: 'place',
      module: { type: 'paid-sample-0', params: { range: 'last_7d', adAccountId: 'act_100' }, size: 'L' },
    });
  });

  it('speaks English for an English reader', async () => {
    renderLibrary('en');
    expect(await screen.findByText('Module library')).toBeTruthy();
    expect(await screen.findByText('Paid 0')).toBeTruthy();
  });
});
