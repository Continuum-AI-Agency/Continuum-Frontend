'use client';

// TH #12: a brand can bar model providers that may train on customer content
// (`brand_profiles.training_providers_barred`, @continuum/contracts training-policy). The Backend
// refuses those models whatever the canvas sends; this only keeps the pickers from offering them.
//
// An unreadable flag reads as "not barred" here on purpose: the picker is not the guard, and
// hiding models from every brand because one read failed would be a worse outage than offering
// a model the Backend then refuses by name.

import { modelMayTrainOnInput } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';

import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export async function fetchTrainingProvidersBarred(brandId: string): Promise<boolean> {
  const { data, error } = await createSupabaseBrowserClient()
    .schema('brand_profiles')
    .from('brand_profiles')
    .select('training_providers_barred')
    .eq('id', brandId)
    .maybeSingle();
  if (error || !data) return false;
  return (data as { training_providers_barred?: unknown }).training_providers_barred === true;
}

export function useTrainingProvidersBarred(brandId: string | null | undefined): boolean {
  const { data } = useQuery({
    queryKey: ['brand-training-providers-barred', brandId],
    queryFn: () => fetchTrainingProvidersBarred(brandId as string),
    enabled: Boolean(brandId),
    staleTime: 5 * 60_000,
  });
  return data === true;
}

export const BARRED_MODEL_NOTE = 'Turned off for this brand';

/**
 * The options a barred brand may see. A node that already holds a barred model keeps it listed,
 * unselectable, so the picker still says what the node runs and lets the person switch away.
 */
export function optionsForBrand<T extends { model: string; selectable: boolean; note?: string }>(
  options: readonly T[],
  barred: boolean,
  current?: unknown,
): T[] {
  if (!barred) return [...options];
  return options.flatMap((option) => {
    if (!modelMayTrainOnInput(option.model)) return [option];
    return option.model === current
      ? [{ ...option, selectable: false, note: BARRED_MODEL_NOTE }]
      : [];
  });
}
