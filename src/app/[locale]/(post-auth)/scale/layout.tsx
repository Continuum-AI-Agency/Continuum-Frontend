import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

export async function generateMetadata(): Promise<Metadata> {
  const uiText = await getTranslations('scale');
  return { title: uiText('scaleMetadataTitle') };
}

export default function ScaleLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/scale/layout.tsx">{children}</FeatureMessages>
  );
}
