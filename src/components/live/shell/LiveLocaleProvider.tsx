'use client';

// A Live page speaks two languages (owner decision 2026-12-16):
// - the chrome — the header, its menus, the chat, the sheets — in the reader's Live language
//   (lib/live/liveLocale.ts: their choice in the profile menu's Language, or their account's), as
//   the rest of the app does;
// - the canvas — every board and everything drawn on it — in the brand account's language,
//   whoever reads it (`canvas`), the language the Backend writes and serves its modules in.
// The Live route reads both on the server; this provider wraps the Live subtree in the chrome's
// locale and messages, and LiveCanvasLanguage wraps the canvas in the brand's, so every
// useLocale()/useTranslations() under each follows its own.
//
// While it is mounted it also registers the reader's language for the Live HTTP calls
// (src/lib/live/requestLocale.ts), for what a route answers itself (the chat, an error); the
// Backend never writes or serves a module in it. Registered during render, in the browser only,
// so the first queries the subtree starts already carry it.

import type { LiveLocale } from '@continuum/contracts';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { createContext, type ReactNode, useContext, useEffect } from 'react';
import { setLiveRequestLocale } from '@/lib/live/requestLocale';

type CanvasLanguage = { locale: LiveLocale; messages: AbstractIntlMessages };

/** The canvas's language; null outside a LiveLocaleProvider (the canvas then reads as the page). */
const LiveCanvasLanguageContext = createContext<CanvasLanguage | null>(null);

export function LiveLocaleProvider({
  locale,
  messages,
  canvas,
  children,
}: {
  locale: LiveLocale;
  messages: AbstractIntlMessages;
  /** The brand's language and its messages; absent, the canvas reads as the chrome. */
  canvas?: CanvasLanguage;
  children: ReactNode;
}) {
  if (typeof window !== 'undefined') setLiveRequestLocale(locale);
  useEffect(() => {
    setLiveRequestLocale(locale);
    return () => setLiveRequestLocale(null);
  }, [locale]);
  return (
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
      <LiveCanvasLanguageContext.Provider value={canvas ?? { locale, messages }}>
        {children}
      </LiveCanvasLanguageContext.Provider>
    </NextIntlClientProvider>
  );
}

/** The brand's canvas language (the page's, outside a LiveLocaleProvider). */
export function useLiveCanvasLocale(fallback: LiveLocale): LiveLocale {
  return useContext(LiveCanvasLanguageContext)?.locale ?? fallback;
}

/**
 * The canvas, in the brand's language: what is drawn on it (titles, labels, badges, empty and
 * error states, numbers) reads the same to every reader, whatever their page's language.
 */
export function LiveCanvasLanguage({ children }: { children: ReactNode }) {
  const canvas = useContext(LiveCanvasLanguageContext);
  if (!canvas) return children;
  return (
    <NextIntlClientProvider locale={canvas.locale} timeZone="UTC" messages={canvas.messages}>
      {children}
    </NextIntlClientProvider>
  );
}
