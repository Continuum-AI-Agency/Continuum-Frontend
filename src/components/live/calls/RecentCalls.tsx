'use client';

// The brand's recent calls, newest first — including the ones the Continuum team imported from
// Granola. A call imported by someone who is not on the brand's team has its reading but no canvas
// yet: a brand operator builds it here, once (the Backend refuses anyone below operator). Every
// call of the brand, with its search and retention, is the Library's «Llamadas» (the link).

import { callLibraryHref, type LiveCall } from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { buildCallSession } from '../granola/api';
import { callsQueryKeys, useCalls } from './api';
import { useCallsCopy, useCallsLocale } from './copy';

export type RecentCallsProps = {
  brandId: string;
  onOpenSession?: (canvasId: string) => void;
  /** Tests pass their own; the page uses the Backend. */
  build?: typeof buildCallSession;
  className?: string;
};

const SHOWN = 8;

export function RecentCalls({
  brandId,
  onOpenSession,
  build = buildCallSession,
  className,
}: RecentCallsProps) {
  const copy = useCallsCopy();
  const calls = useCalls(brandId);
  const list = (calls.data?.calls ?? []).slice(0, SHOWN);
  if (list.length === 0) return null;
  return (
    <section className={cn('flex flex-col gap-2', className)} aria-labelledby="recent-calls-title">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="recent-calls-title" className="text-sm font-semibold">
          {copy.recentTitle}
        </h3>
        <Link
          href={callLibraryHref()}
          className="text-xs font-medium text-primary hover:underline"
          data-testid="recent-calls-library"
        >
          {copy.seeAllInLibrary}
        </Link>
      </div>
      <ul className="flex flex-col gap-2">
        {list.map((call) => (
          <li key={call.id}>
            <RecentCall call={call} brandId={brandId} build={build} onOpenSession={onOpenSession} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecentCall({
  call,
  brandId,
  build,
  onOpenSession,
}: {
  call: LiveCall;
  brandId: string;
  build: typeof buildCallSession;
  onOpenSession: ((canvasId: string) => void) | undefined;
}) {
  const copy = useCallsCopy();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const locale = useCallsLocale();

  const buildCanvas = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { canvasId } = await build(brandId, call.id, locale);
      onOpenSession?.(canvasId);
      void queryClient.invalidateQueries({ queryKey: callsQueryKeys.all(brandId) });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="flex flex-col gap-1.5 rounded-lg border p-3" data-testid="recent-call">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">{call.title}</p>
        {call.source === 'granola' ? <Badge variant="outline">{copy.fromGranola}</Badge> : null}
      </div>
      {call.sessionId ? (
        onOpenSession ? (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => onOpenSession(call.sessionId ?? '')}
          >
            {copy.openSession}
          </Button>
        ) : null
      ) : call.status === 'extracted' ? (
        <>
          <p className="text-xs text-muted-foreground">{copy.noCanvasYet}</p>
          <Button
            size="sm"
            className="self-start"
            disabled={busy}
            onClick={() => void buildCanvas()}
          >
            {busy ? copy.building : copy.buildCanvas}
          </Button>
        </>
      ) : null}
      {failed ? <p className="text-xs text-destructive">{copy.buildFailed}</p> : null}
    </article>
  );
}
