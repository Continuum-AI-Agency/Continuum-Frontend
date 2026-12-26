import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { type ReactNode, Suspense } from 'react';
import { AccountNavPill } from '@/components/settings/shell/AccountNavPill';
import { BrandNavPill } from '@/components/settings/shell/BrandNavPill';
import { SettingsFrame } from '@/components/settings/shell/SettingsFrame';
import { SettingsFrameSkeleton } from '@/components/settings/shell/SettingsSkeletons';
import { FeatureMessages } from '@/i18n/FeatureMessages';
import { getSettingsContext, getSetupProgress } from '@/lib/settings/context.server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings');
  return { title: t('metadataTitle') };
}

// The frame (nav, brand and account pills) renders once and stays mounted while sections change:
// a section switch fetches only that section's page. Everything that reads the session sits
// inside Suspense, so the route's static shell paints immediately.
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/settings/layout.tsx">
      <Suspense fallback={<SettingsFrameSkeleton />}>
        <SettingsFrameWithContext>{children}</SettingsFrameWithContext>
      </Suspense>
    </FeatureMessages>
  );
}

async function SettingsFrameWithContext({ children }: { children: ReactNode }) {
  const { brand, user, email } = await getSettingsContext();
  return (
    <SettingsFrame
      userId={user?.id ?? null}
      brandId={brand?.id ?? null}
      brandPill={brand ? <BrandNavPill name={brand.name} logoUrl={brand.logoUrl} /> : null}
      accountPill={<AccountNavPill email={email} />}
      // Not awaited: the nav paints now and the Setup badge fills in when this resolves.
      setupProgress={getSetupProgress().catch(() => null)}
    >
      {children}
    </SettingsFrame>
  );
}