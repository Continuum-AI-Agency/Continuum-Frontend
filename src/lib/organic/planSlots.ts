/**
 * Which week a plan covers, where it posts and at what times: the pure half of the
 * Planner's "Generate plan" choice. Every date is a brand-zone day id (YYYY-MM-DD) and
 * every time an instant composed in the brand's zone, never the browser's, so a viewer in
 * Madrid planning for a Bogotá brand proposes 9:00 Bogotá, not 9:00 Madrid (or the old
 * 12:00 UTC, which reads as 7:00 in Bogotá).
 *
 * A slot whose instant has already passed (or is inside the publish poller's lead time) is
 * left out and counted, never moved to another day: a plan must not silently change a date.
 */
import {
  formatPlannerTimeOfDay,
  organicGeneratablePlatformSchema,
  PLANNER_DEFAULT_TIME_OF_DAY,
  PLANNER_PAST_GUARD_FLOOR_MS,
  PUBLISH_PLATFORM_ORDER,
  type PublishAccountCandidate,
  type PublishPlatform,
  parsePlannerDayId,
  parsePlannerTimeOfDay,
  plannerDayIdInZone,
  plannerInstantFromDayTime,
  plannerTimeOfDayInZone,
  publishAccountLabel,
  resolvePlannerTimeZone,
} from '@continuum/contracts';
import { UNSCHEDULED_DAY_ID } from '@/components/organic/primitives/calendar-utils';
import type { OrganicCalendarDay } from '@/components/organic/primitives/types';

export type PlanPlatform = PublishPlatform;

/** One account a plan can post to. Only connected accounts that do not need a reconnect. */
export type PlanDestination = {
  accountId: string;
  platform: PlanPlatform;
  label: string;
};

export type PlanDestinations = {
  destinations: PlanDestination[];
  /** The accounts ticked when the choice opens: the Planner's own pick per platform. */
  initialSelection: string[];
  /** Platforms whose only accounts need a reconnect: they cannot take a plan until fixed. */
  needsReconnect: PlanPlatform[];
};

function isGeneratable(platform: string): boolean {
  return organicGeneratablePlatformSchema.safeParse(platform).success;
}

/**
 * The connected accounts a plan may target. A platform with no usable account is absent:
 * there is no Instagram (or any other) row invented for a brand that has not connected it.
 */
export function connectedPlanDestinations(
  accounts: readonly PublishAccountCandidate[],
  plannerAccountIds: Partial<Record<string, string>> = {},
): PlanDestinations {
  const destinations: PlanDestination[] = [];
  const blocked = new Set<PlanPlatform>();
  const usable = new Set<PlanPlatform>();
  for (const account of accounts) {
    if (!isGeneratable(account.platform)) continue;
    if (account.needsReauth) {
      blocked.add(account.platform);
      continue;
    }
    usable.add(account.platform);
    destinations.push({
      accountId: account.id,
      platform: account.platform,
      label: publishAccountLabel(account),
    });
  }
  const rank = (platform: PlanPlatform) => PUBLISH_PLATFORM_ORDER.indexOf(platform);
  destinations.sort((a, b) => rank(a.platform) - rank(b.platform));
  const initialSelection: string[] = [];
  for (const platform of PUBLISH_PLATFORM_ORDER.filter((key) => usable.has(key))) {
    const onPlatform = destinations.filter((d) => d.platform === platform);
    const stamped = plannerAccountIds[platform];
    const pick =
      onPlatform.find((d) => d.accountId === stamped) ??
      onPlatform.find((d) => accounts.find((a) => a.id === d.accountId)?.isDefault) ??
      (onPlatform.length === 1 ? onPlatform[0] : undefined);
    if (pick) initialSelection.push(pick.accountId);
  }
  return {
    destinations,
    initialSelection,
    needsReconnect: [...blocked].filter((platform) => !usable.has(platform)),
  };
}

function dayIdToUtcMs(dayId: string): number | null {
  const parts = parsePlannerDayId(dayId);
  return parts ? Date.UTC(parts.year, parts.month - 1, parts.day) : null;
}

