'use client';
import type { useTranslations } from 'next-intl';
import type { UiLocale } from '@/i18n/config';

const STARTER_LABEL_KEYS = {
  Product: 'm_dd3b86d1ef',
  'Customer character': 'm_3aae608baf',
  'Visual style': 'm_bc567f33ca',
  Setting: 'm_fb449f7183',
  Promo: 'm_e0f4f87da3',
  'Brand values': 'm_0b91825e50',
  'Customer story': 'm_9785c7de73',
} as const;

import {
  type EditStarterCaption,
  type OnboardingInspirationSelection,
  type OnboardingStarterRun,
  onboardingStarterRunSchema,
  retryableStarterCreatives,
  STARTER_CREATIVE_SLOTS,
  type StarterSlotKey,
  starterProgress,
} from '@continuum/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { http } from '@/lib/api/http';
import {
  isOutdatedChoice,
  type StarterDecision,
  starterReferencesQueryKey,
} from '@/lib/onboarding/starterDirection';

/** One of the three posts of a kit. */
export type StarterCreativeSlot = (typeof STARTER_CREATIVE_SLOTS)[number];

export const starterKitQueryKey = (brandId: string | null) =>
  ['onboarding-starter-kit', brandId] as const;
export const STARTER_LABELS: Record<StarterSlotKey, string> = {
  product: 'Product',
  character: 'Customer character',
  style: 'Visual style',
  setting: 'Setting',
  creative_product: 'Promo',
  creative_brand_awareness: 'Brand values',
  creative_hybrid: 'Customer story',
};

export function starterStateLine(
  run: OnboardingStarterRun,
  t?: ReturnType<typeof useTranslations<'common'>>,
  locale: UiLocale = 'en',
) {
  if (run.status === 'prepared') return t ? t('m_330b432cf3') : 'Ready to create your first posts';
  const progress = starterProgress(run);
  const working = STARTER_CREATIVE_SLOTS.filter((key) => run.slots[key].status === 'running').map(
    (key) =>
      t
        ? t(STARTER_LABEL_KEYS[STARTER_LABELS[key] as keyof typeof STARTER_LABEL_KEYS])
        : STARTER_LABELS[key].toLowerCase(),
  );
  if (t)
    return t('m_1012945ef0', {
      ready: progress.ready,
      total: progress.total,
      state: working.length
        ? 'creating'
        : progress.active
          ? 'active'
          : progress.failed
            ? 'failed'
            : 'saved',
      working: new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(working),
      failed: progress.failed,
    });
  return `${progress.ready} of ${progress.total} ready${working.length ? ` · Creating ${working.join(' and ')}` : progress.active ? ' · Preparing your kit' : progress.failed ? ` · ${progress.failed} need attention` : ' · Saved to your library'}`;
}
export const retryableStarterSlots = (run: OnboardingStarterRun): StarterSlotKey[] =>
  retryableStarterCreatives(run);

export function prepareOnboardingStarter(brandId: string) {
  return http.request<OnboardingStarterRun>({
    path: '/api/onboarding/starter-kit',
    method: 'POST',
    body: { brandId, prepareOnly: true },
    schema: onboardingStarterRunSchema,
  });
}

/** Keeps the post the customer likes best with the brand. Null clears it. */
export function saveStarterCaption(brandId: string, input: EditStarterCaption) {
  return http.request<OnboardingStarterRun>({
    path: `/api/onboarding/starter-kit/${encodeURIComponent(brandId)}/caption`,
    method: 'PUT',
    body: input,
    schema: onboardingStarterRunSchema,
  });
}

export function saveStarterFavorite(brandId: string, slot: StarterCreativeSlot | null) {
  return http.request<OnboardingStarterRun>({
    path: `/api/onboarding/starter-kit/${encodeURIComponent(brandId)}/favorite`,
    method: 'PUT',
    body: { slot },
    schema: onboardingStarterRunSchema,
  });
}

export function useOnboardingStarter(brandId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: starterKitQueryKey(brandId),
    enabled: Boolean(brandId),
    queryFn: ({ signal }) =>
      http.request<OnboardingStarterRun | null>({
        path: `/api/onboarding/starter-kit?brandId=${encodeURIComponent(brandId ?? '')}`,
        schema: onboardingStarterRunSchema.nullable(),
        signal,
        cache: 'no-store',
      }),
    refetchInterval: (query) =>
      query.state.data && starterProgress(query.state.data).active ? 2000 : false,
    refetchOnWindowFocus: true,
  });
  const send = useCallback(
    async (
      inspiration: OnboardingInspirationSelection | null,
      decision?: StarterDecision,
      onboardingChoiceId?: string,
    ) => {
      if (!brandId) return;
      const run = await http.request<OnboardingStarterRun>({
        path: '/api/onboarding/starter-kit',
        method: 'POST',
        body: { brandId, inspiration, ...decision, onboardingChoiceId },
        schema: onboardingStarterRunSchema,
      });
      queryClient.setQueryData(starterKitQueryKey(brandId), run);
      return run;
    },
    [brandId, queryClient],
  );
  /** For screens that offer no photos: the server then picks the references itself. */
  const start = useCallback(
    (inspiration: OnboardingInspirationSelection | null) => send(inspiration),
    [send],
  );
  /**
   * Starts the posts from the customer's decision, for the business they confirmed. An outdated one
   * reads the photos again.
   */
  const startWithDirection = useCallback(
    async (
      inspiration: OnboardingInspirationSelection | null,
      decision: StarterDecision,
      onboardingChoiceId?: string,
    ) => {
      try {
        return await send(inspiration, decision, onboardingChoiceId);
      } catch (error) {
        if (isOutdatedChoice(error))
          void queryClient.invalidateQueries({ queryKey: starterReferencesQueryKey(brandId) });
        throw error;
      }
    },
    [send, brandId, queryClient],
  );
  const retry = useCallback(
    async (slots: StarterSlotKey[]) => {
      if (!brandId || !slots.length) return;
      const run = await http.request<OnboardingStarterRun>({
        path: `/api/onboarding/starter-kit/${encodeURIComponent(brandId)}/retry`,
        method: 'POST',
        body: { slots },
        schema: onboardingStarterRunSchema,
      });
      queryClient.setQueryData(starterKitQueryKey(brandId), run);
    },
    [brandId, queryClient],
  );
  return { ...query, run: query.data, start, startWithDirection, retry };
}
