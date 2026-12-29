'use client';

/**
 * The «Enviado, sin confirmar» flow in the preview: open the account, then answer «Ya salió» or
 * «Publicar de nuevo». The Backend reads the platform before it writes anything; the planner
 * only shows the result it answered with. «Publicar de nuevo» never sends on its own: the draft
 * comes back approved and the ordinary publish runs, with its confirmation, so a duplicate needs
 * two deliberate clicks.
 *
 * When the account was opened is remembered for this tab only (a viewer convenience).
 */
import type { DeliveryCheckAnswer, OrganicDeliveryCheckResponse } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { useToast } from '@/components/ui/ToastProvider';
import {
  type DeliveryCheckErrorKey,
  deliveryCheckErrorKey,
  postDeliveryCheck,
} from '@/lib/organic/deliveryCheck';
import { findDraftInDays } from '@/lib/organic/groupDraft';
import { useCalendarStore } from '@/lib/organic/store';

const OPENED_KEY = (draftId: string) => `continuum:organic:delivery-check-opened:${draftId}`;

function readOpenedAt(draftId: string): Date | null {
  try {
    const stored = window.sessionStorage.getItem(OPENED_KEY(draftId));
    const at = stored ? new Date(stored) : null;
    return at && !Number.isNaN(at.getTime()) ? at : null;
  } catch {
    return null;
  }
}

function writeOpenedAt(draftId: string, at: Date): void {
  try {
    window.sessionStorage.setItem(OPENED_KEY(draftId), at.toISOString());
  } catch {
    // Remembering it is a convenience: the flow still works for this render without it.
  }
}

export type DeliveryCheckState = {
  /** When the person opened the account from here, or null before they did. */
  openedAt: Date | null;
  openAccount: (url: string) => void;
  /** The answer being checked, while the request is in flight. */
  checking: DeliveryCheckAnswer | null;
  /** The catalog key of the last refusal, until the next answer. */
  errorKey: DeliveryCheckErrorKey | null;
  answer: (answer: DeliveryCheckAnswer) => Promise<OrganicDeliveryCheckResponse | null>;
};

export function useDeliveryCheck({
  draft,
  card,
  platformLabel,
  publish,
}: {
  /** The row that ended unconfirmed. */
  draft: OrganicCalendarDraft;
  /** The post it belongs to, as the planner publishes it. */
  card: OrganicCalendarDraft;
  platformLabel: string;
  /** The planner's ordinary publish (intent, confirmation, send). */
  publish: (card: OrganicCalendarDraft) => Promise<void>;
}): DeliveryCheckState {
  const uiText = useTranslations('organic');
  const { show } = useToast();
  const updateDraft = useCalendarStore((state) => state.updateDraft);
  const requestCalendarRefetch = useCalendarStore((state) => state.requestCalendarRefetch);
  const [openedAt, setOpenedAt] = React.useState<Date | null>(null);
  const [checking, setChecking] = React.useState<DeliveryCheckAnswer | null>(null);
  const [errorKey, setErrorKey] = React.useState<DeliveryCheckErrorKey | null>(null);

  React.useEffect(() => {
    setOpenedAt(readOpenedAt(draft.id));
    setErrorKey(null);
  }, [draft.id]);

  const openAccount = React.useCallback(
    (url: string) => {
      window.open(url, '_blank', 'noopener,noreferrer');
      const at = new Date();
      writeOpenedAt(draft.id, at);
      setOpenedAt(at);
    },
    [draft.id],
  );

  const answer = React.useCallback(
    async (choice: DeliveryCheckAnswer) => {
      const rowId = draft.backendDraftId;
      if (!rowId || checking) return null;
      setChecking(choice);
      setErrorKey(null);
      try {
        const result = await postDeliveryCheck(rowId, {
          answer: choice,
          expected_updated_at: draft.updatedAt ?? null,
        });
        const settled = {
          publishError: undefined,
          publishErrorCode: undefined,
          publishFailure: undefined,
          updatedAt: result.updated_at ?? draft.updatedAt,
        };
        if (result.outcome === 'ready_to_publish') {
          // The row is `approved` again; the planner shows an approved, unscheduled row as a draft.
          updateDraft(draft.id, (current) => ({ ...current, ...settled, status: 'draft' }));
          await publish(findDraftInDays(useCalendarStore.getState().days, card.id) ?? card);
        } else {
          updateDraft(draft.id, (current) => ({
            ...current,
            ...settled,
            status: 'published',
            platform_post_id: result.platform_post_id ?? current.platform_post_id ?? null,
            deliveryConfirmation: result.platform_post_id
              ? { by: 'platform', at: new Date().toISOString(), postId: result.platform_post_id }
              : { by: 'person', at: new Date().toISOString(), postId: null },
          }));
          show({
            title: uiText(
              result.outcome === 'already_live'
                ? 'deliveryCheckAlreadyLiveTitle'
                : 'deliveryCheckPublishedTitle',
            ),
            description: uiText(
              result.platform_read === 'found'
                ? 'deliveryCheckFoundOnPlatform'
                : 'deliveryCheckMarkedOnYourWord',
              { platform: platformLabel },
            ),
            variant: 'success',
          });
        }
        requestCalendarRefetch();
        return result;
      } catch (error) {
        setErrorKey(deliveryCheckErrorKey(error));
        return null;
      } finally {
        setChecking(null);
      }
    },
    [
      card,
      checking,
      draft,
      platformLabel,
      publish,
      requestCalendarRefetch,
      show,
      uiText,
      updateDraft,
    ],
  );

  return { openedAt, openAccount, checking, errorKey, answer };
}
