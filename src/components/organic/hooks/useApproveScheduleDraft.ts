'use client';

import { draftGroupApproveResponseSchema, PUBLISH_PLATFORM_LABELS } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { getApiBaseUrl } from '@/lib/api/config';
import { ApiError } from '@/lib/api/errors';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { findDraftInDays } from '@/lib/organic/groupDraft';
import { isPostPlatform } from '@/lib/organic/postPlatforms';
import { inferPublishPlatform, unpublishedMembers } from '@/lib/organic/publish-utils';
import { accountName, findAccount, usePublishAccounts } from '@/lib/organic/publishTargets';
import { useCalendarStore } from '@/lib/organic/store';
import { beginSchedule, cancelDraftGroup, useUnscheduleDraft } from './useUnscheduleDraft';

/** Why a PATCH did not land: the sentence to show, and the HTTP status (0 when none came back). */
type DraftPatchFailure = { message: string; status: number };

/** PATCH one row's status. Null when it landed, else why not. */
async function scheduleDraft(
  backendDraftId: string,
  headers: Record<string, string>,
  formatError?: (error: unknown) => string,
): Promise<DraftPatchFailure | null> {
  try {
    const response = await fetch(
      `${getApiBaseUrl()}/api/organic/calendar/drafts/${backendDraftId}`,
      {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'scheduled' }),
      },
    );
    if (response.ok) return null;
    const payload = (await response.json().catch(() => ({}))) as {
      message?: string;
      code?: string;
      error?: string;
    };
    // A known code is worded in the reader's language; otherwise the Backend's own sentence is
    // shown whole, and only a bare status gets the generic copy.
    const message = formatError
      ? formatError(new ApiError(payload.message ?? '', response.status, payload.code, payload))
      : (payload.message ?? `The server refused the change (${response.status}).`);
    return { message, status: response.status };
  } catch {
    return { message: formatError?.(new Error('Network error')) ?? 'Network error.', status: 0 };
  }
}

function platformLabel(draft: OrganicCalendarDraft): string {
  const platform = inferPublishPlatform(draft);
  return isPostPlatform(platform) ? PUBLISH_PLATFORM_LABELS[platform] : 'Post';
}

// Backend gate responses surfaced to the user. `not_publishable` reasons come from
// assertPublishable (quality/media) and the unsupported-platform resolve.
const APPROVE_ERROR_MESSAGES = {
  quality_failed: 'approveQualityFailed',
  media_missing: 'approveMediaMissing',
  hyperframe_mp4_not_ready: 'approveVideoNotReady',
  unsupported_platform: 'approveUnsupported',
} as const;
function approvalMessage(
  reason: string | null | undefined,
  translate: ReturnType<typeof useTranslations<'organic'>>,
  platform: string,
): string {
  if (reason === 'account_missing') return translate('publishAccountRequired', { platform });
  if (reason === 'caption_missing') return translate('publishCaptionMissing');
  return translate(
    reason && Object.hasOwn(APPROVE_ERROR_MESSAGES, reason)
      ? APPROVE_ERROR_MESSAGES[reason as keyof typeof APPROVE_ERROR_MESSAGES]
      : 'approveUnavailable',
  );
}

export type ApproveScheduleOptions = {
  /**
   * Suppress the per-draft toasts. The bulk-approve path passes this so it can show a
   * single "Approved N • skipped M" summary instead of N toasts stacking up.
   */
  silent?: boolean;
  /**
   * Receives the reason a draft was not scheduled. A silent caller's summary toast
   * must name it — "could not be scheduled" alone hid a missing caption.
   */
  onFailure?: (message: string) => void;
};

export type UseApproveScheduleDraftResult = {
  /**
   * Persist "Approve & Schedule" for EVERY member of the card's group through the gated backend
   * chain: POST /calendar/drafts/:id/group/approve (all or nothing) → PATCH each member
   * {status:'scheduled'}. The DB approval-gate trigger rejects any direct draft→scheduled write,
   * so a local store flip alone never reaches the scheduled-publish poller. Returns true when
   * every member is now scheduled server-side.
   */
  approveAndSchedule: (
    card: OrganicCalendarDraft,
    options?: ApproveScheduleOptions,
  ) => Promise<boolean>;
  isApproving: boolean;
};

