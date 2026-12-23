import { describe, expect, it } from 'bun:test';
import type { LiveCatalogEntry } from './catalog';
import { getLiveCatalogEntry } from './catalog/index';
import {
  applyFilterToParams,
  liveCanvasFilter,
  liveCanvasFilterSchema,
  liveFilterActiveResponseSchema,
  liveFilterApplyRequestSchema,
  liveFilterApplyResponseSchema,
  liveFilterParseRequestSchema,
  liveFilterParseResponseSchema,
  liveFilterUndoRequestSchema,
  liveFilterWindowDates,
  liveFilterWithoutChip,
} from './filters';

const entry = (type: string): LiveCatalogEntry => {
  const found = getLiveCatalogEntry(type);
  if (!found) throw new Error(`no catalog entry ${type}`);
  return found;
};

const TODAY = '2026-12-13'; // a Sunday

describe('liveFilterWindowDates', () => {
  it('reads complete days ending yesterday, and calendar weeks and months', () => {
    expect(liveFilterWindowDates('last_7d', TODAY)).toEqual({
      since: '2026-12-06',
      until: '2026-12-12',
    });
    expect(liveFilterWindowDates('last_month', TODAY)).toEqual({
      since: '2026-11-01',
      until: '2026-11-30',
    });
    expect(liveFilterWindowDates('this_month', TODAY)).toEqual({
      since: '2026-12-01',
      until: '2026-12-12',
    });
    expect(liveFilterWindowDates('this_week', TODAY)).toEqual({
      since: '2026-12-07',
      until: '2026-12-12',
    });
    expect(liveFilterWindowDates('last_week', TODAY)).toEqual({
      since: '2026-11-30',
      until: '2026-12-06',
    });
    expect(liveFilterWindowDates('this_week', '2026-12-14')).toBeNull();
  });
});

describe('chips', () => {
  it('draws one chip per part and removing one rebuilds the filter', () => {
    const filter = liveCanvasFilter({
      window: 'last_month',
      platforms: ['meta', 'google'],
      entityText: { contains: ['Monterrey'] },
    });
    expect(liveCanvasFilterSchema.parse(filter)).toEqual(filter);
    expect(filter.chips.map((chip) => chip.id)).toEqual([
      'window',
      'platform:meta',
      'platform:google',
      'entity',
    ]);
    expect(filter.chips[3]?.label.es).toBe('Campañas: Monterrey');
    const fewer = liveFilterWithoutChip(filter, 'platform:google');
    expect(fewer.platforms).toEqual(['meta']);
    expect(liveFilterWithoutChip(fewer, 'window').window).toBeUndefined();
  });
});

