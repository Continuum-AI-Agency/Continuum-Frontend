import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

export async function generateMetadata(): Promise<Metadata> {
  const uiText = await getTranslations('organic');
  return { title: uiText('organicMetadataTitle') };
}

export default function OrganicLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/organic/layout.tsx">
      {children}
    </FeatureMessages>
  );
}
