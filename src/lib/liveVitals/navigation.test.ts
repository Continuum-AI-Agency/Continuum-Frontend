import { describe, expect, it } from 'bun:test';
import { assetsCameFromCache, canvasReadyRating, livePageOf, navigationKindOf } from './navigation';
import { canvasSettled, visibleModuleIds, watchedModuleIds } from './readiness';

const hit = (name: string) => ({ name, transferSize: 0, decodedBodySize: 1000 });
const miss = (name: string) => ({ name, transferSize: 1300, decodedBodySize: 1000 });

describe('assetsCameFromCache', () => {
  it('reads cached when half or more static assets were cache hits', () => {
    expect(assetsCameFromCache([hit('/_next/static/a.js'), miss('/_next/static/b.js')])).toBe(true);
    expect(
      assetsCameFromCache([
        hit('/_next/static/a.js'),
        miss('/_next/static/b.js'),
        miss('/_next/static/c.css'),
      ]),
    ).toBe(false);
  });

  it('ignores non-static resources and entries without sizes', () => {
    expect(assetsCameFromCache([hit('/api/live/now'), miss('/_next/static/a.js')])).toBe(false);
    expect(assetsCameFromCache([{ name: '/_next/static/a.js' }])).toBe(false);
    expect(assetsCameFromCache([])).toBe(false);
  });
});

describe('navigationKindOf', () => {
  const cached = [hit('/_next/static/a.js')];
  it('is soft when Live is not the landing page or was visited before in this document', () => {
    const base = { currentPath: '/es/dashboard', resources: cached };
    expect(navigationKindOf({ ...base, landingPath: '/es/library', earlierVisits: 0 })).toBe(
      'soft',
    );
    expect(navigationKindOf({ ...base, landingPath: null, earlierVisits: 0 })).toBe('soft');
    expect(navigationKindOf({ ...base, landingPath: '/es/dashboard', earlierVisits: 1 })).toBe(
      'soft',
    );
  });

  it('is cached or first by the static assets on a landing visit', () => {
    const base = { currentPath: '/es/dashboard', landingPath: '/es/dashboard', earlierVisits: 0 };
    expect(navigationKindOf({ ...base, resources: cached })).toBe('cached');
    expect(navigationKindOf({ ...base, resources: [miss('/_next/static/a.js')] })).toBe('first');
  });
});

describe('livePageOf', () => {
  it('replaces ids and keeps the page within what the Backend accepts', () => {
    expect(livePageOf('/[locale]/dashboard')).toBe('/[locale]/dashboard');
    expect(livePageOf('/es/dashboard/0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(
      '/es/dashboard/[id]',
    );
    expect(livePageOf('dash board?x=1')).toBe('/dash_board_x_1');
    expect(livePageOf(`/${'a'.repeat(300)}`)).toHaveLength(200);
  });
});

describe('canvasReadyRating', () => {
  it('rates against the Live 1.0 targets', () => {
    expect(canvasReadyRating(1000)).toBe('good');
    expect(canvasReadyRating(1001)).toBe('needs-improvement');
    expect(canvasReadyRating(2500)).toBe('needs-improvement');
    expect(canvasReadyRating(2501)).toBe('poor');
  });
});

describe('readiness', () => {
  const viewport = { width: 1000, height: 800 };
  const frame = (id: string, top: number, bottom: number) => ({
    id,
    top,
    bottom,
    left: 0,
    right: 500,
  });

  it('keeps the frames that intersect the viewport', () => {
    expect(
      visibleModuleIds(
        [
          frame('a', 0, 300),
          frame('b', 700, 1100),
          frame('c', 900, 1200),
          frame('d', -400, -10),
          frame('e', 10, 10),
        ],
        viewport,
      ),
    ).toEqual(['a', 'b']);
  });

  it('waits on every module when no frame was measurable', () => {
    const modules = [
      { id: 'a', envelope: { status: 'ready' } },
      { id: 'b', envelope: { status: 'pending' } },
    ];
    expect([...watchedModuleIds([], modules)]).toEqual(['a', 'b']);
    expect([...watchedModuleIds(['a'], modules)]).toEqual(['a']);
  });

  it('is settled when no watched module is pending (below-the-fold and removed ones do not count)', () => {
    const watched = new Set(['a', 'b']);
    expect(
      canvasSettled(watched, [
        { id: 'a', envelope: { status: 'ready' } },
        { id: 'b', envelope: { status: 'pending' } },
      ]),
    ).toBe(false);
    expect(
      canvasSettled(watched, [
        { id: 'a', envelope: { status: 'ready' } },
        { id: 'b', envelope: { status: 'missing' } },
        { id: 'c', envelope: { status: 'pending' } },
      ]),
    ).toBe(true);
    expect(canvasSettled(watched, [{ id: 'a', envelope: { status: 'unavailable' } }])).toBe(true);
  });
});