function utcMsToDayId(ms: number): string {
  const date = new Date(ms);
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}-${day}`;
}

const DAY_MS = 86_400_000;

export function addDays(dayId: string, days: number): string {
  const ms = dayIdToUtcMs(dayId);
  if (ms === null) throw new Error(`Invalid day id: ${dayId}`);
  return utcMsToDayId(ms + days * DAY_MS);
}

/** The Monday of the week a day falls in. The Planner's weeks run Monday to Sunday. */
export function weekStartOf(dayId: string): string {
  const ms = dayIdToUtcMs(dayId);
  if (ms === null) throw new Error(`Invalid day id: ${dayId}`);
  const weekday = new Date(ms).getUTCDay();
  return addDays(dayId, weekday === 0 ? -6 : 1 - weekday);
}

export function weekDayIds(weekStartId: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStartId, index));
}

export function todayInZone(nowMs: number, timeZone?: string | null): string {
  const today = plannerDayIdInZone(new Date(nowMs).toISOString(), timeZone);
  if (!today) throw new Error('Clock is not a valid instant');
  return today;
}

type ClockInput = {
  nowMs: number;
  timeZone?: string | null;
  /** HH:mm in the brand's zone. Defaults to the Planner's default posting time. */
  timeOfDay?: string;
  /** How far ahead of now a slot must be to still count. Defaults to the publish floor. */
  leadMs?: number;
};

/** The instant a day's posting time names in the zone, or null when it is already too late. */
export function viableInstant(dayId: string, input: ClockInput): string | null {
  const instant = plannerInstantFromDayTime({
    dayId,
    timeOfDay: input.timeOfDay ?? PLANNER_DEFAULT_TIME_OF_DAY,
    timeZone: resolvePlannerTimeZone(input.timeZone),
  });
  if (!instant) return null;
  const lead = input.leadMs ?? PLANNER_PAST_GUARD_FLOOR_MS;
  return Date.parse(instant) >= input.nowMs + lead ? instant : null;
}

/** The earliest week that still has at least one viable posting time left in it. */
export function firstPlannableWeekStart(input: ClockInput): string {
  const thisWeek = weekStartOf(todayInZone(input.nowMs, input.timeZone));
  const remaining = weekDayIds(thisWeek).some((dayId) => viableInstant(dayId, input) !== null);
  return remaining ? thisWeek : addDays(thisWeek, 7);
}

/**
 * The week the plan opens on: the week the user is looking at (the focused day, the visible
 * week, or the first day of the visible month), moved forward to the first plannable week
 * when it is already over.
 */
export function initialPlanWeekStart(anchorDayId: string | null, input: ClockInput): string {
  const earliest = firstPlannableWeekStart(input);
  if (!anchorDayId || !parsePlannerDayId(anchorDayId)) return earliest;
  const anchored = weekStartOf(anchorDayId);
  return anchored < earliest ? earliest : anchored;
}

/**
 * When a single post created from a day should go out: the day's default posting time in the
 * brand's zone. Today after that time, the next whole hour still ahead today. A day that is
 * over, the next day with its default time ahead. The caller shows the result, so a moved
 * date is visible, never silent.
 */
export function nextPostingInstant(dayId: string | null, input: ClockInput): string {
  const today = todayInZone(input.nowMs, input.timeZone);
  const day = dayId && parsePlannerDayId(dayId) && dayId >= today ? dayId : today;
  const atDefault = viableInstant(day, input);
  if (atDefault) return atDefault;
  if (day === today) {
    for (let hour = 0; hour < 24; hour += 1) {
      const timeOfDay = formatPlannerTimeOfDay({ hour, minute: 0 });
      const instant = viableInstant(today, { ...input, timeOfDay });
      if (instant) return instant;
    }
  }
  const tomorrow = addDays(day, 1);
  return (
    viableInstant(tomorrow, input) ??
    (plannerInstantFromDayTime({ dayId: tomorrow, timeZone: input.timeZone }) as string)
  );
}

/** Where a new draft on `dayId` starts: the suggested time while it is ahead, never the past. */
export function newDraftSlot(
  dayId: string,
  suggestedTime: string | undefined,
  clock: Omit<ClockInput, 'timeOfDay'>,
): { dayId: string; timeOfDay: string } {
  const suggested = parsePlannerTimeOfDay(suggestedTime);
  const timeOfDay = suggested ? formatPlannerTimeOfDay(suggested) : PLANNER_DEFAULT_TIME_OF_DAY;
  // The undated bucket is not a day, so it has no past to avoid.
  if (!parsePlannerDayId(dayId)) return { dayId, timeOfDay };
  const instant = nextPostingInstant(dayId, { ...clock, timeOfDay });
  return {
    dayId: plannerDayIdInZone(instant, clock.timeZone) ?? dayId,
    timeOfDay: plannerTimeOfDayInZone(instant, clock.timeZone) ?? PLANNER_DEFAULT_TIME_OF_DAY,
  };
}

/** A slot the user sketched into the week ("I want a post here"). */
export type PlanPlaceholder = {
  draftId: string;
  dayId: string;
  timeLabel: string;
  platform: string;
  format: string;
  accountId?: string | null;
};

export type PlanSlot = {
  dayId: string;
  scheduledAt: string;
  platform: PlanPlatform;
  accountId: string;
  format?: string;
  /** The sketched placeholder this slot fills, when it came from one. */
  draftId?: string;
};

export type PlanSlots = {
  slots: PlanSlot[];
  /** Whether the slots came from the user's own placeholders rather than the default grid. */
  fromPlaceholders: boolean;
  /** Days (grid) or placeholders whose time has already passed. */
  elapsed: number;
  /** Placeholders on a platform none of the chosen destinations posts to. */
  unconnected: number;
};

export type BuildPlanSlotsInput = ClockInput & {
  weekStartId: string;
  destinations: readonly PlanDestination[];
  placeholders?: readonly PlanPlaceholder[];
};

function placeholderSlots(input: BuildPlanSlotsInput) {
  const days = new Set(weekDayIds(input.weekStartId));
  const slots: PlanSlot[] = [];
  let elapsed = 0;
  let unconnected = 0;
  for (const placeholder of input.placeholders ?? []) {
    if (!days.has(placeholder.dayId)) continue;
    const onPlatform = input.destinations.filter((d) => d.platform === placeholder.platform);
    const destination =
      onPlatform.find((d) => d.accountId === placeholder.accountId) ?? onPlatform[0];
    if (!destination) {
      unconnected += 1;
      continue;
    }
    const clock = parsePlannerTimeOfDay(placeholder.timeLabel);
    const timeOfDay = clock ? formatPlannerTimeOfDay(clock) : undefined;
    const scheduledAt = viableInstant(placeholder.dayId, { ...input, timeOfDay });
    if (!scheduledAt) {
      elapsed += 1;
      continue;
    }
    slots.push({
      dayId: placeholder.dayId,
      scheduledAt,
      platform: destination.platform,
      accountId: destination.accountId,
      format: placeholder.format,
      draftId: placeholder.draftId,
    });
  }
  return { slots, elapsed, unconnected };
}

function gridSlots(input: BuildPlanSlotsInput) {
  const slots: PlanSlot[] = [];
  let elapsed = 0;
  for (const dayId of weekDayIds(input.weekStartId)) {
    const scheduledAt = viableInstant(dayId, input);
    if (!scheduledAt) {
      elapsed += 1;
      continue;
    }
    for (const destination of input.destinations) {
      slots.push({
        dayId,
        scheduledAt,
        platform: destination.platform,
        accountId: destination.accountId,
      });
    }
  }
  return { slots, elapsed };
}

/**
 * The slots a plan proposes. Placeholders the user sketched into the week win, each at its
 * own time; with none usable, one slot per remaining day per chosen destination at the
 * default posting time. Slots are ordered by time, then by destination order.
 */
export function buildPlanSlots(input: BuildPlanSlotsInput): PlanSlots {
  const sketched = placeholderSlots(input);
  if (sketched.slots.length > 0) {
    return {
      slots: sortSlots(sketched.slots, input.destinations),
      fromPlaceholders: true,
      elapsed: sketched.elapsed,
      unconnected: sketched.unconnected,
    };
  }
  const grid = gridSlots(input);
  return {
    slots: grid.slots,
    fromPlaceholders: false,
    elapsed: grid.elapsed,
    unconnected: sketched.unconnected,
  };
}

function sortSlots(slots: PlanSlot[], destinations: readonly PlanDestination[]): PlanSlot[] {
  const rank = new Map(destinations.map((d, index) => [d.accountId, index]));
  return [...slots].sort(
    (a, b) =>
      Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt) ||
      (rank.get(a.accountId) ?? 0) - (rank.get(b.accountId) ?? 0),
  );
}

/** "lun, 22 dic · 9:00 a. m." — an instant as the brand's zone reads it, in the UI locale. */
export function formatPlanInstant(iso: string, locale: string, timeZone?: string | null): string {
  const zone = resolvePlannerTimeZone(timeZone);
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `${day} · ${time}`;
}

/** "22 – 28 dic" — the civil dates of a week, independent of any zone. */
export function formatPlanWeek(weekStartId: string, locale: string): string {
  const start = dayIdToUtcMs(weekStartId);
  if (start === null) return weekStartId;
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).formatRange(new Date(start), new Date(start + 6 * DAY_MS));
}

/**
 * The day "Generate plan" anchors its week on: the day the user last clicked, else the visible
 * week's Monday, else the first of the visible month. List view has no week of its own.
 */
export function planAnchorDay(view: {
  focusedDayId: string | null;
  viewMode: 'week' | 'month' | 'list';
  weekStartId: string;
  monthFirstDayId: string;
}): string | null {
  if (view.focusedDayId && view.focusedDayId !== UNSCHEDULED_DAY_ID) return view.focusedDayId;
  if (view.viewMode === 'week') return view.weekStartId;
  if (view.viewMode === 'month') return view.monthFirstDayId;
  return null;
}

/** Every placeholder sketched on a dated day of the loaded calendar. */
export function planPlaceholdersFrom(days: readonly OrganicCalendarDay[]): PlanPlaceholder[] {
  return days.flatMap((day) =>
    day.id === UNSCHEDULED_DAY_ID
      ? []
      : day.slots.flatMap((draft) => {
          const platform = draft.platforms[0];
          if (draft.status !== 'placeholder' || !platform) return [];
          return [
            {
              draftId: draft.id,
              dayId: day.id,
              timeLabel: draft.timeLabel,
              platform,
              format: draft.format,
              accountId: draft.targetAccountId ?? null,
            },
          ];
        }),
  );
}
