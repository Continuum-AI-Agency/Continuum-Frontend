import { describe, expect, test } from 'bun:test';
import type { LiveCanvas, LiveModule, LiveNowResponse } from '@continuum/contracts';
import {
  isCanvasQueryKey,
  liveQueryKeys,
  mergeCanvasIntoList,
  mergeCanvasIntoResponse,
  mergeModule,
  missingModuleIds,
  patchModuleLocally,
  removeModule,
} from './cache';

const BRAND = '00000000-0000-4000-8000-200000000001';
const CANVAS = '00000000-0000-4000-8000-0000000000aa';

const canvas = (overrides: Partial<LiveCanvas> = {}): LiveCanvas => ({
  id: CANVAS,
  brandId: BRAND,
  name: 'Now',
  kind: 'now',
  locked: false,
  moduleIds: [],
  turn: 1,
  createdBy: null,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  ...overrides,
});

const module = (id: string, overrides: Partial<LiveModule> = {}): LiveModule => ({
  id,
  brandId: BRAND,
  canvasId: CANVAS,
  type: 'home-brief',
  archetype: 'narrative',
  title: `Module ${id.slice(-2)}`,
  reason: '',
  origin: 'system',
  sessionRef: null,
  params: {},
  spec: { tool: 'home', args: {} },
  envelope: { status: 'pending', source: { surface: 'http' } },
  zone: 'focus',
  size: 'M',
  pinned: false,
  locked: false,
  state: 'active',
  turn: 1,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  seq: 10,
  ...overrides,
});

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';

const response = (): LiveNowResponse => ({
  canvas: canvas({ moduleIds: [A] }),
  modules: [module(A)],
});

describe('live cache folding', () => {
  test('an update replaces the module where it sits', () => {
    const next = mergeModule(response(), module(A, { title: 'New', seq: 11 }));
    expect(next.modules).toHaveLength(1);
    expect(next.modules[0]?.title).toBe('New');
  });

  test('an older row never steps the module back', () => {
    const held = response();
    expect(mergeModule(held, module(A, { title: 'Old', seq: 9 }))).toBe(held);
  });

  test('a new module is appended and listed on the canvas once', () => {
    const next = mergeModule(response(), module(B));
    expect(next.modules.map((m) => m.id)).toEqual([A, B]);
    expect(next.canvas.moduleIds).toEqual([A, B]);
    expect(mergeModule(next, module(B, { seq: 12 })).canvas.moduleIds).toEqual([A, B]);
  });

  test('a module of another canvas is ignored', () => {
    const held = response();
    expect(mergeModule(held, module(B, { canvasId: '00000000-0000-4000-8000-0000000000bb' }))).toBe(
      held,
    );
  });

  test('a removed module leaves the canvas', () => {
    const next = mergeModule(response(), module(A, { state: 'removed', seq: 11 }));
    expect(next.modules).toEqual([]);
    expect(next.canvas.moduleIds).toEqual([]);
    expect(removeModule(next, A)).toBe(next);
  });

  test('canvas rows: newer replaces, older is dropped, the list keeps its order', () => {
    const held = response();
    const newer = canvas({ moduleIds: [A, B], updatedAt: '2026-12-02T01:00:00.000Z' });
    expect(mergeCanvasIntoResponse(held, newer).canvas.moduleIds).toEqual([A, B]);
    const older = canvas({ name: 'stale', updatedAt: '2026-12-01T00:00:00.000Z' });
    expect(mergeCanvasIntoResponse(held, older)).toBe(held);
    const saved = canvas({ id: B, kind: 'saved', name: 'Weekly' });
    expect(mergeCanvasIntoList([held.canvas], saved).map((c) => c.id)).toEqual([CANVAS, B]);
    expect(missingModuleIds(mergeCanvasIntoResponse(held, newer))).toEqual([B]);
  });

  test('a base tab keeps its opening through every fold', () => {
    const opening = {
      tab: 'paid' as const,
      locale: 'es' as const,
      status: 'missing' as const,
      text: 'Todavía no hay datos.',
      kicker: 'Canales pagos',
      from: [],
    };
    const held: LiveNowResponse = { ...response(), headline: opening };
    expect(mergeModule(held, module(B)).headline).toEqual(opening);
    expect(mergeModule(held, module(A, { seq: 11 })).headline).toEqual(opening);
    expect(removeModule(held, A).headline).toEqual(opening);
  });

  test('a local patch pins or removes before the Backend answers', () => {
    expect(patchModuleLocally(response(), A, { pinned: true }).modules[0]?.pinned).toBe(true);
    expect(patchModuleLocally(response(), A, { state: 'removed' }).modules).toEqual([]);
  });

  test('query keys: only Now and opened canvases hold a canvas response', () => {
    expect(isCanvasQueryKey(liveQueryKeys.now(BRAND))).toBe(true);
    expect(isCanvasQueryKey(liveQueryKeys.canvas(BRAND, CANVAS))).toBe(true);
    expect(isCanvasQueryKey(liveQueryKeys.sessions(BRAND))).toBe(false);
  });
});
