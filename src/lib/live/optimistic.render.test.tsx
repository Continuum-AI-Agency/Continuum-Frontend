// Optimistic canvas ops (speed lever 4): a move reorders at once and a refused one rolls back; a
// place draws the module's frame at once, pending, at its catalog size, where the Backend will put
// it, and the real module (the op's answer or realtime, whichever lands first) takes its place.
// Stand-ins: the HTTP client, answering each op envelope the way the Backend does.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_DEFAULT_NOW_TYPES,
  type LiveModule,
  type LiveNowResponse,
  type LiveOpEnvelope,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  BRAND_ID,
  CANVAS_ID,
  liveModule,
  moduleId,
  nowCanvas,
} from '@/components/live/shell/__fixtures__/canvas';
import { liveQueryKeys, moveModuleLocally, placeModuleLocally } from './cache';
import { liveCatalogArchetype, liveCatalogSize } from './catalogIndex';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const READER = '00000000-0000-4000-8000-0000000000a1';
const TYPE = LIVE_DEFAULT_NOW_TYPES[0] ?? 'home-brief';

type Answer = { resolve: (modules: LiveModule[]) => void; reject: (error: Error) => void };
const sent: LiveOpEnvelope[] = [];
const answers: Answer[] = [];
mock.module('@/lib/api/http', () => {
  const request = ({ path, body }: { path: string; body?: LiveOpEnvelope }) => {
    if (path !== '/api/live/ops' || !body) return Promise.reject(new Error(`unexpected ${path}`));
    sent.push(body);
    return new Promise((resolve, reject) => {
      answers.push({ resolve: (modules) => resolve({ modules }), reject });
    });
  };
  return { request, http: { request } };
});

let api: typeof import('./api');
let LiveContextProvider: typeof import('@/components/live/shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  api = await import('./api');
  ({ LiveContextProvider } = await import('@/components/live/shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  answers.length = 0;
});

// A personal layer with a headline, and the base layer.
const base = () => [liveModule(1, { layer: 'base' }), liveModule(2, { layer: 'base' })];
const personal = () => [
  liveModule(3, { layer: 'personal', ownerUserId: READER }),
  liveModule(4, { layer: 'personal', ownerUserId: READER }),
];

describe('moveModuleLocally', () => {
  const board = nowCanvas([liveModule(1), liveModule(2), liveModule(3)]);
  it('puts the module at its place in the order, past the end last', () => {
    expect(moveModuleLocally(board, moduleId(3), 0).canvas.moduleIds).toEqual([
      moduleId(3),
      moduleId(1),
      moduleId(2),
    ]);
    expect(moveModuleLocally(board, moduleId(1), 99).canvas.moduleIds).toEqual([
      moduleId(2),
      moduleId(3),
      moduleId(1),
    ]);
  });
  it('leaves the board as it is for an unknown module or the place it holds', () => {
    expect(moveModuleLocally(board, moduleId(9), 0)).toBe(board);
    expect(moveModuleLocally(board, moduleId(2), 1)).toBe(board);
  });
});

describe('placeModuleLocally', () => {
  it("lands under its layer's headline, or last when the layer is empty", () => {
    const board = nowCanvas([...base(), ...personal()]);
    const mine = liveModule(9, { layer: 'personal' });
    expect(placeModuleLocally(board, mine).canvas.moduleIds).toEqual([
      moduleId(1),
      moduleId(2),
      moduleId(3),
      moduleId(9),
      moduleId(4),
    ]);
    const onlyBase = nowCanvas(base());
    expect(placeModuleLocally(onlyBase, mine).canvas.moduleIds).toEqual([
      moduleId(1),
      moduleId(2),
      moduleId(9),
    ]);
  });
  it('never places the same id twice', () => {
    const board = nowCanvas(base());
    expect(placeModuleLocally(board, liveModule(1))).toBe(board);
  });
});

describe('standInFor', () => {
  const place = { op: 'place' as const, module: { type: TYPE } };
  const reader = { readerId: READER, locale: 'en' as const };

  it("is pending, at the catalog's size and archetype, in the reader's layer on Now", () => {
    const standIn = api.standInFor(nowCanvas(base()), place, reader);
    expect(standIn?.type).toBe(TYPE);
    expect(standIn?.size).toBe(liveCatalogSize(TYPE) as LiveModule['size']);
    expect(standIn?.archetype).toBe(liveCatalogArchetype(TYPE) as LiveModule['archetype']);
    expect(standIn?.envelope.status).toBe('pending');
    expect(standIn?.layer).toBe('personal');
    expect(standIn?.ownerUserId).toBe(READER);
    expect(standIn?.canvasId).toBe(CANVAS_ID);
  });

  it('is in the base layer on a saved board, and carries a read the producer sent', () => {
    const saved = nowCanvas(base(), { kind: 'saved' });
    const envelope = { status: 'ready' as const, data: {}, source: { surface: 'http' as const } };
    const standIn = api.standInFor(
      saved,
      { op: 'place', module: { type: TYPE, envelope } },
      { readerId: null, locale: 'en' },
    );
    expect(standIn?.layer).toBe('base');
    expect(standIn?.ownerUserId).toBeNull();
    expect(standIn?.envelope).toEqual(envelope);
  });

  it('is null where the page cannot tell where the Backend puts it', () => {
    const board = nowCanvas(base());
    // A type outside the catalog, a locked board, a module revived with its own id.
    expect(
      api.standInFor(board, { op: 'place', module: { type: 'not-a-type' } }, reader),
    ).toBeNull();
    expect(api.standInFor(nowCanvas(base(), { locked: true }), place, reader)).toBeNull();
    expect(
      api.standInFor(board, { op: 'place', module: { type: TYPE, id: moduleId(8) } }, reader),
    ).toBeNull();
    // Now with no reader known; the same question already in the reader's layer.
    expect(api.standInFor(board, place, { readerId: null, locale: 'en' })).toBeNull();
    const asked = nowCanvas([liveModule(5, { type: TYPE, layer: 'personal', params: {} })]);
    expect(api.standInFor(asked, place, reader)).toBeNull();
    expect(api.standInFor(board, { op: 'pin', moduleId: moduleId(1) }, reader)).toBeNull();
  });
});

function harness(board: LiveNowResponse) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(liveQueryKeys.now(BRAND_ID), board);
  let op: ReturnType<typeof api.useLiveOp> | null = null;
  function Probe() {
    op = api.useLiveOp(BRAND_ID);
    return null;
  }
  const wrap = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, readerId: READER }}>
        {children}
      </LiveContextProvider>
    </QueryClientProvider>
  );
  render(<Probe />, { wrapper: wrap });
  const read = () => client.getQueryData<LiveNowResponse>(liveQueryKeys.now(BRAND_ID));
  return { client, read, op: () => op as NonNullable<typeof op> };
}

