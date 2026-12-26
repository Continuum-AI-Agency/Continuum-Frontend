import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { type ReactNode, Suspense } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';
import {
  canAccessAutomations,
  resolveAutomationDeploymentEnvironment,
} from '@/lib/automations/access';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import AutomationsLoading from './loading';

async function AutomationsGate({ children }: { children: ReactNode }) {
  const { user } = await getActiveBrandContext();
  const environment = resolveAutomationDeploymentEnvironment({
    nodeEnv: process.env.NODE_ENV,
    vercelEnv: process.env.VERCEL_ENV,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  });

  if (!canAccessAutomations({ isAdmin: isAdminUser(user), environment })) {
    redirect('/dashboard');
  }

  return children;
}

// The gate waits on the session, so it sits inside the boundary: the section's frame paints on
// click, and nothing below renders until access is known.
export default function AutomationsLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/automations/layout.tsx">
      <Suspense fallback={<AutomationsLoading />}>
        <AutomationsGate>{children}</AutomationsGate>
      </Suspense>
    </FeatureMessages>
  );
}

export async function generateMetadata() {
  const t = await getTranslations('automations');
  return { title: t('automations_ad1fb9e') };
}
