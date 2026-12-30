'use client';

// Jaina's own page (/jaina): one Jaina for paid and organic (owner, 2026-12-20). The conversation
// is Live's chat box (`LiveChat`, surface "page": no canvas, no receipt) on the one facade stream;
// beside it, every conversation on the brand from both runtimes, labelled by topic. Before the
// first question the page says what Jaina can do with the plans the brand has (`JainaSkills`).
// The organic runtime's cards (a content plan, a post, an approval) are drawn through the chat's
// card slot by a chunk loaded only when an answer carries one.
//
// The thread rides in the URL (`?sessionId=`), so a reload, a toast's "View" and an old
// /scale?tab=jaina or /organic?tab=agent link (redirected here) all reopen it. A question written
// by a link (`?prompt=`, an "Ask Jaina" chip) waits in the composer for the person to send it.

import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useState } from 'react';
import { MessagesSquare } from '@/components/icons';
import { LivePauseProvider, useBrandPause } from '@/components/live/ahora/paused';
import { LiveChat, type OrganicCardsSlotProps } from '@/components/live/composer/LiveChat';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import '@/components/live/tokens.generated.css';
import { useJainaPageCopy } from './copy';
import { type JainaPlans, JainaSkills } from './JainaSkills';
import { JainaThreadList, jainaThreadsKey } from './JainaThreadList';

const JainaOrganicCards = lazy(() => import('./JainaOrganicCards'));

const renderOrganicCards = (props: OrganicCardsSlotProps) => (
  <Suspense fallback={null}>
    <JainaOrganicCards {...props} />
  </Suspense>
);

const newThreadId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `jaina-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export type JainaPageProps = {
  brandId: string;
  brandName: string;
  userId: string | null;
  plans: JainaPlans;
  /** The thread a link or a reload names. */
  sessionId: string | null;
  /** A question a link wrote, left in the composer. */
  prompt: string | null;
  /** The paid account a link named (a paid conversation's own). */
  adAccountId: string | null;
};

export function JainaPage({
  brandId,
  brandName,
  userId,
  plans,
  sessionId,
  prompt,
  adAccountId,
}: JainaPageProps) {
  const copy = useJainaPageCopy();
  const queryClient = useQueryClient();
  const pause = useBrandPause(brandId);
  const [requested, setRequested] = useState<string | null>(sessionId);
  const [current, setCurrent] = useState<string | null>(sessionId);
  const [draft] = useState(() => (prompt ? { id: 'link', text: prompt } : null));
  const [threadsOpen, setThreadsOpen] = useState(false);

  const onSessionChange = useCallback((id: string) => {
    setCurrent(id);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('sessionId') === id && !url.searchParams.has('prompt')) return;
      url.searchParams.set('sessionId', id);
      for (const spent of ['prompt', 'new', 'platform']) url.searchParams.delete(spent);
      window.history.replaceState(window.history.state, '', url);
    } catch {
      // A URL that cannot be written only loses the reload; the conversation goes on.
    }
  }, []);

  const pick = useCallback(
    (threadId: string) => {
      setThreadsOpen(false);
      if (threadId === current) return;
      if (threadId !== requested) {
        setRequested(threadId);
        return;
      }
      // The same thread asked for again after "Empezar de cero": ask for it anew.
      setRequested(null);
      window.setTimeout(() => setRequested(threadId), 0);
    },
    [current, requested],
  );

  const startNew = useCallback(() => {
    setThreadsOpen(false);
    setRequested(newThreadId());
  }, []);

  const refreshThreads = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: jainaThreadsKey(brandId) });
  }, [brandId, queryClient]);

  return (
    <div
      className="relative flex h-[var(--app-content-h)] min-h-[var(--workspace-min-height)] w-full min-w-0 overflow-hidden"
      data-testid="jaina-page"
    >
      <JainaThreadList
        brandId={brandId}
        activeId={current}
        onPick={pick}
        onNew={startNew}
        className={cn(
          'w-72 shrink-0 border-r border-border bg-background',
          threadsOpen
            ? 'absolute inset-y-0 left-0 z-20 flex shadow-lg md:static md:shadow-none'
            : 'hidden md:flex',
        )}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3 md:hidden">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => setThreadsOpen((open) => !open)}
            aria-expanded={threadsOpen}
            data-testid="jaina-threads-toggle"
          >
            <MessagesSquare className="size-3.5" aria-hidden="true" />
            {threadsOpen ? copy.hideThreads : copy.showThreads}
          </Button>
        </div>
        {/* Paused for non-payment (S5): Jaina's chat says so here as on Live. */}
        <LivePauseProvider value={pause}>
          <LiveChat
            brandId={brandId}
            brandName={brandName}
            userId={userId}
            adAccountId={adAccountId}
            sessionId={requested}
            draft={draft}
            onSessionChange={onSessionChange}
            onAnswered={refreshThreads}
            surface="page"
            renderOrganicCards={renderOrganicCards}
            emptyState={<JainaSkills plans={plans} />}
            className="mx-auto w-full max-w-3xl flex-1"
          />
        </LivePauseProvider>
      </main>
    </div>
  );
}
