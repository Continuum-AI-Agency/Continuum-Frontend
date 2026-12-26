import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

// Jaina's own page: one Jaina for paid and organic (2026-12-20).

export const metadata: Metadata = {
  title: 'Jaina | Continuum AI',
};

export default function JainaLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/jaina/layout.tsx">{children}</FeatureMessages>
  );
}
