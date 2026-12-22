'use client';

import {
  PUBLISH_PLATFORM_LABELS,
  type UnscheduleDraftGroupResponse,
  unscheduleDraftGroupResponseSchema,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { useToast } from '@/components/ui/ToastProvider';
import { request } from '@/lib/api/http';
import { groupMemberDrafts } from '@/lib/organic/groupDraft';
import { isOrganicPlatformKey } from '@/lib/organic/platforms';
import { useCalendarStore } from '@/lib/organic/store';

type Translator = ReturnType<typeof useTranslations<'organic'>>;
type CancellationResult = UnscheduleDraftGroupResponse['results'][number];
type Summary = { complete: boolean; retryable: boolean; description: string };

// Calendar cards, the preview and bulk approval can issue competing commands on one group.
// A cancellation supersedes an older approval, including the gap between its member PATCHes.
const scheduling = new Map<string, symbol>();
const cancelling = new Map<string, Promise<Summary>>();
const operationKey = (card: OrganicCalendarDraft) => card.groupId ?? card.backendDraftId ?? card.id;

export function beginSchedule(card: OrganicCalendarDraft) {
  const key = operationKey(card);
  if (cancelling.has(key) || scheduling.has(key)) return null;
  const token = Symbol();
  scheduling.set(key, token);
  const active = () => scheduling.get(key) === token;
  return {
    active,
    finish: () => {
      if (active()) scheduling.delete(key);
    },
  };
}

function reconcile(
  card: OrganicCalendarDraft,
  results: CancellationResult[],
  text: Translator,
): Summary {
  const state = useCalendarStore.getState();
  const byId = new Map(results.map((row) => [row.draftId, row]));
  if (byId.size !== results.length || !byId.size) throw new Error('Invalid cancellation response');
  const known = new Map<string, OrganicCalendarDraft>();
  for (const member of groupMemberDrafts(card)) {
    if (member.backendDraftId) known.set(member.backendDraftId, member);
  }
  const missing = [...known].filter(([id]) => !byId.has(id));
  const descriptions = results.map((row) => {
    const platform =
      row.platform && isOrganicPlatformKey(row.platform)
        ? PUBLISH_PLATFORM_LABELS[row.platform]
        : text('post_a555462');
    return text('cancelDestinationResult', { platform, outcome: row.outcome });
  });
  for (const [, member] of missing) {
    const platform = member.platforms[0];
    descriptions.push(
      text('cancelDestinationResult', {
        platform: platform ? PUBLISH_PLATFORM_LABELS[platform] : text('post_a555462'),
        outcome: 'failed',
      }),
    );
  }

  // A group can span days. Resolve by the backend row id, then let the store mirror its
  // member metadata. A browser-only placement id is never an authority for the outcome.
  for (const day of state.days) {
    for (const slot of day.slots) {
      for (const member of groupMemberDrafts(slot)) {
        const id = member.backendDraftId;
        if (!id || !(known.has(id) || (card.groupId && slot.groupId === card.groupId))) continue;
        const row = byId.get(id);
        if (!row || row.outcome === 'failed' || row.outcome === 'publishing') continue;
        state.updateDraft(member.id, (current) => {
          if (current.backendDraftId !== id || current.status === 'published') return current;
          if (row.outcome === 'published') return { ...current, status: 'published' };
          if (
            row.outcome === 'already_unscheduled' &&
            current.status !== 'scheduled' &&
            current.status !== 'failed'
          )
            return current;
          return { ...current, status: 'draft', needsScheduleTime: true, publishError: undefined };
        });
      }
    }
  }
  const retryable = missing.length > 0 || results.some((row) => row.outcome === 'failed');
  const complete =
    !retryable &&
    results.every((row) => row.outcome === 'cancelled' || row.outcome === 'already_unscheduled');
  if (retryable) descriptions.push(text('cancelUnconfirmed'));
  else if (complete) descriptions.push(text('scheduleTimeRequired'));
  return { complete, retryable, description: descriptions.join(' ') };
}

export function cancelDraftGroup(card: OrganicCalendarDraft, text: Translator): Promise<Summary> {
  const key = operationKey(card);
  scheduling.delete(key);
  const pending = cancelling.get(key);
  if (pending) return pending;
  const id =
    card.backendDraftId ??
    card.groupMembers?.find((member) => member.backendDraftId)?.backendDraftId;
  if (!id) {
    useCalendarStore.getState().requestCalendarRefetch();
    return Promise.resolve({
      complete: false,
      retryable: false,
      description: text('cancelUnconfirmed'),
    });
  }
  const task = request<UnscheduleDraftGroupResponse>({
    path: `/api/organic/calendar/drafts/${encodeURIComponent(id)}/unschedule`,
    method: 'POST',
    body: {},
    schema: unscheduleDraftGroupResponseSchema,
  })
    .then((response) => reconcile(card, response.results, text))
    .catch(() => ({ complete: false, retryable: true, description: text('cancelUnconfirmed') }))
    .finally(() => {
      cancelling.delete(key);
      useCalendarStore.getState().requestCalendarRefetch();
    });
  cancelling.set(key, task);
  return task;
}

export type UseUnscheduleDraftResult = {
  unschedule: (draft: OrganicCalendarDraft) => Promise<boolean>;
  isUnscheduling: boolean;
};

export function useUnscheduleDraft(): UseUnscheduleDraftResult {
  const uiText = useTranslations('organic');
  const { show } = useToast();
  const [isUnscheduling, setIsUnscheduling] = React.useState(false);
  const unschedule = React.useCallback(
    async function cancel(card: OrganicCalendarDraft): Promise<boolean> {
      setIsUnscheduling(true);
      try {
        const summary = await cancelDraftGroup(card, uiText);
        show({
          title: uiText(summary.complete ? 'scheduleCancelled' : 'scheduleReview'),
          description: summary.description,
          variant: summary.complete ? 'success' : 'warning',
          durationMs: summary.complete ? 6000 : 12000,
          action: summary.retryable
            ? { label: uiText('retryCancellation'), onClick: () => cancel(card) }
            : undefined,
        });
        return summary.complete;
      } finally {
        setIsUnscheduling(false);
      }
    },
    [show, uiText],
  );
  return { unschedule, isUnscheduling };
}
