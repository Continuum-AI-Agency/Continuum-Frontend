import type { ReactNode } from 'react';
import { FeatureMessages } from '@/i18n/FeatureMessages';

// The shared canvas speaks the app's words for what it draws (section titles, windows, dates):
// its own message scope, so the public page carries only the keys its tree uses.
export default function LiveShareLayout({ children }: { children: ReactNode }) {
  return <FeatureMessages scope="app/[locale]/live-share/layout.tsx">{children}</FeatureMessages>;
}
