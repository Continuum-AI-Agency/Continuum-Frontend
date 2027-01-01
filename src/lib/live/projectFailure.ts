// Why a project call failed, in the workspace's own terms. Kept out of projects.ts: it reads with
// contracts' creative-workspace module, which only the cards that show a refusal load.

import { type CreativeWorkspaceError, creativeWorkspaceErrorFrom } from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';

/**
 * Why a project call failed, in the workspace's own terms (credits, plan, access, stale…). A Live
 * refusal (`canvas_not_found`, `not_deployed`, `canvas_room_limit`…) keeps its code as `live`.
 */
export type LiveProjectFailure = CreativeWorkspaceError & { live: string | null };

export function liveProjectFailureOf(error: unknown): LiveProjectFailure {
  if (error instanceof ApiError) {
    const payload = error.payload as Record<string, unknown> | undefined;
    const typed = creativeWorkspaceErrorFrom(error.status, payload);
    const live =
      typeof payload?.error === 'string' && payload.error !== typed.error ? payload.error : null;
    return { ...typed, live };
  }
  return { ...creativeWorkspaceErrorFrom(0, null), live: null };
}
