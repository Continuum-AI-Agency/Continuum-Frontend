import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

export const metadata: Metadata = {
  title: 'Scale | Continuum AI',
};

export default function ScaleLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/scale/layout.tsx">{children}</FeatureMessages>
  );
}
