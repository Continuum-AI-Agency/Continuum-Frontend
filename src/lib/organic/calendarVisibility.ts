type DayWithSlots<Slot> = { id: string; slots: readonly Slot[] };

/** The Planner's two lenses over its posts. Neither deletes anything. */
export type PlannerLens = {
  viewMode: 'week' | 'month' | 'list';
  /** "Clear view": every post is hidden. */
  isViewCleared: boolean;
  /** "Planned" switched off: posts from a bulk plan are hidden. */
  showPlanned: boolean;
};

/** "Planned" works in week and month only: the list has no such switch, so it hides nothing. */
export function applyPlannerLens<
  Slot extends { contentPlanId?: string | null },
  Day extends DayWithSlots<Slot>,
>(days: readonly Day[], lens: PlannerLens): Day[] {
  if (lens.isViewCleared) return days.map((day) => ({ ...day, slots: [] }));
  if (lens.showPlanned || lens.viewMode === 'list') return [...days];
  return days.map((day) => ({ ...day, slots: day.slots.filter((slot) => !slot.contentPlanId) }));
}

/** How many posts on the visible days a lens is keeping off the screen. */
export function countHiddenPosts(
  all: readonly DayWithSlots<unknown>[],
  shown: readonly DayWithSlots<unknown>[],
  visibleDayIds: Iterable<string>,
): number {
  const visible = new Set(visibleDayIds);
  const total = (days: readonly DayWithSlots<unknown>[]) =>
    days.reduce((sum, day) => sum + (visible.has(day.id) ? day.slots.length : 0), 0);
  return total(all) - total(shown);
}
