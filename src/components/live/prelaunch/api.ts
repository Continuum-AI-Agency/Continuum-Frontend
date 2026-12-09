'use client';

// Pre-launch — the review over the Backend's POST /api/live/prelaunch. The verdict is a read: it
// is re-run whenever the target changes and never cached past the screen that asked for it, so an
// approval always rests on a review of what it is about to approve.

import {
  LIVE_PRELAUNCH_PATH,
  type PrelaunchResult,
  type PrelaunchTarget,
  prelaunchResultSchema,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api/http';

export const prelaunchApi = {
  run: (brandId: string, target: PrelaunchTarget) =>
    request<PrelaunchResult>({
      path: LIVE_PRELAUNCH_PATH,
      method: 'POST',
      body: { brandId, target },
      schema: prelaunchResultSchema,
    }),
};

export const prelaunchQueryKey = (brandId: string, target: PrelaunchTarget | null) =>
  ['live', 'prelaunch', brandId, target === null ? null : JSON.stringify(target)] as const;

export function usePrelaunchReview(brandId: string, target: PrelaunchTarget | null) {
  return useQuery({
    queryKey: prelaunchQueryKey(brandId, target),
    queryFn: () => {
      if (target === null) throw new Error('no target to review');
      return prelaunchApi.run(brandId, target);
    },
    enabled: target !== null,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}
