import { expect, it } from 'bun:test';
import { plannerTurn } from './plannerTurn';

it('sends the visible week, selected local days and brand timezone without transferring drafts', () => {
  const view = {
    accountContext: { brandId: 'a', timeZone: 'America/Los_Angeles' },
    persistedWeekStartId: '2027-02-01',
    focusedDayId: '2027-02-03',
    selectedDraftIds: ['b'],
    days: [{ id: '2027-02-04', slots: [{ id: 'b' }] }],
  };
  expect(plannerTurn('a', view)).toEqual({
    weekStart: '2027-02-01',
    timezone: 'America/Los_Angeles',
    selectedDates: ['2027-02-03', '2027-02-04'],
  });
  expect(plannerTurn('other', view).selectedDates).toBeUndefined();
  expect(
    plannerTurn('a', { ...view, persistedWeekStartId: null }, new Date('2027-01-04T02:00:00Z'))
      .weekStart,
  ).toBe('2026-12-28');
});
