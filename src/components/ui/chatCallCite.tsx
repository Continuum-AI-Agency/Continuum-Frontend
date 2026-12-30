'use client';

// A call's minute cited in a chat answer — `[min 22:02](call:<id>#1322)` (chat-format.ts) — drawn
// inline in its sentence: a link to the call in the Library at that minute, which a plain click
// opens beside the chat instead (the transcript at that line). An inline link, not a button, so the
// sentence never breaks between the minute and its full stop. The Live chat provides the opener
// (CallCiteProvider); anywhere else the minute reads as plain text. The cited minute whose
// transcript is open is marked, as the approved L6 draws it.

import { callLibraryHref, parseChatCallCite } from '@continuum/contracts';
import { createContext, useContext } from 'react';
import { cn } from '@/lib/utils';

export type ChatCallCiteTarget = { callId: string; atSeconds: number | null };

export type ChatCallCiteOpener = {
  open: (target: ChatCallCiteTarget) => void;
  /** The cite whose transcript is open now. */
  active: ChatCallCiteTarget | null;
};

export const ChatCallCiteContext = createContext<ChatCallCiteOpener | null>(null);

export function ChatCallCite({ label, href }: { label: string; href: string }) {
  const opener = useContext(ChatCallCiteContext);
  const cite = parseChatCallCite(href);
  if (!cite || !opener) {
    return (
      <span className="whitespace-nowrap font-medium text-primary" data-chat-cite="">
        {label}
      </span>
    );
  }
  const active =
    opener.active?.callId === cite.callId && opener.active.atSeconds === cite.atSeconds;
  return (
    <a
      href={callLibraryHref(cite.callId, cite.atSeconds)}
      className={cn(
        'whitespace-nowrap rounded-[4px] font-medium text-primary no-underline underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-primary',
        // The same warm highlight as the transcript's lit line (Live tokens: the cite lives in Live).
        active &&
          'bg-[color-mix(in_oklab,var(--live-chrome-warn)_26%,transparent)] px-1 text-[var(--live-chrome-ink)] hover:no-underline',
      )}
      aria-current={active ? 'true' : undefined}
      data-chat-cite=""
      onClick={(event) => {
        // A new tab or window (a modifier, a middle click) still goes to the Library.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
          return;
        event.preventDefault();
        opener.open(cite);
      }}
    >
      {label}
    </a>
  );
}
