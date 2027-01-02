import { describe, expect, it } from 'bun:test';
import type { PublishAccountCandidate } from '@continuum/contracts';
import {
  addDays,
  buildPlanSlots,
  connectedPlanDestinations,
  firstPlannableWeekStart,
  formatPlanWeek,
  initialPlanWeekStart,
  newDraftSlot,
  nextPostingInstant,
  type PlanDestination,
  planAnchorDay,
  planPlaceholdersFrom,
  todayInZone,
  viableInstant,
  weekStartOf,
} from './planSlots';

const BOGOTA = 'America/Bogota';
const at = (iso: string) => Date.parse(iso);

function account(partial: Partial<PublishAccountCandidate>): PublishAccountCandidate {
  return {
    id: 'acct',
    platform: 'instagram',
    handle: 'acme',
    displayName: null,
    avatarUrl: null,
    needsReauth: false,
    isDefault: false,
    ...partial,
  };
}

const IG: PlanDestination = { accountId: 'ig-1', platform: 'instagram', label: '@acme' };
const FB: PlanDestination = { accountId: 'fb-1', platform: 'facebook', label: 'Acme' };
const LI: PlanDestination = { accountId: 'li-1', platform: 'linkedin', label: 'Acme Co' };

describe('day arithmetic', () => {
  it('runs weeks Monday to Sunday across month and year ends', () => {
    expect(weekStartOf('2026-12-27')).toBe('2026-12-21');
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21');
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28');
    expect(addDays('2026-12-28', 6)).toBe('2027-01-03');
  });

  it('reads today in the brand zone, not the clock zone', () => {
    // 04:30 UTC Monday is still Sunday 23:30 in Bogotá and already Monday 13:30 in Tokyo.
    expect(todayInZone(at('2026-12-21T04:30:00Z'), BOGOTA)).toBe('2026-12-20');
    expect(todayInZone(at('2026-12-21T04:30:00Z'), 'Asia/Tokyo')).toBe('2026-12-21');
  });
});

describe('viableInstant', () => {
  const now = at('2026-12-21T12:00:00Z'); // Monday 7:00 in Bogotá

  it('composes 9:00 in the brand zone (14:00 UTC for Bogotá), not 12:00 UTC (7:00 Bogotá)', () => {
    expect(viableInstant('2026-12-22', { nowMs: now, timeZone: BOGOTA })).toBe(
      '2026-12-22T14:00:00.000Z',
    );
  });

  it('keeps a slot five minutes or more ahead and refuses one inside the lead', () => {
    expect(
      viableInstant('2026-12-21', { nowMs: at('2026-12-21T13:55:00Z'), timeZone: BOGOTA }),
    ).toBe('2026-12-21T14:00:00.000Z');
    expect(
      viableInstant('2026-12-21', { nowMs: at('2026-12-21T13:55:01Z'), timeZone: BOGOTA }),
    ).toBeNull();
  });

  it('lands on the wall clock across a DST change', () => {
    expect(
      viableInstant('2026-03-09', {
        nowMs: at('2026-03-01T00:00:00Z'),
        timeZone: 'America/New_York',
      }),
    ).toBe('2026-03-09T13:00:00.000Z');
  });
});

describe('which week a plan can start on', () => {
  it('skips to next week when the last posting time of this week has passed', () => {
    // Sunday 23:30 in Bogotá: Sunday's 9:00 is gone, so the week of the 14th is over.
    const nowMs = at('2026-12-21T04:30:00Z');
    expect(firstPlannableWeekStart({ nowMs, timeZone: BOGOTA })).toBe('2026-12-21');
    // Same instant in Tokyo is Monday 13:30: Monday's slot is gone but Tuesday on remain.
    expect(firstPlannableWeekStart({ nowMs, timeZone: 'Asia/Tokyo' })).toBe('2026-12-21');
  });

  it('keeps this week while its Sunday slot is still ahead', () => {
    expect(firstPlannableWeekStart({ nowMs: at('2026-12-20T13:50:00Z'), timeZone: BOGOTA })).toBe(
      '2026-12-14',
    );
  });

  it('opens on the anchored week unless it is already over', () => {
    const clock = { nowMs: at('2026-12-23T15:00:00Z'), timeZone: BOGOTA };
    expect(initialPlanWeekStart('2027-01-15', clock)).toBe('2027-01-11');
    expect(initialPlanWeekStart('2026-12-01', clock)).toBe('2026-12-21');
    expect(initialPlanWeekStart(null, clock)).toBe('2026-12-21');
    expect(initialPlanWeekStart('not-a-day', clock)).toBe('2026-12-21');
  });
});

