'use client';

// The real data source behind the organic publish-target picker: the same
// brand-integration summary the planner and the ad-account selector read, so the
// picker can never offer an account its surface would reject. Injected as a
// prop so a test can substitute a pure stub without a process-wide module mock.

import { useMemo } from 'react';
import { useBrandIntegrations } from '@/hooks/useBrandIntegrations';
import {
  deriveOrganicPublishAccountOptions,
  type OrganicPublishAccountOption,
} from '@/lib/organic/platformAccountOptions';
import type { PickerSourceState } from './pickerSource';

export function useOrganicPublishAccountSource(
  brandId: string | undefined,
): PickerSourceState<OrganicPublishAccountOption> {
  const { integrations, isLoading, isError } = useBrandIntegrations(brandId);
  const items = useMemo(() => deriveOrganicPublishAccountOptions(integrations), [integrations]);
  return { items, isLoading, isError };
}
