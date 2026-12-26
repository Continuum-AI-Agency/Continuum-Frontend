import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { AddedMessages } from './AddedMessages';
import { addedKeys, hasParentScope, type MessageScope } from './messageScopes';
import { selectMessages } from './selectMessages';

/** A layout's client messages, less the ones the layouts around it already sent. */
export async function FeatureMessages({
  scope,
  children,
}: {
  scope: MessageScope;
  children: ReactNode;
}) {
  const [locale, catalog] = await Promise.all([getLocale(), getMessages()]);
  const messages = selectMessages(catalog, addedKeys(scope));
  if (hasParentScope(scope))
    return (
      <AddedMessages locale={locale} messages={messages}>
        {children}
      </AddedMessages>
    );
  return (
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
