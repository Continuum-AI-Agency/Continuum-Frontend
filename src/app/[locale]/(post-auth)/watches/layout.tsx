import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

// Watches are a brand admin's own (plan 079), so this route carries none of the production
// app-admin gate the legacy Automations tools sit behind: the Backend's owner check decides.

export default function WatchesLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/watches/layout.tsx">{children}</FeatureMessages>
  );
}

export async function generateMetadata() {
  const t = await getTranslations('automations');
  return { title: t('watch_page_title') };
}
