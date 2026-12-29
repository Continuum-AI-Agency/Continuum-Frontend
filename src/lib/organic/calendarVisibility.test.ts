import { describe, expect, it } from 'bun:test';
import { applyPlannerLens, countHiddenPosts } from './calendarVisibility';

const days = [
  { id: '2026-12-01', slots: [{ contentPlanId: 'plan' }, { contentPlanId: null }] },
  { id: '2027-01-04', slots: [{ contentPlanId: 'plan' }] },
];
const shownWith = (lens: Partial<Parameters<typeof applyPlannerLens>[1]>) =>
  applyPlannerLens(days, { viewMode: 'month', isViewCleared: false, showPlanned: true, ...lens });

describe('applyPlannerLens', () => {
  it('hides planned posts in week and month', () => {
    expect(shownWith({ showPlanned: false }).map((day) => day.slots.length)).toEqual([1, 0]);
  });

  it('never hides planned posts in the list, which has no switch to bring them back', () => {
    const shown = shownWith({ showPlanned: false, viewMode: 'list' });
    expect(shown.map((day) => day.slots.length)).toEqual([2, 1]);
  });

  it('leaves the original days alone when the view is cleared', () => {
    expect(shownWith({ isViewCleared: true }).map((day) => day.slots.length)).toEqual([0, 0]);
    expect(days[0]?.slots).toHaveLength(2);
  });
});

describe('countHiddenPosts', () => {
  it('counts only the days on screen', () => {
    const shown = shownWith({ isViewCleared: true });
    expect(countHiddenPosts(days, shown, ['2026-12-01'])).toBe(2);
    expect(countHiddenPosts(days, shown, ['2026-11-30'])).toBe(0);
  });

  it('is zero when nothing is hidden', () => {
    expect(countHiddenPosts(days, shownWith({}), ['2026-12-01', '2027-01-04'])).toBe(0);
  });
});
