'use client';

// Live speaks the reader's Live language (lib/live/liveLocale.ts, owner decision 2026-12-11):
// English unless they chose Spanish with the header's toggle or as their account language. The
// Live route reads it on the server and wraps the Live subtree in this provider with that locale
// and its messages, so every useLocale()/useTranslations() under it follows.
//
// While it is mounted it also registers the language for the Live HTTP calls
// (src/lib/live/requestLocale.ts), so the Backend writes titles and reads in it too. Registered
// during render, in the browser only, so the first queries the subtree starts already carry it.

import type { LiveLocale } from '@continuum/contracts';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useEffect } from 'react';
import { setLiveRequestLocale } from '@/lib/live/requestLocale';

export function LiveLocaleProvider({
  locale,
  messages,
  children,
}: {
  locale: LiveLocale;
  messages: AbstractIntlMessages;
  children: ReactNode;
}) {
  if (typeof window !== 'undefined') setLiveRequestLocale(locale);
  useEffect(() => {
    setLiveRequestLocale(locale);
    return () => setLiveRequestLocale(null);
  }, [locale]);
  return (
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
