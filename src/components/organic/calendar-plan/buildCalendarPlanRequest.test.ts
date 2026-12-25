import { describe, expect, it } from 'bun:test';
import type { OrganicCalendarDay, OrganicCalendarDraft } from '../primitives/types';
import {
  type BuildCalendarPlanRequestInput,
  buildCalendarPlanRequest as build,
} from './buildCalendarPlanRequest';

const BRAND_ID = '11111111-1111-4111-8111-111111111111';
const WEEK_START = new Date(2026, 8, 7);

const BEFORE_THE_WEEK = Date.parse('2026-09-06T12:00:00Z');

function buildCalendarPlanRequest(input: BuildCalendarPlanRequestInput) {
  const request = build({ nowMs: BEFORE_THE_WEEK, ...input });
  if (!request) throw new Error('nothing to plan');
  return request;
}

function day(id: string, slots: OrganicCalendarDraft[] = []): OrganicCalendarDay {
  return { id, label: id, dateLabel: id, suggestedTimes: [], slots };
}

function draft(partial: Partial<OrganicCalendarDraft>): OrganicCalendarDraft {
  return {
    id: 'local-1',
    title: '',
    summary: '',
    timeLabel: '',
    dateLabel: '',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Post',
    objective: '',
    captionPreview: '',
    tags: [],
    mediaCount: 0,
    ...partial,
  };
}

const week = ['07', '08', '09', '10', '11', '12', '13'].map((d) => day(`2026-09-${d}`));

describe('buildCalendarPlanRequest', () => {
  it('proposes one slot per visible day per active platform when nothing is sketched', () => {
    const request = buildCalendarPlanRequest({
      brandId: BRAND_ID,
      weekStart: WEEK_START,
      weekDays: week,
      activePlatforms: ['instagram', 'linkedin'],
      accountIds: { instagram: 'ig-1' },
      selectedTrendIds: [],
    });
    expect(request.weekStart).toBe('2026-09-07');
    expect(request.placements).toHaveLength(14);
    expect(request.placements.filter((p) => p.platform === 'linkedin')).toHaveLength(7);
    expect(request.placements[0]).toMatchObject({
      dayId: '2026-09-07',
      accountId: 'ig-1',
      trendId: null,
    });
    expect(new Set(request.placements.map((p) => p.placementId)).size).toBe(14);
  });

  it('falls back to an Instagram row when no active platform can generate', () => {
    const request = buildCalendarPlanRequest({
      brandId: BRAND_ID,
      weekStart: WEEK_START,
      weekDays: week.slice(0, 2),
      activePlatforms: [],
      accountIds: {},
      selectedTrendIds: [],
    });
    expect(request.placements.map((p) => p.platform)).toEqual(['instagram', 'instagram']);
  });

  it('uses only the sketched placeholders, keeping their day, time and format', () => {
    const days = [
      day('2026-09-07', [draft({ status: 'draft' })]),
      day('2026-09-09', [
        draft({ id: 'ph-1', status: 'placeholder', timeLabel: '2:30 PM', format: 'Reel' }),
        draft({ id: 'ph-2', status: 'placeholder', platforms: ['linkedin'] }),
      ]),
    ];
    const request = buildCalendarPlanRequest({
      brandId: BRAND_ID,
      weekStart: WEEK_START,
      weekDays: days,
      activePlatforms: ['instagram'],
      accountIds: { instagram: 'ig-1', linkedin: 'li-1' },
      selectedTrendIds: ['trend-a', 'trend-b', 'trend-c'],
    });
    expect(request.placements).toHaveLength(2);
    const [reel, linkedin] = request.placements;
    expect(reel).toMatchObject({
      dayId: '2026-09-09',
      format: 'reel',
      accountId: 'ig-1',
      trendId: 'trend-a',
    });
    expect(new Date(reel.scheduledAt).getHours()).toBe(14);
    expect(linkedin).toMatchObject({ platform: 'linkedin', accountId: 'li-1', trendId: 'trend-b' });
    expect(linkedin.format).toBe('post');
  });

  const grid = {
    brandId: BRAND_ID,
    weekStart: WEEK_START,
    weekDays: week,
    activePlatforms: ['instagram' as const],
    accountIds: {},
    selectedTrendIds: [],
    timeZone: 'America/Bogota',
  };

  it("lands on 9:00 on the brand's clock, whatever clock the browser is on", () => {
    expect(buildCalendarPlanRequest(grid).placements[0]?.scheduledAt).toBe(
      '2026-09-07T14:00:00.000Z',
    );
  });

  it('plans only the days still ahead, and none once the week is over', () => {
    // Thursday 10:00 in Bogotá: that day's 9:00 has gone by.
    const request = build({ ...grid, nowMs: Date.parse('2026-09-10T15:00:00Z') });
    expect(request?.placements.map((p) => p.dayId)).toEqual([
      '2026-09-11',
      '2026-09-12',
      '2026-09-13',
    ]);
    expect(build({ ...grid, nowMs: Date.parse('2026-09-14T15:00:00Z') })).toBeNull();
  });

  it('moves a sketched placeholder whose time has gone by into the future', () => {
    const nowMs = Date.parse('2026-09-10T15:00:00Z');
    const request = build({
      ...grid,
      weekDays: [day('2026-09-08', [draft({ status: 'placeholder', timeLabel: '2:30 PM' })])],
      nowMs,
    });
    const [placement] = request?.placements ?? [];
    expect(placement?.dayId).toBe('2026-09-10');
    expect(Date.parse(placement?.scheduledAt ?? '')).toBeGreaterThan(nowMs);
  });

  it('leaves out a sketched placeholder that would move past the week', () => {
    // 23:58 on the week's Sunday in Bogotá: the next time still ahead is Monday's.
    const late = {
      ...grid,
      weekDays: [day('2026-09-08', [draft({ status: 'placeholder', timeLabel: '2:30 PM' })])],
      nowMs: Date.parse('2026-09-14T04:58:00Z'),
    };
    expect(build(late)).toBeNull();
  });
});
