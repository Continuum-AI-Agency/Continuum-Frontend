// Now in two layers: the shared base first, then the reader's own questions under "Your
// questions", each in its canvas order; no section at all when the reader has asked nothing; and a
// personal answer landing never moves a base module. The canvas is the one RECORDED from the
// Backend Live service (scripts/live/fixtures/live-recorded.json) with its last modules moved onto
// a personal layer; module bodies are stood in for (their drawing is not what is under test), and
// the HTTP client is the only other stand-in.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type LiveModule, type LiveNowResponse, liveNowResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import recording from '../../../../scripts/live/fixtures/live-recorded.json';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const READER = '00000000-0000-4000-8000-0000000000e5';

const recordedNow = liveNowResponseSchema.parse(recording.now);
const BRAND_ID = recording.brandId;
const visible = recordedNow.modules.filter((module) => module.state !== 'removed');
const PERSONAL_COUNT = 2;
const personalIds = new Set(visible.slice(-PERSONAL_COUNT).map((module) => module.id));

const asPersonal = (module: LiveModule): LiveModule => ({
  ...module,
  layer: 'personal',
  ownerUserId: READER,
});

/** The recorded Now with its last modules on the reader's personal layer. */
const layeredNow: LiveNowResponse = {
  canvas: recordedNow.canvas,
  modules: recordedNow.modules.map((module) =>
    personalIds.has(module.id) ? asPersonal(module) : { ...module, layer: 'base' },
  ),
};
/** The same canvas with no personal layer at all. */
const baseOnlyNow: LiveNowResponse = {
  canvas: {
    ...recordedNow.canvas,
    moduleIds: recordedNow.canvas.moduleIds.filter((id) => !personalIds.has(id)),
  },
  modules: recordedNow.modules.filter((module) => !personalIds.has(module.id)),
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
  useParams: () => ({ locale: 'en' }),
}));
mock.module('./LiveModuleBody', () => ({
  LiveModuleBody: ({ module }: { module: LiveModule }) => <p>{module.title}</p>,
}));

let NowPanel: typeof import('./NowPanel').NowPanel;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let foldModulesIntoCache: typeof import('@/lib/live/api').foldModulesIntoCache;
beforeAll(async () => {
  await (await import('@/components/live/archetypes')).preloadArchetypes();
  ({ NowPanel } = await import('./NowPanel'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ foldModulesIntoCache } = await import('@/lib/live/api'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;
const LABEL = messages.dashboard?.live_now_layer_personal;

function drawNow(initialNow: LiveNowResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <NowPanel initialNow={initialNow} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return client;
}

/** Module ids in document order, outside and inside the personal layer. */
function drawnLayers() {
  const personal = screen.queryByTestId('live-now-personal-layer');
  const cells = screen.getAllByTestId('live-cell');
  const ids = (list: Element[]) => list.map((cell) => cell.getAttribute('data-module-id'));
  return {
    base: ids(cells.filter((cell) => !personal?.contains(cell))),
    personal: ids(cells.filter((cell) => personal?.contains(cell) ?? false)),
    cells,
    personalSection: personal,
  };
}

describe('Now in two layers', () => {
  it('draws the base first, then "Your questions" with the personal modules', async () => {
    drawNow(layeredNow);
    await waitFor(() => expect(screen.getAllByTestId('live-cell').length).toBe(visible.length));
    const { base, personal, cells, personalSection } = drawnLayers();

    expect(screen.getByTestId('live-now-personal-label').textContent).toBe(LABEL);
    expect(new Set(personal)).toEqual(personalIds);
    expect(base.some((id) => id !== null && personalIds.has(id))).toBe(false);
    // In document order: every base cell, then the label, then every personal cell.
    const drawn = [
      ...document.querySelectorAll(
        '[data-testid="live-cell"], [data-testid="live-now-personal-label"]',
      ),
    ];
    const labelAt = drawn.indexOf(screen.getByTestId('live-now-personal-label'));
    expect(drawn.slice(0, labelAt).every((cell) => !personalSection?.contains(cell))).toBe(true);
    expect(drawn.slice(labelAt + 1).every((cell) => personalSection?.contains(cell))).toBe(true);
    expect(drawn.length).toBe(cells.length + 1);
  });

  it('draws no section when the reader has no personal modules', async () => {
    drawNow(baseOnlyNow);
    await waitFor(() =>
      expect(screen.getAllByTestId('live-cell').length).toBe(visible.length - PERSONAL_COUNT),
    );
    expect(screen.queryByTestId('live-now-personal-layer')).toBeNull();
    expect(screen.queryByText(LABEL ?? '')).toBeNull();
  });

  it('a personal answer landing leaves the base exactly where it was', async () => {
    const client = drawNow(baseOnlyNow);
    await waitFor(() =>
      expect(screen.getAllByTestId('live-cell').length).toBe(visible.length - PERSONAL_COUNT),
    );
    const baseBefore = drawnLayers().base;

    // The reader's newest question lands: a later turn than anything on the base.
    const latestTurn = Math.max(...recordedNow.modules.map((module) => module.turn));
    const landed = visible
      .filter((module) => personalIds.has(module.id))
      .map((module) => ({ ...asPersonal(module), turn: latestTurn + 1, seq: module.seq + 1 }));
    await act(async () => {
      client.setQueryData<LiveNowResponse>(['live', BRAND_ID, 'now'], (held) =>
        held
          ? {
              ...held,
              canvas: { ...held.canvas, moduleIds: [...held.canvas.moduleIds, ...personalIds] },
            }
          : held,
      );
      foldModulesIntoCache(client, BRAND_ID, landed);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    const after = drawnLayers();
    expect(new Set(after.personal)).toEqual(personalIds);
    expect(after.base).toEqual(baseBefore);
  });
});
