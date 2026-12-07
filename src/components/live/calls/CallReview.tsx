'use client';

// F38 — the session a call opened, for the person to review before sharing: every question (a
// module in the session), request (a proposal waiting in the Inbox) and decision (an event on the
// timeline) with the exact words of the transcript it came from, who said them and when.

import type { CallExtractionItem, LiveCall } from '@continuum/contracts';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { type CallsCopy, useCallsCopy } from './copy';

export function clockOf(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function Item({ item, badge, copy }: { item: CallExtractionItem; badge: string; copy: CallsCopy }) {
  const who = item.owner ?? item.span.speaker;
  const at = item.span.atSeconds !== undefined ? copy.at(clockOf(item.span.atSeconds)) : null;
  return (
    <li className="flex flex-col gap-1 rounded-lg border p-3" data-testid="call-item">
      <p className="font-medium">{item.text}</p>
      <blockquote
        className="border-l-2 pl-2 text-sm text-muted-foreground"
        data-span-start={item.span.start}
        data-span-end={item.span.end}
      >
        «{item.span.quote}»
      </blockquote>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {who ? <span>{who}</span> : null}
        {at ? <span className="tabular-nums">{at}</span> : null}
        <Badge variant="secondary">{badge}</Badge>
      </div>
    </li>
  );
}

function Group({
  title,
  items,
  badge,
  copy,
}: {
  title: string;
  items: CallExtractionItem[];
  badge: string;
  copy: CallsCopy;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.none}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <Item
              key={`${item.span.start}-${item.span.end}`}
              item={item}
              badge={badge}
              copy={copy}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export type CallReviewProps = {
  call: LiveCall;
  /** Opens the session's canvas (call.sessionId). */
  onOpenSession?: (canvasId: string) => void;
  /** Hands the reviewed session to sharing; offered only once the person ticks "reviewed". */
  onShare?: (canvasId: string) => void;
  className?: string;
};

export function CallReview({ call, onOpenSession, onShare, className }: CallReviewProps) {
  const copy = useCallsCopy();
  const [reviewed, setReviewed] = useState(false);
  if (call.status === 'failed')
    return (
      <p className={cn('text-sm text-destructive', className)}>
        {copy.extractionFailed} {call.error}
      </p>
    );
  const extraction = call.extraction;
  if (!extraction) return null;
  const sessionId = call.sessionId;
  return (
    <div className={cn('flex flex-col gap-4', className)} data-testid="call-review">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{call.title}</h2>
        <Badge variant="outline">{copy.questions(extraction.questions.length)}</Badge>
        <Badge variant="outline">{copy.requests(extraction.requests.length)}</Badge>
        <Badge variant="outline">{copy.decisions(extraction.decisions.length)}</Badge>
        {sessionId && onOpenSession ? (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => onOpenSession(sessionId)}
          >
            {copy.openSession}
          </Button>
        ) : null}
      </header>
      {extraction.summary ? (
        <section>
          <h3 className="text-sm font-semibold">{copy.summary}</h3>
          <p className="text-sm">{extraction.summary}</p>
        </section>
      ) : null}
      <Group
        title={copy.questions(extraction.questions.length)}
        items={extraction.questions}
        badge={copy.questionModule}
        copy={copy}
      />
      <Group
        title={copy.requests(extraction.requests.length)}
        items={extraction.requests}
        badge={copy.requestInbox}
        copy={copy}
      />
      <Group
        title={copy.decisions(extraction.decisions.length)}
        items={extraction.decisions}
        badge={copy.decisionEvent}
        copy={copy}
      />
      {sessionId && onShare ? (
        <footer className="flex flex-wrap items-center gap-3 border-t pt-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id={`reviewed-${call.id}`}
              checked={reviewed}
              onCheckedChange={(value) => setReviewed(value === true)}
            />
            <Label htmlFor={`reviewed-${call.id}`}>{copy.reviewed}</Label>
          </div>
          <Button size="sm" disabled={!reviewed} onClick={() => onShare(sessionId)}>
            {copy.share}
          </Button>
          {!reviewed ? (
            <span className="text-xs text-muted-foreground">{copy.shareHint}</span>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}
