'use client';

import { type AbstractIntlMessages, NextIntlClientProvider, useMessages } from 'next-intl';
import { type ReactNode, useMemo } from 'react';
import type { UiLocale } from './config';
import { mergeMessages } from './selectMessages';

/** Adds a nested layout's own messages to the ones the layouts above it already sent. */
export function AddedMessages({
  locale,
  messages,
  children,
}: {
  locale: UiLocale;
  messages: AbstractIntlMessages;
  children: ReactNode;
}) {
  const parent = useMessages();
  const merged = useMemo(() => mergeMessages(parent, messages), [parent, messages]);
  return (
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={merged}>
      {children}
    </NextIntlClientProvider>
  );
}
