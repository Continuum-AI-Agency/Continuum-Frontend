import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import manifest from '@/i18n/message-scopes.generated.json';
import { selectMessages } from '@/i18n/selectMessages';
import { readBrandLocale } from '@/lib/live/readerLocale.server';

// The old Inicio in the brand's language (owner, 2026-12-30): every text on it follows the
// brand's content_language, whoever reads, as a Live canvas does. The page's messages are swapped
// for the same dashboard scope read in the brand's language; a brand already in the page's
// language sends nothing again. The sidebar and the header stay in the reader's language.
const DASHBOARD_SCOPE = 'app/[locale]/(post-auth)/dashboard/layout.tsx' as const;

export async function BrandLanguageMessages({
  brandId,
  children,
}: {
  brandId: string;
  children: ReactNode;
}) {
  const [pageLocale, brandLocale] = await Promise.all([getLocale(), readBrandLocale(brandId)]);
  if (brandLocale === pageLocale) return children;
  const catalog = await getMessages({ locale: brandLocale });
  return (
    <NextIntlClientProvider
      locale={brandLocale}
      timeZone="UTC"
      messages={selectMessages(catalog, manifest.scopes[DASHBOARD_SCOPE])}
    >
      {children}
    </NextIntlClientProvider>
  );
}
