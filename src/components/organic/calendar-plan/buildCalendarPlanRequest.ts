import {
  bulkContentFormatEnum,
  type CalendarPlanPlacement,
  type CalendarPlanProposeRequest,
  calendarPlanProposeRequestSchema,
} from '@continuum/contracts';
import type { PlanSlot } from '@/lib/organic/planSlots';
import { CREATIVE_BRIEF_MAX_DESTINATIONS } from '../hooks/useAiStudioHandoff';

/** The most posts one plan may ask for: what a single Canvas proposal can place. */
export const MAX_PLAN_PLACEMENTS = CREATIVE_BRIEF_MAX_DESTINATIONS;

function toFormat(format: string | undefined): CalendarPlanPlacement['format'] {
  if (!format) return undefined;
  const parsed = bulkContentFormatEnum.safeParse(format.toLowerCase());
  return parsed.success ? parsed.data : undefined;
}

export type BuildCalendarPlanRequestInput = {
  brandId: string;
  weekStartId: string;
  /** The viable slots the user confirmed (`buildPlanSlots`), each on a connected account. */
  slots: readonly PlanSlot[];
  selectedTrendIds: readonly string[];
};

/**
 * The plan request for the week and destinations the user chose. Selected trends are dealt
 * round-robin across the slots. Every slot already names a connected account and a future
 * instant in the brand's zone; nothing is added for a platform the brand has not connected.
 */
export function buildCalendarPlanRequest(
  input: BuildCalendarPlanRequestInput,
): CalendarPlanProposeRequest {
  const trendIds = input.selectedTrendIds;
  const placements = input.slots.map((slot, index) => ({
    placementId: slot.draftId ?? crypto.randomUUID(),
    platform: slot.platform,
    format: toFormat(slot.format),
    dayId: slot.dayId,
    scheduledAt: slot.scheduledAt,
    accountId: slot.accountId,
    trendId: trendIds.length > 0 ? trendIds[index % trendIds.length] : null,
  }));
  return calendarPlanProposeRequestSchema.parse({
    brandId: input.brandId,
    weekStart: input.weekStartId,
    placements,
  });
}
