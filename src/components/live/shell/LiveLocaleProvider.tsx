'use client';

// Live speaks the BRAND's language, not the reader's (owner decision 2026-12-07): an English
// account on a Spanish brand reads a Spanish canvas — header, chat, every card's copy hook, dates
// and numbers. The Live route reads the brand's language on the server and wraps the Live subtree
// in this provider with that locale and its messages, so every useLocale()/useTranslations() under
// it follows the brand; the app chrome around it (navigation, toasts) keeps the account language.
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
