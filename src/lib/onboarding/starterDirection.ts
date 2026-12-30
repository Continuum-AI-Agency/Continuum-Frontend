'use client';

import {
  type OnboardingStarterRefusal,
  onboardingStarterRefusalSchema,
  type StarterDirection,
  type StarterReferences,
  starterReferencesSchema,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';

/** The first read copies the brand's Instagram pictures, which can take most of this. */
const REFERENCES_TIMEOUT_MS = 40_000;

export const starterReferencesQueryKey = (brandId: string | null) =>
  ['onboarding-starter-references', brandId] as const;

/** What the customer decided, ready to send. A skip rests on nothing that was shown. */
export type StarterDecision =
  | { direction: Extract<StarterDirection, { kind: 'skipped' }> }
  | { direction: Exclude<StarterDirection, { kind: 'skipped' }>; directionRevision: string };

/**
 * The brand's own photos to choose from. Each read asks Instagram again and hands out new signed
 * links and a new revision, so it only repeats when somebody asks for it.
 */
export function useStarterReferences(brandId: string | null, enabled = true) {
  return useQuery({
    queryKey: starterReferencesQueryKey(brandId),
    enabled: enabled && Boolean(brandId),
    queryFn: ({ signal }) =>
      http.request<StarterReferences>({
        path: `/api/onboarding/starter-kit/references?brandId=${encodeURIComponent(brandId ?? '')}`,
        schema: starterReferencesSchema,
        signal,
        cache: 'no-store',
        timeoutMs: REFERENCES_TIMEOUT_MS,
      }),
    staleTime: 10 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Why the server did not take a start, a choice or a favorite. Null for any other failure. */
export function starterRefusalCode(error: unknown): OnboardingStarterRefusal['code'] | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const code = onboardingStarterRefusalSchema.shape.code.safeParse(error.code);
  return code.success ? code.data : null;
}

/** The photos or the business changed since they were shown. Nothing was spent. */
export const isOutdatedChoice = (error: unknown) => {
  const code = starterRefusalCode(error);
  return code === 'direction_stale' || code === 'reference_unavailable';
};
