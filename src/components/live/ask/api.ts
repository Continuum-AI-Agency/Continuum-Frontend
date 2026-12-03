'use client';

// The scope step over HTTP: which statement answers about exactly the part a selection points at.
// Used when the composer (or anything else holding a selection) wants the narrowed params to place
// the answer beside the original module. The answer is parsed against the shared contract
// (liveAskScopeResponseSchema in @continuum/contracts, live/ask.ts).

import {
  LIVE_ASK_SCOPE_PATH,
  type LiveAskScopeResponse,
  type LiveParams,
  type LiveSelection,
  liveAskScopeResponseSchema,
} from '@continuum/contracts';
import { useMutation } from '@tanstack/react-query';
import { request } from '@/lib/api/http';
import type { AskLocale } from './copy';

export type LiveAskScope = LiveAskScopeResponse & { scopedParams: LiveParams };

export const askApi = {
  scope: (selection: LiveSelection, locale: AskLocale) =>
    request<LiveAskScope>({
      path: LIVE_ASK_SCOPE_PATH,
      method: 'POST',
      body: { selection, locale },
      schema: liveAskScopeResponseSchema,
    }),
};

/** Narrows a selection to the statement that answers it: `mutate(selection)` → the scope. */
export function useAskScope(locale: AskLocale) {
  return useMutation({ mutationFn: (selection: LiveSelection) => askApi.scope(selection, locale) });
}
