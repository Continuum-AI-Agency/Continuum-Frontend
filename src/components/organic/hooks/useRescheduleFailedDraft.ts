'use client';

/**
 * «Reprogramar» on a post that did not go out. A `failed` row takes no field edit, so the move
 * is the chain the planner already runs, in turn, each step on the Backend:
 *
 *   1. back to draft          POST /drafts/:id/unschedule       (the card's «Cancelar programación»)
 *   2. the new day and time   PATCH /drafts/:id/fields          (the time chip, the drag)
 *   3. approve and schedule   POST /group/approve + PATCH status (the «Aprobar y programar» button)
 *   4. read it back           GET /drafts/:id
 *
 * «Reprogramada» is said only after step 4 shows the row scheduled. A step that fails stops the
 * chain and says where it stopped; the calendar is read again either way.
 */
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { useToast } from '@/components/ui/ToastProvider';
import { request } from '@/lib/api/http';
import { findDraftInDays, groupMemberDrafts } from '@/lib/organic/groupDraft';
import { useCalendarStore } from '@/lib/organic/store';
import { useApproveScheduleDraft } from './useApproveScheduleDraft';
import { scheduleFieldPatch, useDraftFieldPersistence } from './useDraftFieldEditor';
import { cancelDraftGroup } from './useUnscheduleDraft';

type DraftRow = { status?: string | null; updated_at?: string | null };

const readDraftRow = (rowId: string) =>
  request<DraftRow>({ path: `/api/organic/calendar/drafts/${encodeURIComponent(rowId)}` });

export type UseRescheduleFailedDraftResult = {
  /** Resolves true once the row reads back scheduled at the new moment. */
  reschedule: (
    card: OrganicCalendarDraft,
    dayId: string,
    timeLabel: string,
    whenLabel: string,
  ) => Promise<boolean>;
  isRescheduling: boolean;
};

export function useRescheduleFailedDraft(): UseRescheduleFailedDraftResult {
  const uiText = useTranslations('organic');
  const { show } = useToast();
  const { persistDraftFields } = useDraftFieldPersistence();
  const { approveAndSchedule } = useApproveScheduleDraft();
  const { moveDraft, updateDraft, requestCalendarRefetch } = useCalendarStore(
    useShallow((state) => ({
      moveDraft: state.moveDraft,
      updateDraft: state.updateDraft,
      requestCalendarRefetch: state.requestCalendarRefetch,
    })),
  );
  const [isRescheduling, setIsRescheduling] = React.useState(false);

  const reschedule = React.useCallback(
    async (card: OrganicCalendarDraft, dayId: string, timeLabel: string, whenLabel: string) => {
      const fail = (description: string): false => {
        show({ title: uiText('rescheduleFailedTitle'), description, variant: 'error' });
        return false;
      };
      const patch = scheduleFieldPatch(dayId, timeLabel);
      if (!patch || !card.backendDraftId) return fail(uiText('rescheduleNotSaved'));
      setIsRescheduling(true);
      try {
        if (card.status === 'failed') {
          const cancelled = await cancelDraftGroup(card, uiText);
          if (!cancelled.complete) return fail(cancelled.description);
        }

        for (const member of groupMemberDrafts(card)) {
          if (!member.backendDraftId) continue;
          // The unschedule moved the row on: the edit is guarded on the row as it now stands.
          const row = await readDraftRow(member.backendDraftId);
          const saved = await persistDraftFields(
            {
              id: member.id,
              backendDraftId: member.backendDraftId,
              updatedAt: row.updated_at ?? null,
            },
            patch,
          );
          if (!saved.ok) return fail(uiText('rescheduleTimeNotSaved'));
          updateDraft(member.id, (current) => ({
            ...current,
            timeLabel,
            needsScheduleTime: false,
            updatedAt: saved.updatedAt ?? current.updatedAt,
          }));
        }
        moveDraft(card.id, dayId);

        const moved = findDraftInDays(useCalendarStore.getState().days, card.id) ?? card;
        let approvalRefusal: string | null = null;
        const approved = await approveAndSchedule(moved, {
          silent: true,
          onFailure: (description) => {
            approvalRefusal = description;
          },
        });
        if (!approved) return fail(approvalRefusal ?? uiText('rescheduleNotScheduled'));

        const reread = await readDraftRow(card.backendDraftId);
        if (reread.status !== 'scheduled') return fail(uiText('rescheduleNotConfirmed'));
        show({
          title: uiText('rescheduledTitle'),
          description: uiText('rescheduledFor', { when: whenLabel }),
          variant: 'success',
        });
        return true;
      } catch {
        return fail(uiText('rescheduleNotConfirmed'));
      } finally {
        setIsRescheduling(false);
        requestCalendarRefetch();
      }
    },
    [
      approveAndSchedule,
      moveDraft,
      persistDraftFields,
      requestCalendarRefetch,
      show,
      uiText,
      updateDraft,
    ],
  );

  return { reschedule, isRescheduling };
}