describe('applyFilterToParams', () => {
  const monterrey = liveCanvasFilter({
    window: 'last_month',
    entityText: {
      contains: ['Monterrey'],
      matches: [{ level: 'campaign', id: '120', name: 'MTY Leads Monterrey' }],
    },
  });

  it('reads a campaign trend over last month for the one matching campaign', () => {
    const out = applyFilterToParams(
      entry('paid-campaign-trend'),
      { adAccountId: 'act_1', campaignId: '99', range: 'last_7d' },
      monterrey,
      TODAY,
    );
    expect(out.applies).toBe(true);
    expect(out.params).toEqual({
      adAccountId: 'act_1',
      campaignId: '120',
      since: '2026-11-01',
      until: '2026-11-30',
    });
  });

  it('switches an offered range chip instead of dates', () => {
    const out = applyFilterToParams(
      entry('paid-campaign-table'),
      { adAccountId: 'act_1', since: '2026-10-01', until: '2026-10-31' },
      liveCanvasFilter({ window: 'last_14d' }),
      TODAY,
    );
    expect(out).toMatchObject({
      applies: true,
      params: { adAccountId: 'act_1', range: 'last_14d' },
    });
  });

  it('a campaign table takes the window but says it cannot filter by campaign', () => {
    const out = applyFilterToParams(
      entry('paid-campaign-table'),
      { adAccountId: 'act_1' },
      monterrey,
      TODAY,
    );
    expect(out.applies).toBe(false);
    expect(out.params).toEqual({ adAccountId: 'act_1', since: '2026-11-01', until: '2026-11-30' });
    expect(out.skipped.map((skip) => skip.dimension)).toEqual(['entityText']);
    expect(out.reason?.es).toBe('Este módulo no se puede filtrar por campaña.');
  });

  it('an organic module cannot filter by campaign nor read a calendar month', () => {
    const out = applyFilterToParams(
      entry('organic-reach-hero'),
      { platform: 'instagram', window: 'last_30d' },
      monterrey,
      TODAY,
    );
    expect(out.applies).toBe(false);
    expect(out.params).toEqual({ platform: 'instagram', window: 'last_30d' });
    expect(out.skipped.map((skip) => skip.dimension)).toEqual(['window', 'entityText']);
  });

  it('an organic module switches its window and its platform (dropping the old account)', () => {
    const out = applyFilterToParams(
      entry('organic-daily-trend'),
      { platform: 'facebook', accountId: 'fb-1', window: 'last_30d' },
      liveCanvasFilter({ window: 'last_7d', platforms: ['instagram'] }),
      TODAY,
    );
    expect(out).toMatchObject({
      applies: true,
      params: { platform: 'instagram', window: 'last_7d' },
    });
    expect(out.params.accountId).toBeUndefined();
  });

  it('a Meta module under a Google filter says it is Meta', () => {
    const out = applyFilterToParams(
      entry('paid-campaign-table'),
      { adAccountId: 'act_1' },
      liveCanvasFilter({ platforms: ['google'] }),
      TODAY,
    );
    expect(out.applies).toBe(false);
    expect(out.reason?.en).toBe('This module is Meta; the filter asks for Google.');
  });

  it('several matches cannot narrow a one-campaign read', () => {
    const out = applyFilterToParams(
      entry('paid-campaign-detail'),
      { adAccountId: 'act_1', campaignId: '1' },
      liveCanvasFilter({
        entityText: {
          contains: ['Monterrey'],
          matches: [
            { level: 'campaign', id: '1', name: 'Monterrey A' },
            { level: 'campaign', id: '2', name: 'Monterrey B' },
          ],
        },
      }),
      TODAY,
    );
    expect(out.applies).toBe(false);
    expect(out.params.campaignId).toBe('1');
  });

  it('breakdowns narrow through level + objectId', () => {
    const out = applyFilterToParams(
      entry('paid-audience-age'),
      { adAccountId: 'act_1' },
      monterrey,
      TODAY,
    );
    expect(out.params).toMatchObject({ level: 'campaign', objectId: '120' });
    // last_month is not a range chip and the breakdown has no since/until.
    expect(out.skipped.map((skip) => skip.dimension)).toEqual(['window']);
  });
});

describe('filter HTTP schemas', () => {
  const brandId = '11111111-1111-4111-8111-111111111111';
  const canvasId = '22222222-2222-4222-8222-222222222222';
  const filter = liveCanvasFilter({ window: 'last_month', platforms: ['meta'] });

  it('parse takes a sentence with the reader day, and refuses a bad day or empty text', () => {
    const ok = { brandId, canvasId, text: 'solo Meta', locale: 'es', today: TODAY };
    expect(liveFilterParseRequestSchema.safeParse(ok).success).toBe(true);
    expect(liveFilterParseRequestSchema.safeParse({ ...ok, today: '13/12/2026' }).success).toBe(
      false,
    );
    expect(liveFilterParseRequestSchema.safeParse({ ...ok, text: '' }).success).toBe(false);
    expect(
      liveFilterParseResponseSchema.safeParse({ filter, question: '¿Cuál?', parsedBy: 'model' })
        .success,
    ).toBe(true);
  });

  it('apply carries the filter and answers with what it skipped and an undo token', () => {
    expect(liveFilterApplyRequestSchema.safeParse({ brandId, canvasId, filter }).success).toBe(
      true,
    );
    const answer = liveFilterApplyResponseSchema.parse({
      filter,
      applied: [],
      skipped: [{ moduleId: 'm1', type: 'organic-reach', reason: 'No.', partial: true }],
      undoToken: null,
      modules: [],
    });
    expect(answer.skipped[0]?.partial).toBe(true);
  });

  it('undo needs a token; active may hold nothing', () => {
    expect(
      liveFilterUndoRequestSchema.safeParse({ brandId, canvasId, undoToken: '' }).success,
    ).toBe(false);
    expect(
      liveFilterActiveResponseSchema.safeParse({ filter: null, undoToken: null, appliedAt: null })
        .success,
    ).toBe(true);
  });
});
