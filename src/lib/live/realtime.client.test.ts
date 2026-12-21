// A brand's client on Live (findings surfaces-2/3, 2026-12-16): the brand's realtime topic reaches
// the client role too, and before the stubs it carried a module row whole (the agency's reason,
// internal costs in the envelope, raw ids in params). The page must never hold such a row: every
// snapshot of the query cache, from the first row to the last served answer, is checked for the
// agency's words, and the module shown is the one the serve step served the client (cleaned) or
// none at all.

import { describe, expect, test } from 'bun:test';
import {
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TABLES,
  LIVE_REALTIME_TRUNCATED_KEY,
  type LiveModule,
  type LiveNowResponse,
  liveModuleToRow,
} from '@continuum/contracts';
import { QueryClient } from '@tanstack/react-query';
import { callsQueryKeys } from '@/components/live/calls/api';
import { eventsQueryKeys } from '@/components/live/events/api';
import { watchmanQueryKeys } from '@/components/live/watchman/api';
import { liveQueryKeys } from './cache';
import { applyLiveRow, createLiveRealtimeTail } from './realtime';
import type { ServeLiveModules } from './realtime.served';

const BRAND = '00000000-0000-4000-8000-500000000001';
const NOW = '00000000-0000-4000-8000-5000000000aa';
const CLIENT = '00000000-0000-4000-8000-5000000000c1';
const SHOWN = '00000000-0000-4000-8000-500000000011';
const AGENCY_ONLY = '00000000-0000-4000-8000-500000000012';
const TEAM_NOTE = 'Team note: margin is thin';
const INTERNAL_COST = 'Internal cost';

const base = (id: string, words: Partial<LiveModule> = {}): LiveModule => ({
  id,
  brandId: BRAND,
  canvasId: NOW,
  type: 'organic-reach-hero',
  archetype: 'metric_hero',
  title: 'Reach',
  reason: '',
  origin: 'context',
  sessionRef: null,
  params: {},
  spec: { tool: 'snapshot', args: {} },
  envelope: {
    status: 'ready',
    data: { figure: { label: 'Reach', value: 10, unit: 'count' } },
    source: { surface: 'http' },
  },
  zone: 'focus',
  size: 'M',
  pinned: false,
  locked: false,
  state: 'active',
  turn: 1,
  createdAt: '2026-12-16T00:00:00.000Z',
  updatedAt: '2026-12-16T00:00:00.000Z',
  seq: 1,
  layer: 'base',
  ...words,
});

/** As the agency stores it: its own words, an internal cost, a raw account id. */
const stored = (id: string, seq: number): LiveModule =>
  base(id, {
    title: `${INTERNAL_COST} check`,
    reason: TEAM_NOTE,
    params: { account_id: 'act_000000000000' },
    envelope: {
      status: 'ready',
      data: {
        figure: { label: INTERNAL_COST, value: 1234, unit: 'currency', currency: 'USD' },
      },
      source: { surface: 'http' },
    },
    seq,
  });