describe('useLiveOp — optimistic place and move', () => {
  it('draws the placed module at once and swaps in the real one when the op answers', async () => {
    const { read, op } = harness(nowCanvas([...base(), ...personal()]));
    act(() => {
      op().mutate({ canvasId: null, op: { op: 'place', module: { type: TYPE } } });
    });
    await waitFor(() => expect(read()?.modules).toHaveLength(5));
    const standIn = read()?.modules.find((module) => module.type === TYPE);
    expect(standIn?.envelope.status).toBe('pending');
    expect(read()?.canvas.moduleIds.indexOf(standIn?.id ?? '')).toBe(3);
    expect(sent).toHaveLength(1);

    const real = liveModule(10, { type: TYPE, layer: 'personal', ownerUserId: READER, seq: 50 });
    await act(async () => {
      answers[0]?.resolve([real]);
    });
    await waitFor(() => expect(read()?.modules.some((m) => m.id === standIn?.id)).toBe(false));
    expect(read()?.modules.filter((module) => module.type === TYPE)).toEqual([real]);
  });

  it('the real module arriving first by realtime takes the stand-in place', async () => {
    const { client, read, op } = harness(nowCanvas(base()));
    act(() => {
      op().mutate({ canvasId: null, op: { op: 'place', module: { type: TYPE } } });
    });
    await waitFor(() => expect(read()?.modules).toHaveLength(3));
    const real = liveModule(11, { type: TYPE, layer: 'personal', ownerUserId: READER, seq: 60 });
    act(() => api.foldModulesIntoCache(client, BRAND_ID, [real]));
    expect(read()?.modules.filter((module) => module.type === TYPE)).toEqual([real]);
    await act(async () => {
      answers[0]?.resolve([real]);
    });
    expect(read()?.modules.filter((module) => module.type === TYPE)).toEqual([real]);
  });

  it('a refused place takes its stand-in away', async () => {
    const { read, op } = harness(nowCanvas(base()));
    act(() => {
      op().mutate({ canvasId: null, op: { op: 'place', module: { type: TYPE } } });
    });
    await waitFor(() => expect(read()?.modules).toHaveLength(3));
    await act(async () => {
      answers[0]?.reject(new Error('refused'));
    });
    await waitFor(() => expect(read()?.modules).toHaveLength(2));
    expect(read()?.canvas.moduleIds).toEqual([moduleId(1), moduleId(2)]);
  });

  it('a move reorders at once, and a refused move rolls back', async () => {
    const { read, op } = harness(nowCanvas(base()));
    act(() => {
      op().mutate({ canvasId: null, op: { op: 'move', moduleId: moduleId(2), position: 0 } });
    });
    await waitFor(() => expect(read()?.canvas.moduleIds).toEqual([moduleId(2), moduleId(1)]));
    await act(async () => {
      answers[0]?.reject(new Error('refused'));
    });
    await waitFor(() => expect(read()?.canvas.moduleIds).toEqual([moduleId(1), moduleId(2)]));
  });
});
