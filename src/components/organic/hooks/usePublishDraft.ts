'use client';

import {
  type BulkPublishCompleteEvent,
  bulkPublishCompleteEventSchema,
  PUBLISH_PLATFORM_LABELS,
  type PublishEvent,
  type PublishPlatform,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { useDestructiveConfirmation } from '@/components/organic/primitives/DestructiveConfirmation';
import {
  intentAccountName,
  type PublishIntentSummaryData,
  PublishTargetsSummary,
} from '@/components/organic/primitives/PublishIntentSummary';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { useToast } from '@/components/ui/ToastProvider';
import { getApiBaseUrl } from '@/lib/api/config';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { xCreditsHref } from '@/lib/billing/productAccess';
import { classifyOrganicError } from '@/lib/organic/error-handling';
import {
  buildPublishBody,
  groupPublishBlocker,
  inferPublishPlatform,
  parseSSE,
  unpublishedMembers,
} from '@/lib/organic/publish-utils';
import { explainPublishFailure, PUBLISH_FAILURE_COPY } from '@/lib/organic/publishFailure';
import { useCalendarStore } from '@/lib/organic/store';

// The SSE frames are the backend's own PublishEvent union, imported rather than
// re-declared so the emit side and this interpreter cannot drift. Bulk-publish adds the
// member row's `id` to every one of them.
type ItemEvent<T extends PublishEvent['type']> = Extract<PublishEvent, { type: T }> & {
  id?: string;
};

/**
 * What /publish-intent reports: the verdict, the facts that will actually be sent, and the hash
 * the backend binds a confirmation to. `intent_hash` is null when the post is not publishable —
 * there is nothing legitimate to confirm.
 */
type PublishIntent = PublishIntentSummaryData & {
  publishable: boolean;
  platform: string;
  intent_hash: string | null;
};

async function fetchPublishIntent(backendDraftId: string): Promise<PublishIntent | null> {
  try {
    const token = await getBrowserAccessToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(
      `${getApiBaseUrl()}/api/organic/calendar/drafts/${backendDraftId}/publish-intent`,
      { method: 'POST', headers, body: JSON.stringify({}) },
    );
    if (!response.ok) return null;
    return (await response.json()) as PublishIntent;
  } catch {
    return null;
  }
}

/** One member row of the group being published, with what its intent says it will send. */
type PublishMember = {
  draft: OrganicCalendarDraft;
  backendDraftId: string;
  platform: PublishPlatform;
  intent: PublishIntent;
};

type Translator = ReturnType<typeof useTranslations<'organic'>>;

function memberLabel(member: PublishMember, translate: Translator): string {
  const label = PUBLISH_PLATFORM_LABELS[member.platform];
  return member.intent.account.id
    ? `${label} (${intentAccountName(member.intent.account, {
        noAccount: translate('publishNoAccount'),
        unknownAccount: translate('publishUnknownAccount'),
      })})`
    : label;
}

/** The localized reason and safe next step; the platform's own words never reach the customer. */
function failureSentence(
  code: string,
  error: string,
  platform: string | null | undefined,
  translate: Translator,
): string {
  const [reasonKey, nextKey] =
    PUBLISH_FAILURE_COPY[explainPublishFailure(error, platform ?? undefined, code).kind];
  return `${translate(reasonKey)}. ${translate(nextKey)}`;
}

/**
 * A provider receipt counts only when it carries the provider's post id and names the account
 * the person reviewed. `already_published` means another request holds the claim: the post is
 * on its way or out, but this request has no receipt for it.
 */
type PublishOutcomeStatus = 'published' | 'partial' | 'unconfirmed' | 'failed';

type PublishOutcome = {
  status: PublishOutcomeStatus;
  published: string[];
  unconfirmed: string[];
  failures: string[];
};

/** "Published to Instagram (@acme_a); TikTok (@acme_tt): sent, waiting…; LinkedIn failed: …" */
function describeOutcome(
  complete: BulkPublishCompleteEvent,
  members: PublishMember[],
  translate: Translator,
): PublishOutcome {
  const byId = new Map(members.map((member) => [member.backendDraftId, member]));
  const published: string[] = [];
  const unconfirmed: string[] = [];
  const failures: string[] = [];
  for (const result of complete.results) {
    const member = byId.get(result.id);
    const name = member
      ? memberLabel(member, translate)
      : result.platform
        ? PUBLISH_PLATFORM_LABELS[result.platform]
        : translate('publishOnePlatform');
    if (result.status === 'published') {
      const reviewedAccount = member?.intent.account.id;
      if (reviewedAccount && result.accountId !== reviewedAccount)
        unconfirmed.push(translate('publishWrongAccountPlatform', { platform: name }));
      else if (result.postId.trim()) published.push(name);
      else unconfirmed.push(translate('publishUnconfirmedPlatform', { platform: name }));
    } else if (result.code === 'already_published') {
      unconfirmed.push(translate('publishUnconfirmedPlatform', { platform: name }));
    } else {
      failures.push(
        translate('publishFailedPlatform', {
          platform: name,
          error: failureSentence(
            result.code,
            result.error,
            result.platform ?? member?.platform,
            translate,
          ),
        }),
      );
    }
  }
  const status: PublishOutcomeStatus =
    failures.length === 0
      ? unconfirmed.length === 0 && published.length > 0
        ? 'published'
        : published.length + unconfirmed.length > 0
          ? 'unconfirmed'
          : 'failed'
      : published.length + unconfirmed.length > 0
        ? 'partial'
        : 'failed';
  return { status, published, unconfirmed, failures };
}

// ── Public types ────────────────────────────────────────────────────────────

export type PublishProgressStage = 'started' | 'container_created' | 'polling';

export type UsePublishDraftResult = {
  /** Publishes every unpublished member of the card's group (a lone draft is a group of one). */
  publish: (card: OrganicCalendarDraft) => Promise<void>;
  retryPublish: () => void;
  isPublishing: boolean;
  stage: PublishProgressStage | null;
  pollingAttempt: number;
  tokenExpired: boolean;
  error: string | null;
  /**
   * The last publish ended without a receipt for every member: the stream closed early or the
   * request failed in flight. The post may be live, so the surface keeps saying so until the
   * next publish attempt instead of inviting a blind second click.
   */
  outcomeUnknown: boolean;
};

// ── Hook ─────────────────────────────────────────────────────────────────────

export function usePublishDraft(): UsePublishDraftResult {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const updateDraft = useCalendarStore((state) => state.updateDraft);
  const brandId = useCalendarStore((state) => state.accountContext.brandId);
  const { show } = useToast();
  const { requestDestructiveConfirmation } = useDestructiveConfirmation();

  const [isPublishing, setIsPublishing] = React.useState(false);
  const [stage, setStage] = React.useState<PublishProgressStage | null>(null);
  const [pollingAttempt, setPollingAttempt] = React.useState(0);
  const [tokenExpired, setTokenExpired] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [outcomeUnknown, setOutcomeUnknown] = React.useState(false);

  // Retained so the user can re-fire the last publish deliberately (retryPublish). There is no
  // timer and no retry counter: publishing is never retried automatically.
  const lastCardRef = React.useRef<OrganicCalendarDraft | null>(null);

  const publish = React.useCallback(
    async (card: OrganicCalendarDraft) => {
      const fail = (title: string, message: string) => {
        setError(message);
        show({ title, description: message, variant: 'error' });
      };

      // The invariant lives HERE, not on the buttons. Four surfaces call this hook (the
      // preview footer, the card context menu, the hover card and the command menu), and a
      // group publish must gate every member, not only the one the card shows. Every gate runs
      // before any network call. A member already live is never posted twice.
      const blocker = groupPublishBlocker(card, uiText, uiLocale);
      if (blocker) {
        fail(uiText('not_ready_to_publish_e4175e1'), blocker);
        return;
      }
      const planned: Array<Omit<PublishMember, 'intent'>> = [];
      for (const draft of unpublishedMembers(card)) {
        const platform = inferPublishPlatform(draft);
        // A row the autosave has not created yet has no intent to confirm against.
        if (!platform || !draft.backendDraftId) {
          fail(
            uiText('not_saved_yet_35c5fe4'),
            uiText('this_post_is_still_saving_try_again_in_a_mome_343ca1d'),
          );
          return;
        }
        planned.push({ draft, backendDraftId: draft.backendDraftId, platform });
      }

      // Recorded before the preflight so `retryPublish()` still works when it is the preflight
      // that failed — otherwise a transient blip on the intent request left the user with an
      // error and a Retry button that did nothing.
      lastCardRef.current = card;

      // Ask the server what will ACTUALLY be sent for every member, show the user exactly that,
      // and carry each member's hash. A confirmation obtained against this caption/account
      // cannot be redeemed for a different one — so the dialog cannot show one thing and
      // publish another.
      const intents = await Promise.all(
        planned.map((member) => fetchPublishIntent(member.backendDraftId)),
      );
      const members: PublishMember[] = [];
      for (const [index, intent] of intents.entries()) {
        if (!intent) {
          fail(
            uiText('publishing_failed_d5ef405'),
            uiText('could_not_check_this_post_before_publishing_p_70ce0cd'),
          );
          return;
        }
        members.push({ ...planned[index], intent });
      }

      const destination =
        members.length === 1
          ? PUBLISH_PLATFORM_LABELS[members[0].platform]
          : uiText('platformCount', { count: members.length });
      const allPublishable = members.every(
        ({ intent }) => intent.publishable && Boolean(intent.intent_hash),
      );
      const confirmed = await requestDestructiveConfirmation({
        title: uiText('publishConfirmTitle', { destination }),
        description: allPublishable
          ? uiText('publishConfirmDescription')
          : uiText('publishBlocked'),
        confirmLabel: uiText('publishConfirmAction', { destination }),
        confirmDisabled: !allPublishable,
        // createElement rather than JSX: this hook is a .ts module, and the summary is a real
        // component so it stays testable and reusable on its own.
        details: React.createElement(PublishTargetsSummary, {
          intents: members.map(({ intent }) => intent),
        }),
      });
      if (!confirmed) return;

      setIsPublishing(true);
      setStage(null);
      setPollingAttempt(0);
      setTokenExpired(false);
      setError(null);
      setOutcomeUnknown(false);

      const storeIdByRow = new Map(members.map((m) => [m.backendDraftId, m.draft.id]));
      const reviewedAccountByRow = new Map(
        members.map((m) => [m.backendDraftId, m.intent.account.id]),
      );
      const unknownOutcome = () => {
        const description = uiText('the_connection_closed_before_every_platform_r_bbe0320');
        setOutcomeUnknown(true);
        setError(description);
        show({
          title: uiText('publishing_status_unknown_f6ccb78'),
          description,
          variant: 'warning',
        });
      };

      try {
        const token = await getBrowserAccessToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        // ONE request for the whole group. No account goes with it: each member publishes to
        // its own `platform_account_id`, the account the confirm just named — a toolbar
        // default sent here used to override the stamp and post somewhere else.
        // The route lives on the Fastify backend; there is no rewrite for /api/organic/*, so a
        // relative fetch here 404s in production.
        const response = await fetch(
          `${getApiBaseUrl()}/api/organic/calendar/drafts/bulk-publish`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              items: members.map((member) => ({
                id: member.backendDraftId,
                ...buildPublishBody(member.draft, member.platform, null, brandId),
                // The hash the user's confirmation was taken against. The backend recomputes it
                // from the row at publish time and refuses a mismatch, so a member edited
                // between the dialog and this request cannot go out on the old approval.
                confirmationHash: member.intent.intent_hash,
              })),
            }),
          },
        );

        if (response.status === 401) {
          fail(uiText('publishing_failed_d5ef405'), uiText('publishSessionExpired'));
          return;
        }

        if (!response.body) {
          fail(uiText('publishing_failed_d5ef405'), uiText('empty_response_from_server_5aa681f'));
          return;
        }

        let complete: BulkPublishCompleteEvent | null = null;
        let creditsExhausted = false;
        for await (const { event, data } of parseSSE(response.body)) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(data);
          } catch {
            continue;
          }

          if (event === 'complete') {
            complete = bulkPublishCompleteEventSchema.safeParse(parsed).data ?? null;
          } else if (event === 'started') {
            setStage('started');
          } else if (event === 'processing') {
            const ev = parsed as ItemEvent<'processing'>;
            setStage(ev.stage === 'polling' ? 'polling' : 'container_created');
            if (ev.stage === 'polling' && typeof ev.attempt === 'number') {
              setPollingAttempt(ev.attempt);
            }
          } else if (event === 'published') {
            const ev = parsed as ItemEvent<'published'>;
            const storeId = ev.id ? storeIdByRow.get(ev.id) : undefined;
            // platform_post_id is canonical; instagram_post_id is the legacy mirror the
            // backend dual-writes for Instagram ONLY. Stamping it for every platform put a
            // Facebook post id behind an instagram.com/p/ permalink.
            // An empty id is no receipt: the row reads "sent, not confirmed" until the
            // platform's id lands. A post on another account than the one reviewed is live,
            // but its id is not stamped as this draft's delivery.
            const reviewed = ev.id ? reviewedAccountByRow.get(ev.id) : undefined;
            const postId =
              ev.postId?.trim() && (!reviewed || ev.accountId === reviewed) ? ev.postId : null;
            if (storeId) {
              updateDraft(storeId, (d) => ({
                ...d,
                status: 'published' as const,
                platform_post_id: postId,
                ...(ev.platform === 'instagram' ? { instagram_post_id: postId } : {}),
              }));
            }
          } else if (event === 'failed') {
            const ev = parsed as ItemEvent<'failed'>;
            const storeId = ev.id ? storeIdByRow.get(ev.id) : undefined;
            if (ev.code === 'already_published') {
              if (storeId) updateDraft(storeId, (d) => ({ ...d, status: 'published' as const }));
            } else {
              const classified = classifyOrganicError(
                { status: 0, message: ev.error, code: ev.code },
                'Publishing',
              );
              if (
                ev.code === 'token_expired' ||
                (!classified.retryable && ev.error.toLowerCase().includes('token'))
              ) {
                setTokenExpired(true);
              }
              if (ev.code === 'credits_exhausted') creditsExhausted = true;
              // The backend keeps the same reason on the row; this shows it before the refetch.
              if (storeId) updateDraft(storeId, (d) => ({ ...d, publishError: ev.error }));
            }
          }
        }

        if (!complete) {
          // The stream ended without its summary: some members may be live. Saying "failed"
          // here would invite a second click that posts them twice.
          unknownOutcome();
          return;
        }

        const outcome = describeOutcome(complete, members, uiText);
        const sentence = [
          outcome.published.length > 0
            ? uiText('publishedToAccounts', { accounts: outcome.published.join(', ') })
            : null,
          ...outcome.unconfirmed,
          ...outcome.failures,
        ]
          .filter(Boolean)
          .join('; ');
        if (outcome.failures.length > 0 || outcome.unconfirmed.length > 0)
          setError([...outcome.unconfirmed, ...outcome.failures].join('; '));
        show({
          title: uiText('publishResultTitle', { status: outcome.status }),
          description: /[.!?]$/.test(sentence) ? sentence : `${sentence}.`,
          variant:
            outcome.status === 'published'
              ? 'success'
              : outcome.status === 'failed'
                ? 'error'
                : 'warning',
          ...(creditsExhausted && brandId
            ? {
                action: {
                  label: uiText('buy_x_credits_66ac49b'),
                  onClick: () => window.location.assign(xCreditsHref(brandId)),
                },
              }
            : {}),
        });
      } catch (err) {
        // NEVER auto-retry a publish. It is not idempotent, and a network-level failure tells us
        // nothing about whether the post went out — the request may have succeeded and only the
        // RESPONSE been lost. This hook used to retry twice on a backoff, and on 2026-07-14 that
        // turned one click into three live Instagram posts: the backend had stripped CORS from
        // the publish stream, so `fetch` rejected with "Failed to fetch" while the server
        // published anyway, and each retry published again.
        //
        // The user retries deliberately via `retryPublish()`. The backend's publish claim is the
        // backstop that makes even a duplicate request safe.
        unknownOutcome();
      } finally {
        setIsPublishing(false);
        setStage(null);
      }
    },
    [updateDraft, brandId, show, requestDestructiveConfirmation, uiText, uiLocale],
  );

  // The ONLY retry: the user asked for it. A publish is never replayed by a timer.
  const retryPublish = React.useCallback(() => {
    if (lastCardRef.current) publish(lastCardRef.current);
  }, [publish]);

  return {
    publish,
    retryPublish,
    isPublishing,
    stage,
    pollingAttempt,
    tokenExpired,
    error,
    outcomeUnknown,
  };
}
