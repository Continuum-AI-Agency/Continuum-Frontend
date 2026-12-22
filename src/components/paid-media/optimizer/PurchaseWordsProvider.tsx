'use client';

// Names a Meta purchase the way the brand does ("Tours programados") in everything under it. The
// brand says so once, in its Live context; a brand that never did, or whose context cannot be read,
// keeps the platform's word. The messages are rewritten for the subtree and the board's sentences
// read the same words (contracts purchaseWords.ts). The key remounts the subtree when the words
// arrive, so a sentence computed with the platform's word is not left behind.

import { type PurchaseWords, purchaseWordsFromFacts, setPurchaseCopyWords } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { NextIntlClientProvider, useLocale, useMessages, useTimeZone } from 'next-intl';
import { type ReactNode, useEffect, useMemo } from 'react';
import { contextApi } from '@/components/live/context/api';
import { messagesWithPurchaseWords } from '@/lib/paid-media/purchaseWords';

const STALE_MS = 10 * 60_000;

function usePurchaseWords(brandId: string): PurchaseWords | null {
  const { data } = useQuery({
    queryKey: ['live', brandId, 'context', 'purchase-words'],
    queryFn: async () => purchaseWordsFromFacts((await contextApi.facts(brandId, 'all')).facts),
    enabled: brandId.length > 0,
    staleTime: STALE_MS,
    // A brand without Live answers 403: its purchases are purchases, and asking again is noise.
    retry: false,
  });
  return data ?? null;
}

export function PurchaseWordsProvider({
  brandId,
  children,
}: {
  brandId: string;
  children: ReactNode;
}) {
  return <PurchaseWordsScope words={usePurchaseWords(brandId)}>{children}</PurchaseWordsScope>;
}

export function PurchaseWordsScope({
  words,
  children,
}: {
  words: PurchaseWords | null;
  children: ReactNode;
}) {
  const locale = useLocale();
  const timeZone = useTimeZone();
  const messages = useMessages();
  // Registered during render, in the browser only, so the first sentences already read it.
  if (typeof window !== 'undefined') setPurchaseCopyWords(words);
  useEffect(() => {
    setPurchaseCopyWords(words);
    return () => setPurchaseCopyWords(null);
  }, [words]);
  const named = useMemo(
    () => (words ? messagesWithPurchaseWords(messages, words, locale) : messages),
    [messages, words, locale],
  );
  return (
    <NextIntlClientProvider
      key={words?.many ?? 'platform'}
      locale={locale}
      messages={named}
      timeZone={timeZone}
    >
      {children}
    </NextIntlClientProvider>
  );
}
