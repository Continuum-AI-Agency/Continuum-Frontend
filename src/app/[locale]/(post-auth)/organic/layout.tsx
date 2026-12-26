import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

export const metadata: Metadata = {
  title: 'Organic | Continuum AI',
};

export default function OrganicLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/organic/layout.tsx">
      {children}
    </FeatureMessages>
  );
}
