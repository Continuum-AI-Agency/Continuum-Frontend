'use client';

// The campaign board's one write over the Backend /api/live/board/move route. It writes nothing to
// a goal or an account: it files a proposed Action in the inbox, so it invalidates the inbox
// queries (the header counter and the list follow). The call goes through src/lib/api/http.ts
// (bearer attached there) and parses the answer against the contracts schema.

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { inboxQueryKeys } from '@/components/live/inbox/api';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import {
  LIVE_BOARD_HTTP_PATHS,
  type LiveBoardMoveResponse,
  type LiveBoardStage,
  liveBoardMoveResponseSchema,
} from './contracts';

export type BoardMove = { goalId: string; cardId: string; to: LiveBoardStage };

export const boardApi = {
  move: (brandId: string, move: BoardMove) =>
    request<LiveBoardMoveResponse>({
      path: LIVE_BOARD_HTTP_PATHS.move,
      method: 'POST',
      body: { brandId, ...move },
      schema: liveBoardMoveResponseSchema,
    }),
};

/** The Backend's refusal code (`already_launched`, `not_in_review`…) out of a failed request. */
export function refusalCodeOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const said = error.payload?.error;
  return typeof said === 'string' && /^[a-z][a-z0-9_]*$/.test(said) ? said : null;
}

/** Files one proposed Action per move. Resolves to the Action the inbox now holds. */
export function useProposeBoardMove(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (move: BoardMove) => boardApi.move(brandId, move),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inboxQueryKeys.all(brandId) }),
  });
}
