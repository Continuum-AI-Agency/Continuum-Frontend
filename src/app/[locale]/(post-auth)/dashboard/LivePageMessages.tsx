'use client';

import type { LiveLocale } from '@continuum/contracts';
import { type AbstractIntlMessages, useMessages } from 'next-intl';
import { type ReactNode, useMemo } from 'react';
import { LiveLocaleProvider } from '@/components/live/shell/LiveLocaleProvider';

/**
 * Live's chrome and canvas, each in its language. `messages` holds the languages the page is not
 * in; the page's own are the ones its layouts already sent.
 */
export function LivePageMessages({
  locale,
  canvasLocale,
  messages,
  children,
}: {
  locale: LiveLocale;
  canvasLocale: LiveLocale;
  messages: Partial<Record<LiveLocale, AbstractIntlMessages>>;
  children: ReactNode;
}) {
  const pageMessages = useMessages();
  const canvas = useMemo(
    () => ({ locale: canvasLocale, messages: messages[canvasLocale] ?? pageMessages }),
    [canvasLocale, messages, pageMessages],
  );
  return (
    <LiveLocaleProvider locale={locale} messages={messages[locale] ?? pageMessages} canvas={canvas}>
      {children}
    </LiveLocaleProvider>
  );
}
