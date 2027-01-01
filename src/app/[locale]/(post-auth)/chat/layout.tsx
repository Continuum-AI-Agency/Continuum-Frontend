import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

// The chat's own page: one chat for paid and organic (2026-12-20; «Chat» since 2026-12-31).

export const metadata: Metadata = {
  title: 'Chat | Continuum AI',
};

export default function ChatLayout({ children }: { children: ReactNode }) {
  return (
    <FeatureMessages scope="app/[locale]/(post-auth)/chat/layout.tsx">{children}</FeatureMessages>
  );
}
