import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LiveLocaleProvider } from '@/components/live/shell/LiveLocaleProvider';
import manifest from '@/i18n/message-scopes.generated.json';
import { selectMessages } from '@/i18n/selectMessages';
import { readLiveBrandLocale } from '@/lib/live/brandLocale.server';

// The Live subtree in the brand's language (see LiveLocaleProvider): the same message scope the
// dashboard layout hands the page, read for the brand's locale instead of the account's.
const LIVE_SCOPE = 'app/[locale]/(post-auth)/dashboard/layout.tsx' as const;

export async function LiveBrandMessages({
  brandId,
  children,
}: {
  brandId: string;
  children: ReactNode;
}) {
  const locale = await readLiveBrandLocale(brandId);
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
