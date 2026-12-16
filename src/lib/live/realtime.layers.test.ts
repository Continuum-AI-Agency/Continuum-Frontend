// The `live:<brand>` broadcast carries every row of the brand; a reader keeps only what they may
// see. A module on another person's personal layer of Now is never folded into the reader's
// canvas, their own is; another person's private saved board never reaches the rail.

import { describe, expect, test } from 'bun:test';
import {
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TABLES,
  type LiveCanvas,
  type LiveCanvasesResponse,
  type LiveModule,
  type LiveNowResponse,
  liveModuleToRow,
} from '@continuum/contracts';
import { QueryClient } from '@tanstack/react-query';
import { liveQueryKeys } from './cache';
import { applyLiveRow, createLiveRealtimeTail } from './realtime';

const BRAND = '00000000-0000-4000-8000-400000000001';
const NOW = '00000000-0000-4000-8000-4000000000aa';
const READER = '00000000-0000-4000-8000-4000000000c1';
const OTHER = '00000000-0000-4000-8000-4000000000c2';
const BASE = '00000000-0000-4000-8000-400000000011';
const MINE = '00000000-0000-4000-8000-400000000012';
const THEIRS = '00000000-0000-4000-8000-400000000013';
const BOARD = '00000000-0000-4000-8000-4000000000bb';
const UPSERT = { eventType: 'INSERT' as const, old: {} };

const nowCanvas: LiveCanvas = {
  id: NOW,
  brandId: BRAND,
  name: 'Now',
  kind: 'now',
  locked: false,
  moduleIds: [BASE],
  turn: 1,
  createdBy: null,
  createdAt: '2026-12-13T00:00:00.000Z',
  updatedAt: '2026-12-13T00:00:00.000Z',
};

const module = (id: string, ownerUserId: string | null): LiveModule => ({
  id,
  brandId: BRAND,
  canvasId: NOW,
  type: 'home-brief',
  archetype: 'narrative',
  title: `Module ${id.slice(-2)}`,
  reason: '',
  origin: 'jaina',
  sessionRef: null,
  params: {},
  spec: { tool: 'home', args: {} },
  envelope: { status: 'pending', source: { surface: 'http' } },
  zone: 'focus',
  size: 'M',
  pinned: false,
  locked: false,
  state: 'active',
  turn: 2,
  createdAt: '2026-12-13T00:00:00.000Z',
  updatedAt: '2026-12-13T00:00:00.000Z',
  seq: 2,
  layer: ownerUserId ? 'personal' : 'base',
  ownerUserId,
});

const moduleRow = (placed: LiveModule): Record<string, unknown> => ({
  ...liveModuleToRow(placed),
  seq: placed.seq,
  created_at: placed.createdAt,
  updated_at: placed.updatedAt,
  [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules,
});

const boardRow = (boardVisibility: 'private' | 'account', createdBy: string) => ({
  id: BOARD,
  brand_id: BRAND,
  name: 'Weekly review',
  kind: 'saved',
  locked: false,
  module_ids: [],
  turn: 1,
  created_by: createdBy,
  created_at: '2026-12-13T00:00:00.000Z',
  updated_at: '2026-12-13T01:00:00.000Z',
  board_visibility: boardVisibility,
  [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.canvases,
});

function seeded(): QueryClient {
  const queryClient = new QueryClient();
  queryClient.setQueryData<LiveNowResponse>(liveQueryKeys.now(BRAND), {
    canvas: nowCanvas,
    modules: [module(BASE, null)],
  });
  queryClient.setQueryData<LiveCanvasesResponse>(liveQueryKeys.canvases(BRAND), {
    canvases: [],
  });
  return queryClient;
}

const heldIds = (queryClient: QueryClient) =>
  queryClient.getQueryData<LiveNowResponse>(liveQueryKeys.now(BRAND))?.modules.map((m) => m.id);
const savedIds = (queryClient: QueryClient) =>
  queryClient
    .getQueryData<LiveCanvasesResponse>(liveQueryKeys.canvases(BRAND))
    ?.canvases.map((c) => c.id);

describe('a realtime module row and its layer', () => {
  test("another person's personal module is not folded; the reader's own is", () => {
    const queryClient = seeded();
    expect(applyLiveRow(queryClient, BRAND, moduleRow(module(THEIRS, OTHER)), UPSERT, READER)).toBe(
      'ignored',
    );
    expect(heldIds(queryClient)).toEqual([BASE]);

    expect(applyLiveRow(queryClient, BRAND, moduleRow(module(MINE, READER)), UPSERT, READER)).toBe(
      'folded',
    );
    expect(heldIds(queryClient)).toEqual([BASE, MINE]);
    const mine = queryClient
      .getQueryData<LiveNowResponse>(liveQueryKeys.now(BRAND))
      ?.modules.find((m) => m.id === MINE);
    expect(mine?.layer).toBe('personal');
    expect(mine?.ownerUserId).toBe(READER);
  });

  test('a base module is folded for everyone, and no personal row lands before the reader is known', () => {
    const queryClient = seeded();
    const base = { ...module(BASE, null), title: 'Refreshed', seq: 3 };
    expect(applyLiveRow(queryClient, BRAND, moduleRow(base), UPSERT, null)).toBe('folded');
    expect(applyLiveRow(queryClient, BRAND, moduleRow(module(MINE, READER)), UPSERT, null)).toBe(
      'ignored',
    );
    expect(heldIds(queryClient)).toEqual([BASE]);
  });

  test('the tail reads the reader at each row, so learning who reads needs no rejoin', () => {
    const queryClient = seeded();
    let reader: string | null = null;
    const tail = createLiveRealtimeTail(queryClient, BRAND, () => reader);
    tail.onRow(moduleRow(module(MINE, READER)), UPSERT);
    expect(heldIds(queryClient)).toEqual([BASE]);
    reader = READER;
    tail.onRow(moduleRow(module(MINE, READER)), UPSERT);
    tail.onRow(moduleRow(module(THEIRS, OTHER)), UPSERT);
    expect(heldIds(queryClient)).toEqual([BASE, MINE]);
    tail.dispose();
  });
});

describe('a realtime saved-board row and its privacy', () => {
  test("another person's private board never reaches the rail", () => {
    const queryClient = seeded();
    expect(applyLiveRow(queryClient, BRAND, boardRow('private', OTHER), UPSERT, READER)).toBe(
      'ignored',
    );
    expect(savedIds(queryClient)).toEqual([]);
  });

  test("the reader's own private board lands, marked as theirs", () => {
    const queryClient = seeded();
    applyLiveRow(queryClient, BRAND, boardRow('private', READER), UPSERT, READER);
    const held = queryClient.getQueryData<LiveCanvasesResponse>(liveQueryKeys.canvases(BRAND));
    expect(held?.canvases.map((c) => [c.id, c.boardVisibility, c.mine])).toEqual([
      [BOARD, 'private', true],
    ]);
  });

  test('an account board another person turns private leaves the rail', () => {
    const queryClient = seeded();
    applyLiveRow(queryClient, BRAND, boardRow('account', OTHER), UPSERT, READER);
    expect(savedIds(queryClient)).toEqual([BOARD]);
    applyLiveRow(queryClient, BRAND, boardRow('private', OTHER), UPSERT, READER);
    expect(savedIds(queryClient)).toEqual([]);
  });
});
