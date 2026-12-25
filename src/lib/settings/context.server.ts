import 'server-only';

import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { deriveDashboardSetup, hasAnyAccount } from '@/components/dashboard/first-run/setupState';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { fetchBrandBook } from '@/lib/brands/brandBook';
import { hasReadableAccount } from '@/lib/home/brandSignals';
import { fetchBrandIntegrationSummary } from '@/lib/integrations/brandProfile';
import { fetchUserIntegrationSummary } from '@/lib/integrations/userIntegrations';
import { type SettingsAccess, settingsAccessForRole } from './access';

export type SettingsBrand = { id: string; name: string; logoUrl: string | null };

export type SettingsContext = Awaited<ReturnType<typeof getActiveBrandContext>> & {
  brand: SettingsBrand | null;
  access: SettingsAccess;
  email: string;
};

/** The active brand, the member's access to it and the signed-in user, once per request. */
export const getSettingsContext = cache(async (): Promise<SettingsContext> => {
  const [context, t] = await Promise.all([getActiveBrandContext(), getTranslations('settings')]);
  const { activeBrandId, brandSummaries, permissions, user } = context;
  const summary = activeBrandId ? brandSummaries.find((b) => b.id === activeBrandId) : undefined;
  const role = activeBrandId
    ? (permissions.find((p) => p.brand_profile_id === activeBrandId)?.role ?? null)
    : null;
  return {
    ...context,
    brand: activeBrandId
      ? {
          id: activeBrandId,
          name: summary?.name ?? t('m_8b8c5b2bb7'),
          logoUrl: summary?.logoUrl ?? null,
        }
      : null,
    access: settingsAccessForRole(role),
    email: user?.email ?? '',
  };
});

export type SetupProgress = { completed: number; total: number; complete: boolean };

/**
 * The tracked first-run steps (connect, assign, brand book) for the active brand, from the same
 * signals and model the dashboard's setup checklist uses. All three reads are React-cache()d.
 */
export const getSetupProgress = cache(async (): Promise<SetupProgress | null> => {
  const { brand, user } = await getSettingsContext();
  if (!brand) return null;
  const [brandIntegrations, userIntegrations, brandBook] = await Promise.all([
    fetchBrandIntegrationSummary(brand.id),
    user ? fetchUserIntegrationSummary(user.id) : Promise.resolve(null),
    fetchBrandBook(brand.id),
  ]);
  const setup = deriveDashboardSetup({
    hasConnectedProviders: hasAnyAccount(userIntegrations),
    hasAssignedAccounts: hasReadableAccount(brandIntegrations),
    brandBook,
  });
  return { completed: setup.completedCount, total: setup.trackedCount, complete: setup.isComplete };
});
