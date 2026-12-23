'use client';

// The Competition button in the Live header (megaphone icon): a dot when a competitor launched
// ads in the last week. Pressing it opens the competitor wall in a sheet and, once per opening,
// asks the Backend to record each competitor's launches as events, so they also show on the Live
// charts' marks. When Live is not enabled for the brand the wall's read answers 403 and the button
// draws no dot.
// The sheet is not modal: an ad dragged out of it lands in the Live chat beside the canvas, and an
// ad sent with "Ask Jaina" closes it so the chat that received the ad is in view.

import { MegaphoneIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { LIVE_REFERENCE_EVENT } from '../composer/references';
import { useCompetitionWall, useRecordLaunches } from './api';
import { CompetitionWall } from './CompetitionWall';
import { useCompetitionCopy, useCompetitionLocale } from './copy';

export function CompetitionSheet({
  brandId,
  open,
  onOpenChange,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useCompetitionCopy();
  const record = useRecordLaunches(brandId);
  const recorded = useRef(false);
  const { mutate } = record;

  useEffect(() => {
    if (!open) {
      recorded.current = false;
      return;
    }
    if (recorded.current) return;
    recorded.current = true;
    mutate();
  }, [open, mutate]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const close = () => onOpenChange(false);
    window.addEventListener(LIVE_REFERENCE_EVENT, close);
    return () => window.removeEventListener(LIVE_REFERENCE_EVENT, close);
  }, [open, onOpenChange]);

  return (
    <Sheet modal={false} onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="w-full gap-0 data-[side=right]:sm:max-w-5xl"
        data-testid="competition-sheet"
        side="right"
      >
        <SheetHeader className="border-b border-border/60">
          <SheetTitle className="flex items-center gap-2">
            <MegaphoneIcon className="size-4" />
            {copy.title}
          </SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <CompetitionWall brandId={brandId} enabled={open} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function CompetitionButton({ brandId }: { brandId: string }) {
  const copy = useCompetitionCopy();
  const locale = useCompetitionLocale();
  const [open, setOpen] = useState(false);
  const wall = useCompetitionWall(brandId, {}, locale, true);
  const fresh = wall.data?.fresh.count ?? 0;

  return (
    <>
      <Button
        aria-label={copy.buttonAria(fresh)}
        data-fresh={fresh}
        data-testid="competition-button"
        onClick={() => setOpen(true)}
        size="sm"
        variant="outline"
      >
        <span className="relative inline-flex">
          <MegaphoneIcon className="size-4" />
          {fresh > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-destructive"
            />
          ) : null}
        </span>
        <span className="max-sm:sr-only">{copy.button}</span>
        {fresh > 0 ? <span className="tabular-nums text-muted-foreground">{fresh}</span> : null}
      </Button>
      <CompetitionSheet brandId={brandId} onOpenChange={setOpen} open={open} />
    </>
  );
}
