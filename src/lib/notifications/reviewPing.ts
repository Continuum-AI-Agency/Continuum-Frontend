// Client helpers for the review-ping API: member targets for the picker and the ping
// submission, plus the pure self-exclusion filter.

import {
  LIBRARY_API,
  type LibraryPingTarget,
  libraryApiPath,
  libraryPingTargetsResponseSchema,
  type ReviewPingRequest,
  type ReviewPingResponse,
  reviewPingResponseSchema,
} from '@continuum/contracts';
import type { z } from 'zod';
import { http } from '@/lib/api/http';

export type ReviewPingTarget = LibraryPingTarget;

export function selectablePingTargets(
  members: ReviewPingTarget[],
  selfUserId: string | null,
): ReviewPingTarget[] {
  return members.filter((member) => member.id !== selfUserId);
}

export async function fetchReviewPingTargets(brandId: string): Promise<ReviewPingTarget[]> {
  const { members } = await http.request<z.infer<typeof libraryPingTargetsResponseSchema>>({
    path: libraryApiPath(LIBRARY_API.ping, { brandId }),
    schema: libraryPingTargetsResponseSchema,
  });
  return members;
}

export function sendReviewPing(request: ReviewPingRequest): Promise<ReviewPingResponse> {
  return http.request<z.infer<typeof reviewPingResponseSchema>>({
    path: LIBRARY_API.ping,
    method: 'POST',
    body: request,
    schema: reviewPingResponseSchema,
  });
}