describe('connectedPlanDestinations', () => {
  it('invents nothing for a brand with no connected account', () => {
    expect(connectedPlanDestinations([])).toEqual({
      destinations: [],
      initialSelection: [],
      needsReconnect: [],
    });
  });

  it('leaves out accounts that need a reconnect and names their platforms', () => {
    const result = connectedPlanDestinations([
      account({ id: 'ig-old', platform: 'instagram', needsReauth: true }),
      account({ id: 'li-1', platform: 'linkedin', handle: null, displayName: 'Acme Co' }),
    ]);
    expect(result.destinations).toEqual([
      { accountId: 'li-1', platform: 'linkedin', label: 'Acme Co' },
    ]);
    expect(result.initialSelection).toEqual(['li-1']);
    expect(result.needsReconnect).toEqual(['instagram']);
  });

  it('ticks the Planner account, else the default, else the only one, and never guesses', () => {
    const result = connectedPlanDestinations(
      [
        account({ id: 'ig-a', platform: 'instagram', handle: 'a' }),
        account({ id: 'ig-b', platform: 'instagram', handle: 'b' }),
        account({ id: 'fb-a', platform: 'facebook', isDefault: true }),
        account({ id: 'fb-b', platform: 'facebook' }),
        account({ id: 'tt-a', platform: 'tiktok', handle: 'one' }),
        account({ id: 'tt-b', platform: 'tiktok', handle: 'two' }),
      ],
      { instagram: 'ig-b' },
    );
    expect(result.destinations).toHaveLength(6);
    expect(result.initialSelection.sort()).toEqual(['fb-a', 'ig-b']);
  });
});

