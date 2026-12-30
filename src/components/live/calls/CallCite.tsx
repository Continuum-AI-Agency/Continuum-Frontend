'use client';

// What a «min 22:02» link in a chat answer opens: the call's transcript beside the chat (L6, L6b).
// The chat's answers sit inside this provider; the sheet is a chunk of its own, loaded on the first
// cite opened (it opens once loaded), so an answer that cites nothing costs the Live page nothing.

import { useLocale } from 'next-intl';
import { type ReactNode, Suspense, useMemo, useState } from 'react';
import { ChatCallCiteContext, type ChatCallCiteTarget } from '@/components/ui/chatCallCite';
import { lazyPart } from '../now/lazyPart';
import type { CallTranscriptSheetProps } from './CallTranscriptSheet';

const SheetPart = lazyPart<CallTranscriptSheetProps>('CallTranscriptSheet', () =>
  import('./CallTranscriptSheet').then((loaded) => loaded.CallTranscriptSheet),
);

export function CallCiteProvider({ brandId, children }: { brandId: string; children: ReactNode }) {
  const lang = useLocale() === 'en' ? 'en' : 'es';
  const [active, setActive] = useState<ChatCallCiteTarget | null>(null);
  // The sheet's chunk loads first, then the sheet opens drawn (lazyPart parts never suspend once
  // loaded); a cite clicked again while it loads opens the latest.
  const value = useMemo(
    () => ({
      open: (target: ChatCallCiteTarget) => {
        if (SheetPart.loaded()) setActive(target);
        else void SheetPart.preload().then(() => setActive(target));
      },
      active,
    }),
    [active],
  );
  return (
    <ChatCallCiteContext.Provider value={value}>
      {children}
      {active ? (
        <Suspense fallback={null}>
          <SheetPart.Component
            key={`${active.callId}#${active.atSeconds ?? ''}`}
            brandId={brandId}
            callId={active.callId}
            atSeconds={active.atSeconds}
            lang={lang}
            onClose={() => setActive(null)}
          />
        </Suspense>
      ) : null}
    </ChatCallCiteContext.Provider>
  );
}
