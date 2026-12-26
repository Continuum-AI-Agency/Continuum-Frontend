'use client';

// Jaina's conversations on the brand, newest first: one history for both runtimes. A conversation
// from before the merge (an Organic agent session, a Jaina tab session) is listed like any other,
// labelled by its topic (what it read: ads, organic content or both), never by an agent.

import type { JainaThreadSummary } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { Plus } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchJainaThreads } from '@/lib/jaina/threads';
import { topicLabel, topicOfLegs } from '@/lib/jaina/turnParts';
import { relativeTime } from '@/lib/live/format';
import { cn } from '@/lib/utils';
import { useChatLocale } from '../live/composer/copy';
import { useJainaPageCopy } from './copy';

export const jainaThreadsKey = (brandId: string) => ['jaina', 'threads', brandId] as const;

function ThreadRow({
  thread,
  active,
  onPick,
}: {
  thread: JainaThreadSummary;
  active: boolean;
  onPick: (threadId: string) => void;
}) {
  const copy = useJainaPageCopy();
  const locale = useLocale();
  const chatLocale = useChatLocale();
  const topic = topicOfLegs(thread.legs);
  const when = relativeTime(thread.lastMessageAt ?? thread.createdAt, locale);
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(thread.threadId)}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'flex w-full flex-col gap-0.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary',
          active ? 'bg-muted' : '',
        )}
        data-testid="jaina-thread"
        data-thread-id={thread.threadId}
        data-topic={topic ?? undefined}
      >
        <span className="line-clamp-2 text-[13px] font-medium text-foreground">
          {thread.title || thread.preview || copy.untitled}
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {topic ? (
            <span data-testid="jaina-thread-topic">{topicLabel(topic, chatLocale)}</span>
          ) : null}
          {topic && when ? <span aria-hidden="true">·</span> : null}
          {when ? <span>{when}</span> : null}
        </span>
      </button>
    </li>
  );
}

export function JainaThreadList({
  brandId,
  activeId,
  onPick,
  onNew,
  className,
}: {
  brandId: string;
  activeId: string | null;
  onPick: (threadId: string) => void;
  onNew: () => void;
  className?: string;
}) {
  const copy = useJainaPageCopy();
  const threads = useQuery({
    queryKey: jainaThreadsKey(brandId),
    queryFn: () => fetchJainaThreads(brandId),
    staleTime: 30_000,
  });
  return (
    <nav className={cn('flex min-h-0 flex-col', className)} aria-label={copy.threads}>
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <span className="text-[13px] font-semibold">{copy.threads}</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          onClick={onNew}
          data-testid="jaina-thread-new"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          {copy.newThread}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {threads.isPending ? (
          <div className="flex flex-col gap-2" aria-hidden="true">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-11 w-full bg-muted/70" />
            ))}
          </div>
        ) : threads.isError ? (
          <p className="px-2 py-3 text-xs text-muted-foreground" role="status">
            {copy.threadsFailed}
          </p>
        ) : threads.data.threads.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground" data-testid="jaina-threads-empty">
            {copy.noThreads}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5" data-testid="jaina-threads">
            {threads.data.threads.map((thread) => (
              <ThreadRow
                key={thread.threadId}
                thread={thread}
                active={thread.threadId === activeId}
                onPick={onPick}
              />
            ))}
          </ul>
        )}
      </div>
    </nav>
  );
}
