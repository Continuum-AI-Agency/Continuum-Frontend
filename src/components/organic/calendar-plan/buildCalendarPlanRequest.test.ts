import { describe, expect, it } from 'bun:test';
import { buildPlanSlots, type PlanDestination } from '@/lib/organic/planSlots';
import { buildCalendarPlanRequest } from './buildCalendarPlanRequest';
import { composePlanBrief } from './useCalendarPlan';

const BRAND_ID = '11111111-1111-4111-8111-111111111111';
const BOGOTA = 'America/Bogota';
const NOW = Date.parse('2026-12-23T15:00:00Z'); // Wednesday 10:00 in Bogotá

const IG: PlanDestination = { accountId: 'ig-1', platform: 'instagram', label: '@acme' };
const FB: PlanDestination = { accountId: 'fb-1', platform: 'facebook', label: 'Acme' };
const LI: PlanDestination = { accountId: 'li-1', platform: 'linkedin', label: 'Acme Co' };

describe('buildCalendarPlanRequest', () => {
  it('sends a 21-slot, three-account week whole, each on its own connected account', () => {
    const { slots } = buildPlanSlots({
      nowMs: NOW,
      timeZone: BOGOTA,
      weekStartId: '2026-12-28',
      destinations: [IG, FB, LI],
    });
    const request = buildCalendarPlanRequest({
      brandId: BRAND_ID,
      weekStartId: '2026-12-28',
      slots,
      selectedTrendIds: [],
    });
    expect(request.weekStart).toBe('2026-12-28');
    expect(request.placements).toHaveLength(21);
    expect(request.placements.filter((p) => p.platform === 'linkedin')).toHaveLength(7);
    expect(request.placements.every((p) => p.accountId)).toBe(true);
    expect(request.placements[0]).toMatchObject({
      dayId: '2026-12-28',
      scheduledAt: '2026-12-28T14:00:00.000Z',
      accountId: 'ig-1',
      trendId: null,
    });
    expect(new Set(request.placements.map((p) => p.placementId)).size).toBe(21);
  });

  it('has no platform fallback: no slots is a refusal, not an Instagram row', () => {
    const { slots } = buildPlanSlots({
      nowMs: NOW,
      timeZone: BOGOTA,
      weekStartId: '2026-12-28',
      destinations: [],
    });
    expect(() =>
      buildCalendarPlanRequest({
        brandId: BRAND_ID,
        weekStartId: '2026-12-28',
        slots,
        selectedTrendIds: [],
      }),
    ).toThrow();
  });

  it('keeps a placeholder identity, format and time, and deals trends round-robin', () => {
    const { slots } = buildPlanSlots({
      nowMs: NOW,
      timeZone: BOGOTA,
      weekStartId: '2026-12-28',
      destinations: [IG, LI],
      placeholders: [
        {
          draftId: 'ph-1',
          dayId: '2026-12-29',
          timeLabel: '2:30 PM',
          platform: 'instagram',
          format: 'Reel',
        },
        {
          draftId: 'ph-2',
          dayId: '2026-12-30',
          timeLabel: '9:00 AM',
          platform: 'linkedin',
          format: 'Post',
        },
      ],
    });
    const request = buildCalendarPlanRequest({
      brandId: BRAND_ID,
      weekStartId: '2026-12-28',
      slots,
      selectedTrendIds: ['trend-a', 'trend-b', 'trend-c'],
    });
    const [reel, linkedin] = request.placements;
    expect(reel).toMatchObject({
      placementId: 'ph-1',
      dayId: '2026-12-29',
      format: 'reel',
      accountId: 'ig-1',
      trendId: 'trend-a',
      scheduledAt: '2026-12-29T19:30:00.000Z',
    });
    expect(linkedin).toMatchObject({ placementId: 'ph-2', format: 'post', trendId: 'trend-b' });
  });
});

describe('composePlanBrief', () => {
  it('lists each slot in brand-zone wall time with the account by name, never an id', () => {
    const { slots } = buildPlanSlots({
      nowMs: NOW,
      timeZone: BOGOTA,
      weekStartId: '2026-12-28',
      destinations: [IG],
    });
    const request = buildCalendarPlanRequest({
      brandId: BRAND_ID,
      weekStartId: '2026-12-28',
      slots: slots.slice(0, 2),
      selectedTrendIds: [],
    });
    const brief = composePlanBrief(request, {
      intro: 'Propose these posts.',
      weekLine: 'Week of Dec 28 – Jan 3, times in Bogotá.',
      locale: 'en-US',
      timeZone: BOGOTA,
      accountLabels: { 'ig-1': '@acme' },
    }).replace(/[^\S\n]/g, ' ');
    expect(brief.split('\n')).toEqual([
      'Propose these posts.',
      'Week of Dec 28 – Jan 3, times in Bogotá.',
      'Mon, Dec 28 · 9:00 AM · Instagram @acme',
      'Tue, Dec 29 · 9:00 AM · Instagram @acme',
    ]);
    expect(brief).not.toContain('ig-1');
    expect(brief).not.toContain('T14:00');
  });
});