describe('buildPlanSlots', () => {
  const futureWeek = '2026-12-28';
  const clock = { nowMs: at('2026-12-23T15:00:00Z'), timeZone: BOGOTA }; // Wed 10:00 Bogotá

  it('keeps a 7-day, three-platform choice whole: 21 slots at 9:00 Bogotá', () => {
    const plan = buildPlanSlots({ ...clock, weekStartId: futureWeek, destinations: [IG, FB, LI] });
    expect(plan.slots).toHaveLength(21);
    expect(plan.elapsed).toBe(0);
    expect(new Set(plan.slots.map((slot) => slot.dayId)).size).toBe(7);
    expect(plan.slots.every((slot) => slot.scheduledAt.endsWith('T14:00:00.000Z'))).toBe(true);
    expect(plan.slots.at(-1)).toMatchObject({ dayId: '2027-01-03', accountId: 'li-1' });
  });

  it('leaves out the days already over this week and counts them', () => {
    const plan = buildPlanSlots({ ...clock, weekStartId: '2026-12-21', destinations: [IG] });
    expect(plan.slots.map((slot) => slot.dayId)).toEqual([
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
    expect(plan.elapsed).toBe(3);
  });

  it('proposes nothing without a destination', () => {
    const plan = buildPlanSlots({ ...clock, weekStartId: futureWeek, destinations: [] });
    expect(plan.slots).toEqual([]);
  });

  it('uses sketched placeholders at their own time, on their account, in date order', () => {
    const plan = buildPlanSlots({
      ...clock,
      weekStartId: futureWeek,
      destinations: [IG, { ...IG, accountId: 'ig-2', label: '@other' }, LI],
      placeholders: [
        {
          draftId: 'ph-late',
          dayId: '2026-12-30',
          timeLabel: '6:30 PM',
          platform: 'linkedin',
          format: 'Post',
        },
        {
          draftId: 'ph-early',
          dayId: '2026-12-29',
          timeLabel: '2:30 PM',
          platform: 'instagram',
          format: 'Reel',
          accountId: 'ig-2',
        },
        // Another week: not this plan's.
        {
          draftId: 'ph-x',
          dayId: '2027-01-05',
          timeLabel: '9:00 AM',
          platform: 'instagram',
          format: 'Post',
        },
      ],
    });
    expect(plan.fromPlaceholders).toBe(true);
    expect(plan.slots).toEqual([
      {
        dayId: '2026-12-29',
        scheduledAt: '2026-12-29T19:30:00.000Z',
        platform: 'instagram',
        accountId: 'ig-2',
        format: 'Reel',
        draftId: 'ph-early',
      },
      {
        dayId: '2026-12-30',
        scheduledAt: '2026-12-30T23:30:00.000Z',
        platform: 'linkedin',
        accountId: 'li-1',
        format: 'Post',
        draftId: 'ph-late',
      },
    ]);
  });

  it('counts placeholders that are past or on an unselected platform, never moving them', () => {
    const plan = buildPlanSlots({
      ...clock,
      weekStartId: '2026-12-21',
      destinations: [IG],
      placeholders: [
        {
          draftId: 'past',
          dayId: '2026-12-22',
          timeLabel: '9:00 AM',
          platform: 'instagram',
          format: 'Post',
        },
        {
          draftId: 'today-gone',
          dayId: '2026-12-23',
          timeLabel: '9:00 AM',
          platform: 'instagram',
          format: 'Post',
        },
        {
          draftId: 'tiktok',
          dayId: '2026-12-26',
          timeLabel: '9:00 AM',
          platform: 'tiktok',
          format: 'Reel',
        },
        {
          draftId: 'ok',
          dayId: '2026-12-23',
          timeLabel: '11:00 AM',
          platform: 'instagram',
          format: 'Post',
        },
      ],
    });
    expect(plan.slots.map((slot) => slot.draftId)).toEqual(['ok']);
    expect(plan.elapsed).toBe(2);
    expect(plan.unconnected).toBe(1);
  });

  it('falls back to the grid when no placeholder is usable, keeping the counts', () => {
    const plan = buildPlanSlots({
      ...clock,
      weekStartId: futureWeek,
      destinations: [IG],
      placeholders: [
        {
          draftId: 'tt',
          dayId: '2026-12-29',
          timeLabel: '9:00 AM',
          platform: 'tiktok',
          format: 'Reel',
        },
      ],
    });
    expect(plan.fromPlaceholders).toBe(false);
    expect(plan.slots).toHaveLength(7);
    expect(plan.unconnected).toBe(1);
  });
});

describe('nextPostingInstant', () => {
  const zone = { timeZone: BOGOTA };

  it('uses 9:00 Bogotá on a future day', () => {
    expect(nextPostingInstant('2026-12-24', { ...zone, nowMs: at('2026-12-21T12:00:00Z') })).toBe(
      '2026-12-24T14:00:00.000Z',
    );
  });

  it('uses the next whole hour today once 9:00 has passed', () => {
    // 10:20 Bogotá → 11:00 Bogotá.
    expect(nextPostingInstant('2026-12-21', { ...zone, nowMs: at('2026-12-21T15:20:00Z') })).toBe(
      '2026-12-21T16:00:00.000Z',
    );
  });

  it('moves to tomorrow 9:00 near midnight and for a day already over', () => {
    const lateNight = at('2026-12-22T04:58:00Z'); // 23:58 Bogotá, Dec 21
    expect(nextPostingInstant('2026-12-21', { ...zone, nowMs: lateNight })).toBe(
      '2026-12-22T14:00:00.000Z',
    );
    expect(nextPostingInstant('2026-12-01', { ...zone, nowMs: at('2026-12-21T12:00:00Z') })).toBe(
      '2026-12-21T14:00:00.000Z',
    );
    expect(nextPostingInstant(null, { ...zone, nowMs: at('2026-12-21T12:00:00Z') })).toBe(
      '2026-12-21T14:00:00.000Z',
    );
  });
});

describe('newDraftSlot', () => {
  const clock = { timeZone: BOGOTA, nowMs: at('2026-12-30T20:20:00Z') }; // 15:20 Bogotá

  it('keeps the suggested time on a day still ahead', () => {
    expect(newDraftSlot('2026-12-31', '5:00 PM', clock)).toEqual({
      dayId: '2026-12-31',
      timeOfDay: '17:00',
    });
  });

  // INMEDIA E13: a draft made this afternoon was put at 9:00 this morning.
  it('never puts a new draft in the past', () => {
    expect(newDraftSlot('2026-12-30', '9:00 AM', clock)).toEqual({
      dayId: '2026-12-30',
      timeOfDay: '16:00',
    });
    const lateNight = { ...clock, nowMs: at('2026-12-31T04:58:00Z') };
    expect(newDraftSlot('2026-12-30', undefined, lateNight)).toEqual({
      dayId: '2026-12-31',
      timeOfDay: '09:00',
    });
  });
});

describe('formatPlanWeek', () => {
  it('names the civil week whatever the viewer zone', () => {
    expect(formatPlanWeek('2026-12-28', 'en-US')).toBe('Dec 28, 2026 – Jan 3, 2027');
    expect(formatPlanWeek('2026-12-21', 'es')).toContain('21');
    expect(formatPlanWeek('2026-12-21', 'es')).toContain('27');
  });
});

describe('what the Planner hands the week choice', () => {
  const view = { weekStartId: '2026-12-21', monthFirstDayId: '2027-01-01' };

  it('anchors on the clicked day, else the visible week or month', () => {
    expect(planAnchorDay({ ...view, focusedDayId: '2027-01-14', viewMode: 'month' })).toBe(
      '2027-01-14',
    );
    expect(planAnchorDay({ ...view, focusedDayId: null, viewMode: 'week' })).toBe('2026-12-21');
    expect(planAnchorDay({ ...view, focusedDayId: null, viewMode: 'month' })).toBe('2027-01-01');
    expect(planAnchorDay({ ...view, focusedDayId: 'unscheduled', viewMode: 'list' })).toBeNull();
  });

  it('collects dated placeholders only, with their time, format and account', () => {
    const base = {
      title: 'Idea',
      summary: '',
      dateLabel: '',
      objective: '',
      captionPreview: '',
      tags: [],
      mediaCount: 0,
    };
    const placeholders = planPlaceholdersFrom([
      {
        id: '2026-12-29',
        label: 'Tue',
        dateLabel: 'Dec 29',
        suggestedTimes: [],
        slots: [
          {
            ...base,
            id: 'ph-1',
            status: 'placeholder',
            timeLabel: '2:30 PM',
            platforms: ['tiktok'],
            format: 'Reel',
            targetAccountId: 'tt-1',
          },
          {
            ...base,
            id: 'draft',
            status: 'draft',
            timeLabel: '9:00 AM',
            platforms: ['instagram'],
            format: 'Post',
          },
        ],
      },
      {
        id: 'unscheduled',
        label: '',
        dateLabel: '',
        suggestedTimes: [],
        slots: [
          {
            ...base,
            id: 'ph-x',
            status: 'placeholder',
            timeLabel: '',
            platforms: ['instagram'],
            format: 'Post',
          },
        ],
      },
    ]);
    expect(placeholders).toEqual([
      {
        draftId: 'ph-1',
        dayId: '2026-12-29',
        timeLabel: '2:30 PM',
        platform: 'tiktok',
        format: 'Reel',
        accountId: 'tt-1',
      },
    ]);
  });
});
