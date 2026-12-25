import {
  applyPlannerFutureFloor,
  bulkContentFormatEnum,
  type CalendarPlanPlacement,
  type CalendarPlanProposeRequest,
  calendarPlanProposeRequestSchema,
  organicGeneratablePlatformSchema,
  plannerDayIdInZone,
  plannerInstantFromDayTime,
} from '@continuum/contracts';
import type { OrganicPlatformKey } from '@/lib/organic/platforms';
import { formatDayId } from '../primitives/calendar-utils';
import type { OrganicCalendarDay } from '../primitives/types';

type GeneratablePlatform = CalendarPlanPlacement['platform'];

function isGeneratable(platform: string): platform is GeneratablePlatform {
  return organicGeneratablePlatformSchema.safeParse(platform).success;
}

function toFormat(format: string): CalendarPlanPlacement['format'] {
  const parsed = bulkContentFormatEnum.safeParse(format.toLowerCase());
  return parsed.success ? parsed.data : undefined;
}

export type BuildCalendarPlanRequestInput = {
  brandId: string;
  weekStart: Date;
  weekDays: OrganicCalendarDay[];
  activePlatforms: OrganicPlatformKey[];
  accountIds: Partial<Record<string, string>>;
  selectedTrendIds: string[];
  /** The brand's zone: the clock the calendar shows. Omitted, the browser's. */
  timeZone?: string | null;
  nowMs?: number;
};

type Slot = Omit<CalendarPlanPlacement, 'trendId'>;

function placeholderSlots(input: BuildCalendarPlanRequestInput): Slot[] {
  const { weekStart } = input;
  const lastDayId = formatDayId(
    new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6),
  );
  return input.weekDays.flatMap((day) =>
    day.slots.flatMap((draft) => {
      const platform = draft.platforms[0];
      if (draft.status !== 'placeholder' || !platform || !isGeneratable(platform)) return [];
      const { timeZone, nowMs } = input;
      const sketchedAt = plannerInstantFromDayTime({
        dayId: day.id,
        timeOfDay: draft.timeLabel || null,
        timeZone,
      });
      if (!sketchedAt) return [];
      const scheduledAt = applyPlannerFutureFloor(sketchedAt, { nowMs });
      const dayId = plannerDayIdInZone(scheduledAt, timeZone) ?? day.id;
      // Moved to the next time still ahead, it can land after the week: that is another plan.
      if (dayId > lastDayId) return [];
      return [
        {
          placementId: crypto.randomUUID(),
          platform,
          format: toFormat(draft.format),
          dayId,
          scheduledAt,
          accountId: input.accountIds[platform] ?? draft.targetAccountId ?? null,
        },
      ];
    }),
  );
}

function gridSlots(input: BuildCalendarPlanRequestInput): Slot[] {
  const platforms = input.activePlatforms.filter(isGeneratable);
  // Mirrors buildPlannerPlatforms: a planner with no connected platform still has an
  // Instagram row, so Generate proposes for it too.
  const rows: GeneratablePlatform[] = platforms.length > 0 ? platforms : ['instagram'];
  return input.weekDays.flatMap((day) =>
    rows.flatMap((platform) => {
      const scheduledAt = plannerInstantFromDayTime({ dayId: day.id, timeZone: input.timeZone });
      // A day whose posting time has gone by gets no post: it would be born in the past.
      if (!scheduledAt || Date.parse(scheduledAt) <= (input.nowMs ?? Date.now())) return [];
      return [
        {
          placementId: crypto.randomUUID(),
          platform,
          dayId: day.id,
          scheduledAt,
          accountId: input.accountIds[platform] ?? null,
        },
      ];
    }),
  );
}

/**
 * The slots the calendar's Generate button proposes for. Placeholders the user sketched
 * into the week win — each is their own "I want a post here". With none, one slot per
 * visible day still ahead per active platform, at the planner's default posting time. Selected
 * trends are dealt round-robin across the slots. Null when the week has nothing left to plan.
 */
export function buildCalendarPlanRequest(
  input: BuildCalendarPlanRequestInput,
): CalendarPlanProposeRequest | null {
  const placeholders = placeholderSlots(input);
  const slots = placeholders.length > 0 ? placeholders : gridSlots(input);
  if (slots.length === 0) return null;
  const trendIds = input.selectedTrendIds;
  const placements = slots.map((slot, index) => ({
    ...slot,
    trendId: trendIds.length > 0 ? trendIds[index % trendIds.length] : null,
  }));
  return calendarPlanProposeRequestSchema.parse({
    brandId: input.brandId,
    weekStart: formatDayId(input.weekStart),
    placements,
  });
}
