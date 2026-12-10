// A synthetic Live canvas for the shell's tests: invented ids, types and titles, no brand's data.

import type { LiveModule, LiveNowResponse } from '@continuum/contracts';

export const BRAND_ID = '00000000-0000-4000-8000-0000000000b1';
export const CANVAS_ID = '00000000-0000-4000-8000-0000000000c1';

export const moduleId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function liveModule(n: number, patch: Partial<LiveModule> = {}): LiveModule {
  return {
    id: moduleId(n),
    brandId: BRAND_ID,
    canvasId: CANVAS_ID,
    type: `example-type-${n}`,
    archetype: 'metric_hero',
    title: `Module ${n}`,
    reason: `Reason ${n}`,
    origin: 'jaina',
    sessionRef: null,
    params: { range: 'last_7d' },
    spec: { tool: 'example_tool', args: {} },
    envelope: { status: 'ready', data: { value: n }, source: { surface: 'http' } },
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 3,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    seq: n,
    ...patch,
  };
}

export function nowCanvas(modules: LiveModule[], patch: Partial<LiveNowResponse['canvas']> = {}) {
  return {
    canvas: {
      id: CANVAS_ID,
      brandId: BRAND_ID,
      name: 'Now',
      kind: 'now' as const,
      locked: false,
      moduleIds: modules.filter((m) => m.state !== 'removed').map((m) => m.id),
      turn: 3,
      createdBy: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      ...patch,
    },
    modules,
  } satisfies LiveNowResponse;
}
