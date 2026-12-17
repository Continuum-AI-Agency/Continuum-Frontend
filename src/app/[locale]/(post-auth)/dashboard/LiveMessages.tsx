import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LiveLocaleProvider } from '@/components/live/shell/LiveLocaleProvider';
import manifest from '@/i18n/message-scopes.generated.json';
import { selectMessages } from '@/i18n/selectMessages';
import { readLiveCanvasLocale, readLiveReaderLocale } from '@/lib/live/readerLocale.server';

// The Live subtree in its two languages (lib/live/readerLocale.server.ts, owner decision
// 2026-12-16): the chrome in the reader's Live language, the canvas in the brand's — each with the
// same message scope the dashboard layout hands the page, read for that locale.
const LIVE_SCOPE = 'app/[locale]/(post-auth)/dashboard/layout.tsx' as const;

export async function LiveMessages({ children }: { children: ReactNode }) {
  const [locale, canvasLocale] = await Promise.all([
    readLiveReaderLocale(),
    readLiveCanvasLocale(),
  ]);
  const scoped = async (of: typeof locale) =>
    selectMessages(await getMessages({ locale: of }), manifest.scopes[LIVE_SCOPE]);
  const messages = await scoped(locale);
  const canvasMessages = canvasLocale === locale ? messages : await scoped(canvasLocale);
  return (
    <LiveLocaleProvider
      locale={locale}
      messages={messages}
      canvas={{ locale: canvasLocale, messages: canvasMessages }}
    >
      {children}
    </LiveLocaleProvider>
  );
}
