import {
  parsePlannerDayId,
  plannerDayIdInZone,
  resolvePlannerTimeZone,
} from '@continuum/contracts';
import { useCalendarStore } from '@/lib/organic/store';

type View = {
  accountContext: { brandId: string | null; timeZone?: string | null };
  persistedWeekStartId: string | null;
  focusedDayId: string | null;
  selectedDraftIds: string[];
  days: { id: string; slots: { id: string }[] }[];
};

// Read at send time, including on manual handoff after navigating the Planner.
export function plannerTurn(
  brandId: string,
  view: View = useCalendarStore.getState(),
  now = new Date(),
) {
  const current = view.accountContext.brandId === brandId;
  const timezone = resolvePlannerTimeZone(current ? view.accountContext.timeZone : null);
  const visible = current && view.persistedWeekStartId?.slice(0, 10);
  const today = new Date(plannerDayIdInZone(now.toISOString(), timezone)!);
  today.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  const weekStart =
    visible && parsePlannerDayId(visible) ? visible : today.toISOString().slice(0, 10);
  const selected = new Set(view.selectedDraftIds);
  const dates = current
    ? [
        view.focusedDayId,
        ...view.days
          .filter((day) => selected.size && day.slots.some((slot) => selected.has(slot.id)))
          .map((day) => day.id),
      ]
    : [];
  const selectedDates = [
    ...new Set(dates.filter((day): day is string => !!day && !!parsePlannerDayId(day))),
  ].slice(0, 31);
  return { weekStart, timezone, selectedDates: selectedDates.length ? selectedDates : undefined };
}
