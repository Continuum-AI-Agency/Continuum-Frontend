import { describe, expect, it } from 'bun:test';
import { organicCanvasDraftWriteRequestSchema } from '@continuum/contracts';
import { draftScheduleForSave, nodeDayId, todayDayId } from './draftSchedule';

const BRAND = '11111111-1111-4111-8111-111111111111';
const DRAFT = '22222222-2222-4222-8222-222222222222';

describe('draftScheduleForSave', () => {
  // The reported failure: a canvas agent left `dayId: "today"` on the node, the user picked an
  // existing Facebook draft, and every Save was refused as invalid.
  it('never moves a draft picked from the Planner, whatever day the node still holds', () => {
    for (const dayId of ['today', '2026-12-30']) {
      const schedule = draftScheduleForSave({ targetDraftId: DRAFT, dayId, timeOfDay: '09:00' });
      expect(schedule).toEqual({});
      expect(
        organicCanvasDraftWriteRequestSchema.safeParse({
          brandId: BRAND,
          draftId: DRAFT,
          format: 'image',
          caption: 'copy',
          ...schedule,
        }).success,
      ).toBe(true);
    }
  });

  it('places a new draft on today when the node holds no readable day or time', () => {
    const schedule = draftScheduleForSave({ dayId: 'today', timeOfDay: '9 AM' });
    expect(schedule).toEqual({ dayId: todayDayId() });
    expect(
      organicCanvasDraftWriteRequestSchema.safeParse({
        brandId: BRAND,
        platform: 'facebook',
        ...schedule,
      }).success,
    ).toBe(true);
  });

  it('keeps the day and time the user chose for a new draft', () => {
    expect(draftScheduleForSave({ dayId: '2026-12-30', timeOfDay: '18:30' })).toEqual({
      dayId: '2026-12-30',
      timeOfDay: '18:30',
    });
    expect(nodeDayId({ dayId: '2026-12-30' })).toBe('2026-12-30');
  });
});
