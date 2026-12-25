import { plannerDayIdSchema, plannerDraftSchedule } from '@continuum/contracts';
import type { PlannerDraftNodeData } from '../../types';

export const todayDayId = (): string => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

/** The day the node shows: its own, or today when it holds none the Planner can read. */
export const nodeDayId = (data: Pick<PlannerDraftNodeData, 'dayId'>): string =>
  plannerDayIdSchema.safeParse(data.dayId).data ?? todayDayId();

export const draftScheduleForSave = (
  data: Pick<PlannerDraftNodeData, 'targetDraftId' | 'dayId' | 'timeOfDay'>,
) => plannerDraftSchedule(data, todayDayId());
