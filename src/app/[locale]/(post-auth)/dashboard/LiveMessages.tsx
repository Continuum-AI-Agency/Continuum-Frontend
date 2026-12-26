import { getLocale, getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import manifest from '@/i18n/message-scopes.generated.json';
import { selectMessages } from '@/i18n/selectMessages';
import { readLiveCanvasLocale, readLiveReaderLocale } from '@/lib/live/readerLocale.server';
import { LivePageMessages } from './LivePageMessages';

// The Live subtree in its two languages (lib/live/readerLocale.server.ts, owner decision
// 2026-12-16): the chrome in the reader's Live language, the canvas in the brand's — each with the
// same message scope the dashboard layout hands the page, read for that locale. A language the
// page is already in is not sent again.
const LIVE_SCOPE = 'app/[locale]/(post-auth)/dashboard/layout.tsx' as const;

export async function LiveMessages({ children }: { children: ReactNode }) {
  const [pageLocale, locale, canvasLocale] = await Promise.all([
    getLocale(),
    readLiveReaderLocale(),
    readLiveCanvasLocale(),
  ]);
  const missing = [...new Set([locale, canvasLocale])].filter((of) => of !== pageLocale);
  const messages = Object.fromEntries(
    await Promise.all(
      missing.map(
        async (of) =>
          [
            of,
            selectMessages(await getMessages({ locale: of }), manifest.scopes[LIVE_SCOPE]),
          ] as const,
      ),
    ),
  );
  return (
    <LivePageMessages locale={locale} canvasLocale={canvasLocale} messages={messages}>
      {children}
    </LivePageMessages>
  );
}
