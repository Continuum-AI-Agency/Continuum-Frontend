// The board filter's client: the reader's day it sends, the requests it builds, and how each
// answer becomes the held filter state. Stand-in: the HTTP client (records every call).

import { afterEach, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_FILTER_HTTP_PATHS,
  type LiveFilterApplyResponse,
  liveCanvasFilter,
} from '@continuum/contracts';

type Sent = { path: string; method?: string; body?: Record<string, unknown> };
const sent: Sent[] = [];
mock.module('@/lib/api/http', () => {
  const request = (options: Sent) => {
    sent.push(options);
    return Promise.resolve({});
  };
  return { request, http: { request } };
});

const { liveFiltersApi, readerDay, stateOfActive, stateOfApply } = await import('./filters');

const BRAND = '11111111-1111-4111-8111-111111111111';
const CANVAS = '22222222-2222-4222-8222-222222222222';
const FILTER = liveCanvasFilter({ window: 'last_month', platforms: ['meta'] });

afterEach(() => {
  sent.length = 0;
});

describe('readerDay', () => {
  it('is the local calendar day, zero-padded, with the time zone when known', () => {
    const day = readerDay(new Date(2026, 0, 5, 23, 30));
    expect(day.today).toBe('2026-01-05');
    expect(typeof day.timeZone === 'string' || day.timeZone === undefined).toBe(true);
  });
});

describe('liveFiltersApi', () => {
  it('parse posts the sentence with the reader day and language', async () => {
    await liveFiltersApi.parse({
      brandId: BRAND,
      canvasId: CANVAS,
      text: 'solo Meta',
      locale: 'es',
    });
    expect(sent[0]?.path).toBe(LIVE_FILTER_HTTP_PATHS.parse);
    expect(sent[0]?.method).toBe('POST');
    expect(sent[0]?.body).toMatchObject({ brandId: BRAND, canvasId: CANVAS, text: 'solo Meta' });
    expect(sent[0]?.body?.locale).toBe('es');
    expect(sent[0]?.body?.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('apply posts the filter; undo posts the token; active reads by query', async () => {
    await liveFiltersApi.apply({ brandId: BRAND, canvasId: CANVAS, filter: FILTER, locale: 'en' });
    await liveFiltersApi.undo({ brandId: BRAND, canvasId: CANVAS, undoToken: 'u1', locale: 'en' });
    await liveFiltersApi.active(BRAND, CANVAS);
    expect(sent[0]).toMatchObject({ path: LIVE_FILTER_HTTP_PATHS.apply, method: 'POST' });
    expect(sent[0]?.body?.filter).toEqual(FILTER);
    expect(sent[1]).toMatchObject({
      path: LIVE_FILTER_HTTP_PATHS.undo,
      body: { brandId: BRAND, canvasId: CANVAS, undoToken: 'u1', locale: 'en' },
    });
    expect(sent[2]?.path).toBe(
      `${LIVE_FILTER_HTTP_PATHS.active}?brandId=${BRAND}&canvasId=${CANVAS}`,
    );
  });
});

describe('stateOfActive', () => {
  it('holds the applied filter, with no skipped modules', () => {
    expect(
      stateOfActive({ filter: FILTER, undoToken: 'u1', appliedAt: '2026-12-01T00:00:00Z' }),
    ).toEqual({ filter: FILTER, undoToken: 'u1', appliedAt: '2026-12-01T00:00:00Z', skipped: [] });
  });

  it('reads an empty filter as none', () => {
    expect(
      stateOfActive({ filter: liveCanvasFilter({}), undoToken: null, appliedAt: null }).filter,
    ).toBeNull();
    expect(stateOfActive({ filter: null, undoToken: null, appliedAt: null }).filter).toBeNull();
  });
});

describe('stateOfApply', () => {
  const skipped = [{ moduleId: 'm1', type: 'organic-reach', reason: 'No', partial: false }];
  const answer = (filter = FILTER): LiveFilterApplyResponse => ({
    filter,
    applied: ['m2'],
    skipped,
    undoToken: 'u2',
    modules: [],
  });

  it('keeps the filter, the undo token and the skipped modules', () => {
    const now = new Date('2026-12-13T10:00:00Z');
    expect(stateOfApply(answer(), now)).toEqual({
      filter: FILTER,
      undoToken: 'u2',
      appliedAt: now.toISOString(),
      skipped,
    });
  });

  it('an emptied filter clears the chips but keeps the undo', () => {
    const state = stateOfApply(answer(liveCanvasFilter({})));
    expect(state).toEqual({ filter: null, undoToken: 'u2', appliedAt: null, skipped: [] });
  });
});