/** The whole row the trigger sent before the stubs. */
const wholeRow = (module: LiveModule): Record<string, unknown> => ({
  ...liveModuleToRow(module),
  seq: module.seq,
  created_at: module.createdAt,
  updated_at: module.updatedAt,
  [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules,
});

/** The stub the trigger sends now. */
const stubRow = (module: LiveModule): Record<string, unknown> => ({
  id: module.id,
  brand_id: BRAND,
  canvas_id: module.canvasId,
  owner_user_id: null,
  state: module.state,
  seq: module.seq,
  updated_at: module.updatedAt,
  zone: module.zone,
  size: module.size,
  pinned: module.pinned,
  locked: module.locked,
  session_agent: null,
  [LIVE_REALTIME_TABLE_KEY]: LIVE_REALTIME_TABLES.modules,
  [LIVE_REALTIME_TRUNCATED_KEY]: true,
});

/** The client's page: Now holds the client board; every cache snapshot is kept for inspection. */
function clientPage() {
  const queryClient = new QueryClient();
  queryClient.setQueryData<LiveNowResponse>(liveQueryKeys.now(BRAND), {
    canvas: {
      id: NOW,
      brandId: BRAND,
      name: 'Now',
      kind: 'now',
      locked: false,
      moduleIds: [SHOWN],
      turn: 1,
      createdBy: null,
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    },
    modules: [base(SHOWN)],
  });
  const snapshots: string[] = [];
  const stop = queryClient.getQueryCache().subscribe(() => {
    snapshots.push(JSON.stringify(queryClient.getQueryData(liveQueryKeys.now(BRAND))));
  });
  const held = () => queryClient.getQueryData<LiveNowResponse>(liveQueryKeys.now(BRAND));
  return { queryClient, snapshots, held, stop };
}

/** The serve step for the client role: the base cleaned (its words from the figures), and a
 *  module that is not the client's is left out. */
const clientServe: ServeLiveModules = async (_brandId, _canvasId, ids) =>
  ids.flatMap((id) =>
    id === SHOWN ? [base(SHOWN, { title: 'Reach', reason: '10 people reached', seq: 9 })] : [],
  );

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('a client-role reader on the realtime topic', () => {
  test('a whole agency row is never held: the page shows what the serve step served the client', async () => {
    const page = clientPage();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, () => CLIENT, {
      serve: clientServe,
      gatherMs: 0,
    });
    tail.onRow(wholeRow(stored(SHOWN, 9)), { eventType: 'UPDATE', old: {} });
    tail.onRow(wholeRow(stored(AGENCY_ONLY, 9)), { eventType: 'INSERT', old: {} });
    await settle();

    expect(page.snapshots.length).toBeGreaterThan(0);
    for (const snapshot of page.snapshots) {
      expect(snapshot).not.toContain(TEAM_NOTE);
      expect(snapshot).not.toContain(INTERNAL_COST);
      expect(snapshot).not.toContain('act_000000000000');
    }
    expect(page.held()?.modules.map((m) => [m.id, m.reason])).toEqual([
      [SHOWN, '10 people reached'],
    ]);
    tail.dispose();
    page.stop();
  });

  test('stubs carry no words, and an agency-only module never appears', async () => {
    const page = clientPage();
    const tail = createLiveRealtimeTail(page.queryClient, BRAND, () => CLIENT, {
      serve: clientServe,
      gatherMs: 0,
    });
    const stub = stubRow(stored(AGENCY_ONLY, 4));
    expect(Object.keys(stub)).not.toContain('envelope');
    tail.onRow(stub, { eventType: 'INSERT', old: {} });
    await settle();
    expect(page.held()?.modules.map((m) => m.id)).toEqual([SHOWN]);
    for (const snapshot of page.snapshots) expect(snapshot).not.toContain(AGENCY_ONLY);
    tail.dispose();
    page.stop();
  });
});

// Migration 20261216180000: events, calls and Watchman rows go out as stubs too (ids, timing,
// status). The page never read their words off the socket; a stub must keep it re-reading the list
// through the Backend, which serves each reader only what they may see.
describe('event, call and Watchman rows are signals, not content', () => {
  const stubOf = (table: string, extra: Record<string, unknown>) => ({
    id: '00000000-0000-4000-8000-5000000000e1',
    brand_id: BRAND,
    ...extra,
    [LIVE_REALTIME_TABLE_KEY]: table,
    [LIVE_REALTIME_TRUNCATED_KEY]: true,
  });
  const cases = [
    {
      name: 'an event stub',
      row: stubOf(LIVE_REALTIME_TABLES.events, {
        type: 'decision',
        occurred_at: '2026-12-16T10:00:00Z',
      }),
      key: eventsQueryKeys.all(BRAND),
    },
    {
      name: 'a call stub',
      row: stubOf(LIVE_REALTIME_TABLES.calls, {
        status: 'extracted',
        occurred_at: '2026-12-16T16:00:00Z',
        updated_at: '2026-12-16T16:05:00Z',
        _transcript_omitted: true,
      }),
      key: callsQueryKeys.list(BRAND),
    },
    {
      name: 'a Watchman stub',
      row: stubOf('watchman_paid_alerts', {}),
      key: watchmanQueryKeys.alerts(BRAND),
    },
  ];
  for (const { name, row, key } of cases) {
    test(`${name} re-reads its list and leaves the board alone`, () => {
      const page = clientPage();
      page.queryClient.setQueryData(key, { held: true });
      const board = page.held();
      expect(applyLiveRow(page.queryClient, BRAND, row, { eventType: 'UPDATE', old: {} })).toBe(
        'refetch',
      );
      expect(page.queryClient.getQueryState(key)?.isInvalidated).toBe(true);
      expect(page.held()).toBe(board);
      page.stop();
    });
  }
});
