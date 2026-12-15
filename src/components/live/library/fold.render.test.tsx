// Module overload on Now: repeated MCP modules of one type on the reader's personal layer draw as
// their newest one, the layer says how many were grouped and by whom, and "Ver todos" draws every
// one again. Nothing is removed: the folding is display only. The canvas is the one RECORDED from
// the Backend Live service (scripts/live/fixtures/live-recorded.json), its last module copied five
// times as MCP modules on the personal layer; module bodies are stood in for.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type LiveModule, type LiveNowResponse, liveNowResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import recording from '../../../../scripts/live/fixtures/live-recorded.json';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const READER = '00000000-0000-4000-8000-0000000000e5';
const COPIES = 5;

const recordedNow = liveNowResponseSchema.parse(recording.now);
const BRAND_ID = recording.brandId;
const visible = recordedNow.modules.filter((module) => module.state !== 'removed');
const last = visible[visible.length - 1] as LiveModule;

const mcpCopies: LiveModule[] = Array.from({ length: COPIES }, (_, i) => ({
  ...last,
  id: `00000000-0000-4000-8000-00000000f0${String(i).padStart(2, '0')}`,
  origin: 'mcp',
  pinned: false,
  locked: false,
  layer: 'personal',
  ownerUserId: READER,
  updatedAt: `2026-01-0${i + 1}T00:00:00.000Z`,
}));
const jainaOne: LiveModule = {
  ...last,
  id: '00000000-0000-4000-8000-00000000f0aa',
  origin: 'jaina',
  layer: 'personal',
  ownerUserId: READER,
};
const base = recordedNow.modules
  .filter((module) => module.id !== last.id)
  .map((module) => ({ ...module, layer: 'base' as const }));
const overloadedNow: LiveNowResponse = {
  canvas: {
    ...recordedNow.canvas,
    moduleIds: [
      ...recordedNow.canvas.moduleIds.filter((id) => id !== last.id),
      ...mcpCopies.map((m) => m.id),
      jainaOne.id,
    ],
  },
  modules: [...base, ...mcpCopies, jainaOne],
};

mock.module('@/lib/api/http', () => {
  const request = async ({ path, method = 'GET' }: { path: string; method?: string }) => {
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'es' }),
}));
mock.module('../now/LiveModuleBody', () => ({
  LiveModuleBody: ({ module }: { module: LiveModule }) => <p>{module.title}</p>,
}));

let NowPanel: typeof import('../now/NowPanel').NowPanel;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  await (await import('@/components/live/archetypes')).preloadArchetypes();
  ({ NowPanel } = await import('../now/NowPanel'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/es.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

function drawNow(initialNow: LiveNowResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <NowPanel initialNow={initialNow} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const personalIds = () =>
  within(screen.getByTestId('live-now-personal-layer'))
    .getAllByTestId('live-cell')
    .map((cell) => cell.getAttribute('data-module-id'));

describe('repeated MCP modules on Now', () => {
  it('draw as their newest, tagged by origin, and come back with "Ver todos"', async () => {
    drawNow(overloadedNow);
    await waitFor(() => expect(screen.getByTestId('live-now-personal-layer')).toBeTruthy());
    await waitFor(() => expect(personalIds()).toHaveLength(2));
    expect(new Set(personalIds())).toEqual(new Set([mcpCopies[COPIES - 1]?.id, jainaOne.id]));

    const tally = screen.getByTestId('live-origin-tally');
    const tags = within(tally)
      .getAllByTestId('live-origin-tag')
      .map((tag) => [tag.getAttribute('data-origin-tag'), tag.textContent]);
    expect(tags).toEqual([
      ['jaina', 'Jaina1'],
      ['mcp', `MCP${COPIES}`],
    ]);
    expect(tally.textContent).toContain(`${COPIES - 1} módulos repetidos de MCP agrupados`);

    fireEvent.click(within(tally).getByTestId('live-origin-fold-toggle'));
    await waitFor(() => expect(personalIds()).toHaveLength(COPIES + 1));
  });
});
