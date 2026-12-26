import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

export const metadata: Metadata = {
  title: 'AI Studio | Continuum AI',
};

export default function AIStudioLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/ai-studio/layout.tsx">
      {children}
    </FeatureMessages>
  );
}
