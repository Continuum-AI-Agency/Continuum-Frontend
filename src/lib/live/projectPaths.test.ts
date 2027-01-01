// projects.ts spells the project routes itself, so contracts' live/projects.ts (and the
// creative-workspace schemas it reads a proposal with) stays out of Live's first load. The paths
// must stay the ones contracts builds, and the answers are still read with contracts' schemas.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { LIVE_PROJECT_HTTP_PATHS, liveProjectHttpPath } from '@continuum/contracts';

const sent: { path: string; method?: string; body?: unknown }[] = [];
let answer: unknown = null;
mock.module('@/lib/api/http', () => {
  const request = async (call: {
    path: string;
    method?: string;
    body?: unknown;
    schema?: unknown;
  }) => {
    sent.push({ path: call.path, method: call.method, body: call.body });
    if (call.schema) throw new Error('projects.ts reads the answer with its own schema chunk');
    return answer;
  };
  return { request, http: { request } };
});

const { liveProjectPath, liveProjectsApi, loadProjectContracts } = await import('./projects');

const BRAND = '00000000-0000-4000-8000-00000000b001';
const CANVAS = '00000000-0000-4000-8000-00000000c001';

afterEach(() => {
  sent.length = 0;
  answer = null;
});

describe('liveProjectPath', () => {
  it('is the path contracts builds for every route, with and without an id', () => {
    for (const name of Object.keys(
      LIVE_PROJECT_HTTP_PATHS,
    ) as (keyof typeof LIVE_PROJECT_HTTP_PATHS)[]) {
      expect(liveProjectPath(name)).toBe(liveProjectHttpPath(name));
      expect(liveProjectPath(name, CANVAS)).toBe(liveProjectHttpPath(name, CANVAS));
      expect(liveProjectPath(name, 'a b/c')).toBe(liveProjectHttpPath(name, 'a b/c'));
    }
  });
});

describe('liveProjectsApi', () => {
  it('reads the list with the contracts schema, loaded beside the call', async () => {
    answer = { projects: [] };
    expect(await liveProjectsApi.list(BRAND)).toEqual({ projects: [] });
    expect(sent).toEqual([
      { path: `/api/live/projects?brandId=${BRAND}`, method: undefined, body: undefined },
    ]);
    const loaded = await loadProjectContracts();
    expect(loaded.liveProjectsResponseSchema.safeParse({ projects: [] }).success).toBe(true);
  });

  it('refuses an answer its schema does not accept', async () => {
    answer = { projects: [{ canvasId: 'not-a-uuid' }] };
    await expect(liveProjectsApi.list(BRAND)).rejects.toThrow();
    answer = { nope: true };
    await expect(
      liveProjectsApi.turnOn(BRAND, CANVAS, { sessionId: 's', proposalId: 'p' }),
    ).rejects.toThrow();
    expect(sent.at(-1)).toEqual({
      path: `/api/live/projects/${CANVAS}/turn-on`,
      method: 'POST',
      body: { brandId: BRAND, sessionId: 's', proposalId: 'p' },
    });
  });

  it('sends a decision and a proposal read to the project’s own routes', async () => {
    answer = null;
    await liveProjectsApi
      .proposal(BRAND, CANVAS, { sessionId: 'thread-1', reprice: true })
      .catch(() => {});
    await liveProjectsApi
      .decide(BRAND, CANVAS, 'thread-1', { id: 'p1', revision: 2, action: 'run' })
      .catch(() => {});
    expect(sent).toEqual([
      {
        path: `/api/live/projects/${CANVAS}/proposal`,
        method: 'POST',
        body: { brandId: BRAND, sessionId: 'thread-1', reprice: true },
      },
      {
        path: `/api/live/projects/${CANVAS}/decide`,
        method: 'POST',
        body: {
          brandId: BRAND,
          sessionId: 'thread-1',
          decision: { id: 'p1', revision: 2, action: 'run' },
        },
      },
    ]);
  });
});
