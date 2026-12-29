'use client';

// The two publish problems a person settles before a post can go out, read from the same plan
// the preview gates on (`usePublishPlan`), and the action that applies the format choice:
//
// - `formatChoice`: the post's only media is a video. It waits for the person to pick "publish
//   as Reel" or "change the file"; nothing converts it on its own, and it does not publish until
//   they decide.
// - `aspectIssue`: an Instagram feed image outside 4:5 to 1.91:1. Nothing crops it; the person
//   changes the image.
//
// No UI here: the screens are still being designed. A surface renders the notice and buttons and
// calls `choose`, then reconciles its draft from the response (`onApplied`).

import {
  type InstagramAspectIssue,
  instagramAspectIssue,
  type OrganicFormatChoiceRequest,
  type OrganicFormatChoiceResponse,
  organicFormatChoiceResponseSchema,
  type PublishFormatChoice,
  type PublishPlan,
} from '@continuum/contracts';
import * as React from 'react';
import { http } from '@/lib/api/http';

export const formatChoicePath = (draftId: string): string =>
  `/api/organic/calendar/drafts/${encodeURIComponent(draftId)}/format-choice`;

/** Applies a format choice on the Backend; resolves to the draft as it now stands. */
export function postFormatChoice(
  draftId: string,
  request: OrganicFormatChoiceRequest,
): Promise<OrganicFormatChoiceResponse> {
  return http.request({
    path: formatChoicePath(draftId),
    method: 'POST',
    body: request,
    schema: organicFormatChoiceResponseSchema,
  });
}

export type DraftFormatChoiceState = {
  /** The choice the post waits on, with the options its platform offers; null when none. */
  formatChoice: PublishFormatChoice | null;
  /** The first Instagram feed image outside 4:5 to 1.91:1, with its proportion; null when none. */
  aspectIssue: InstagramAspectIssue | null;
  /** The option being applied, while its request is in flight. */
  choosing: OrganicFormatChoiceRequest['choice'] | null;
  /** The last refusal, until the next pick. */
  error: Error | null;
  /** Applies the person's pick. Resolves to the new state, or null when it was refused. */
  choose: (request: OrganicFormatChoiceRequest) => Promise<OrganicFormatChoiceResponse | null>;
};

export function useDraftFormatChoice({
  plan,
  draftId,
  onApplied,
}: {
  /** The plan from `usePublishPlan` for the frame's row and platform. */
  plan: PublishPlan | null;
  /** The persisted row's id; a draft not saved yet has no choice to apply. */
  draftId: string | null;
  onApplied?: (response: OrganicFormatChoiceResponse) => void;
}): DraftFormatChoiceState {
  const [choosing, setChoosing] = React.useState<OrganicFormatChoiceRequest['choice'] | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const formatChoice = plan?.formatChoice ?? null;
  const aspectIssue = React.useMemo(() => (plan ? instagramAspectIssue(plan) : null), [plan]);

  const choose = React.useCallback(
    async (request: OrganicFormatChoiceRequest) => {
      if (!draftId) return null;
      setChoosing(request.choice);
      setError(null);
      try {
        const response = await postFormatChoice(draftId, request);
        onApplied?.(response);
        return response;
      } catch (caught) {
        setError(caught instanceof Error ? caught : new Error(String(caught)));
        return null;
      } finally {
        setChoosing(null);
      }
    },
    [draftId, onApplied],
  );

  return { formatChoice, aspectIssue, choosing, error, choose };
}
