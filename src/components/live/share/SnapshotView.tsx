'use client';

// The read-only snapshot a client opens from a link (F39 / F40, stage 7 "Enlace para el
// cliente"). It draws only what the Backend froze and returned — the canvas's modules as they read
// at `frozenAt`, already at the snapshot's explanation level — with the date and time they are
// true as of. No account, no Live shell, no actions: it draws in the open-canvas look
// (CanvasDocument: Jaina's brief first, then the canvas's sections with their titles, each module
// its title, window and chart) with no menus, chips or module actions; Present stays, as it only
// reads.

import type { LiveSnapshotPublicResponse } from '@continuum/contracts';
import { Lock, Presentation } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LIVE_TYPE } from '../layout/typeScale';
import { CanvasDocument } from './CanvasDocument';
import { formatWhen, useShareCopy, useShareLocale } from './copy';
import { PresentationMode } from './PresentationMode';

export function SnapshotView({ snapshot }: { snapshot: LiveSnapshotPublicResponse }) {
  const copy = useShareCopy();
  const locale = useShareLocale();
  const [presenting, setPresenting] = useState(false);
  const { payload } = snapshot;
  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-10 sm:px-8"
      data-testid="live-snapshot"
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className={LIVE_TYPE.note}>{copy.sharedBy(snapshot.brandName)}</p>
          <h1 className={LIVE_TYPE.section}>{snapshot.snapshot.title}</h1>
          <p className={LIVE_TYPE.note} data-testid="live-snapshot-frozen-at">
            {copy.frozenAt(formatWhen(snapshot.snapshot.frozenAt, locale))}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1">
            <Lock className="size-3" aria-hidden="true" />
            {copy.readOnly}
          </Badge>
          {snapshot.snapshot.visibility === 'client' ? (
            <Badge variant="outline">{copy.clientView}</Badge>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPresenting(true)}
            disabled={payload.modules.length === 0}
          >
            <Presentation />
            {copy.present}
          </Button>
        </div>
      </header>

      <CanvasDocument modules={payload.modules} order={payload.canvas.moduleIds} />

      <PresentationMode
        open={presenting}
        onClose={() => setPresenting(false)}
        title={snapshot.snapshot.title}
        modules={payload.modules}
        order={payload.canvas.moduleIds}
        levelLocked
        frozenAt={snapshot.snapshot.frozenAt}
      />
    </div>
  );
}

export type SnapshotUnavailableReason = 'missing' | 'revoked' | 'expired' | 'busy' | 'unavailable';

export function SnapshotUnavailable({ reason }: { reason: SnapshotUnavailableReason }) {
  const copy = useShareCopy();
  const detail = {
    missing: copy.linkMissing,
    revoked: copy.linkRevoked,
    expired: copy.linkExpired,
    busy: copy.linkBusy,
    unavailable: copy.linkUnavailable,
  }[reason];
  return (
    <div
      className="mx-auto mt-24 flex w-full max-w-md flex-col items-center gap-2 rounded-xl border border-border bg-muted/30 px-8 py-12 text-center"
      data-testid="live-snapshot-unavailable"
      data-reason={reason}
    >
      <h1 className="text-base font-semibold">{copy.linkGone}</h1>
      <p className="text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}
