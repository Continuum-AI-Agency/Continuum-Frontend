'use client';

// Picks a Monday-to-Sunday week on the shadcn calendar. Days are civil dates (day ids) in the
// brand's zone, carried as local midnight Dates only because react-day-picker draws Dates:
// "today" is the brand's today, not the browser's, and no week before `minWeekStartId` can be
// chosen. Clicking any day chooses its whole week.

import * as React from 'react';
import { Calendar } from '@/components/ui/calendar';
import { addDays, weekStartOf } from '@/lib/organic/planSlots';

type WeekPickerProps = {
  /** Monday of the chosen week. */
  weekStartId: string;
  /** Monday of the earliest week that may be chosen. */
  minWeekStartId: string;
  /** Today in the brand's zone. */
  todayId: string;
  onWeekChange: (weekStartId: string) => void;
  className?: string;
};

function toCivilDate(dayId: string): Date {
  const [year, month, day] = dayId.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day);
}

function toDayId(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function WeekPicker({
  weekStartId,
  minWeekStartId,
  todayId,
  onWeekChange,
  className,
}: WeekPickerProps) {
  const [month, setMonth] = React.useState(() => toCivilDate(weekStartId));
  React.useEffect(() => {
    setMonth((shown) => {
      const start = toCivilDate(weekStartId);
      const end = toCivilDate(addDays(weekStartId, 6));
      const visible = (date: Date) =>
        date.getFullYear() === shown.getFullYear() && date.getMonth() === shown.getMonth();
      return visible(start) || visible(end) ? shown : start;
    });
  }, [weekStartId]);

  return (
    <Calendar
      mode="range"
      weekStartsOn={1}
      className={className}
      month={month}
      onMonthChange={setMonth}
      startMonth={toCivilDate(minWeekStartId)}
      today={toCivilDate(todayId)}
      selected={{ from: toCivilDate(weekStartId), to: toCivilDate(addDays(weekStartId, 6)) }}
      disabled={{ before: toCivilDate(minWeekStartId) }}
      onDayClick={(date, modifiers) => {
        if (modifiers.disabled) return;
        onWeekChange(weekStartOf(toDayId(date)));
      }}
    />
  );
}
