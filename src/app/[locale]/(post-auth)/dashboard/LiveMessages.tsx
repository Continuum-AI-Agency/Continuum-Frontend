import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LiveLocaleProvider } from '@/components/live/shell/LiveLocaleProvider';
import manifest from '@/i18n/message-scopes.generated.json';
import { selectMessages } from '@/i18n/selectMessages';
import { readLiveReaderLocale } from '@/lib/live/readerLocale.server';

// The Live subtree in the reader's Live language (lib/live/liveLocale.ts): the same message scope
// the dashboard layout hands the page, read for that locale.
const LIVE_SCOPE = 'app/[locale]/(post-auth)/dashboard/layout.tsx' as const;

export async function LiveMessages({ children }: { children: ReactNode }) {
  const locale = await readLiveReaderLocale();
  const messages = await getMessages({ locale });
  return (
    <LiveLocaleProvider
      locale={locale}
      messages={selectMessages(messages, manifest.scopes[LIVE_SCOPE])}
    >
      {children}
    </LiveLocaleProvider>
  );
}