export function useApproveScheduleDraft(): UseApproveScheduleDraftResult {
  const uiText = useTranslations('organic');
  const formatUiError = useUiErrorMessage();
  const updateDraft = useCalendarStore((state) => state.updateDraft);
  const accounts = usePublishAccounts();
  const { show } = useToast();
  const { unschedule } = useUnscheduleDraft();
  const [isApproving, setIsApproving] = React.useState(false);

  const approveAndSchedule = React.useCallback(
    async (card: OrganicCalendarDraft, options?: ApproveScheduleOptions): Promise<boolean> => {
      const notify: typeof show = (toast) => {
        if (!options?.silent) show(toast);
      };
      const fail = (title: string, description: string, retryCancellation?: () => void): false => {
        options?.onFailure?.(description);
        notify({
          title,
          description,
          variant: 'error',
          action: retryCancellation
            ? { label: uiText('retryCancellation'), onClick: retryCancellation }
            : undefined,
        });
        return false;
      };
      // A member already live is never re-scheduled: the route refuses it, and that refusal
      // would roll back the rest of the group.
      const members = unpublishedMembers(card);
      if (!card.backendDraftId || members.some((member) => !member.backendDraftId)) {
        return fail(
          uiText('not_saved_yet_35c5fe4'),
          uiText('this_draft_has_not_been_saved_to_the_server_y_74069ce'),
        );
      }

      const current = findDraftInDays(useCalendarStore.getState().days, card.id);
      if (
        members.some((member) => member.needsScheduleTime) ||
        (current && unpublishedMembers(current).some((member) => member.needsScheduleTime))
      ) {
        return fail(uiText('scheduling_failed_b738a69'), uiText('scheduleTimeRequired'));
      }
      const operation = beginSchedule(card);
      if (!operation)
        return fail(uiText('scheduling_failed_b738a69'), uiText('scheduleChangePending'));
      setIsApproving(true);
      try {
        const token = await getBrowserAccessToken();
        if (!operation.active()) return false;
        const authHeaders: Record<string, string> = {};
        if (token) authHeaders.Authorization = `Bearer ${token}`;
        const apiBase = getApiBaseUrl();

        // One gate for the whole group: if any member is blocked, none is approved — a post
        // that goes out on two of its three platforms is not the post the user approved.
        const approveResp = await fetch(
          `${apiBase}/api/organic/calendar/drafts/${card.backendDraftId}/group/approve`,
          { method: 'POST', headers: authHeaders },
        );
        if (!operation.active()) return false;
        if (!approveResp.ok) {
          const payload: unknown = await approveResp.json().catch(() => ({}));
          const group = draftGroupApproveResponseSchema.safeParse(payload).data;
          const blocked = group?.results.filter((result) => result.outcome === 'blocked') ?? [];
          if (blocked.length > 0) {
            return fail(
              uiText('approval_blocked_c669cb8'),
              blocked
                .map((result) => {
                  const message =
                    result.message ??
                    approvalMessage(
                      result.reason,
                      uiText,
                      PUBLISH_PLATFORM_LABELS[result.platform],
                    );
                  return members.length > 1
                    ? `${PUBLISH_PLATFORM_LABELS[result.platform]}: ${message}`
                    : message;
                })
                .join('; '),
            );
          }
          const single = payload as { reason?: string; message?: string };
          const knownReason =
            single.reason !== undefined && Object.hasOwn(APPROVE_ERROR_MESSAGES, single.reason);
          return fail(
            uiText('approval_blocked_c669cb8'),
            !knownReason && single.message
              ? single.message
              : approvalMessage(single.reason, uiText, platformLabel(card)),
          );
        }

        // A schedule PATCH can acknowledge late or lose its response after committing.
        // The server knows every persisted member, including ones outside this view.
        for (const member of members) {
          const failure = await scheduleDraft(
            member.backendDraftId as string,
            authHeaders,
            formatUiError,
          );
          if (!operation.active()) return false;
          if (failure) {
            const reason =
              failure.status === 404
                ? uiText('draftUnavailableDescription', { platform: platformLabel(member) })
                : `${platformLabel(member)}: ${failure.message}`;
            const cancelled = await cancelDraftGroup(card, uiText);
            return fail(
              uiText('scheduling_failed_b738a69'),
              [reason, cancelled.description].join(' '),
              cancelled.retryable ? () => unschedule(card) : undefined,
            );
          }
        }
        for (const member of members) {
          updateDraft(member.id, (d) => ({ ...d, status: 'scheduled' as const }));
        }

        const destinations = members.map((member) => {
          const label = platformLabel(member);
          const account = findAccount(accounts, member.targetAccountId);
          return account ? `${label} ${accountName(account)}` : label;
        });
        const when = uiText('scheduleDateTime', {
          date: card.dateLabel ?? '',
          hasTime: card.timeLabel ? 'yes' : 'no',
          time: card.timeLabel ?? '',
        });
        notify({
          title: uiText('approved_scheduled_559455a'),
          description: uiText('scheduleConfirmed', {
            hasWhen: when ? 'yes' : 'no',
            when,
            destinations: destinations.join(', '),
          }),
          variant: 'success',
        });
        return true;
      } catch {
        return fail(
          uiText('approval_failed_8246891'),
          uiText('network_error_please_try_again_9ff8cfa'),
        );
      } finally {
        operation.finish();
        setIsApproving(false);
      }
    },
    [accounts, show, updateDraft, uiText, formatUiError, unschedule],
  );

  return { approveAndSchedule, isApproving };
}
