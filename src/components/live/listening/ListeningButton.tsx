'use client';

// The Listening button in the Live header (ear icon): a dot when the stored mentions hold a
// negative one. Pressing it opens the live-listening feed in a sheet. When Live is not enabled for
// the brand the feed's read answers 403 and the button draws no dot.

import { EarIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useListeningFeed } from './api';
import { useListeningCopy, useListeningLocale } from './copy';
import { ListeningFeed } from './ListeningFeed';

export function ListeningSheet({
  brandId,
  open,
  onOpenChange,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useListeningCopy();
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="w-full gap-0 data-[side=right]:sm:max-w-xl"
        data-testid="listening-sheet"
        side="right"
      >
        <SheetHeader className="border-b border-border/60">
          <SheetTitle className="flex items-center gap-2">
            <EarIcon className="size-4" />
            {copy.title}
          </SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <ListeningFeed brandId={brandId} enabled={open} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function ListeningButton({ brandId }: { brandId: string }) {
  const copy = useListeningCopy();
  const locale = useListeningLocale();
  const [open, setOpen] = useState(false);
  const feed = useListeningFeed(brandId, {}, locale, true);
  const negative = feed.data?.counts.negative ?? 0;

  return (
    <>
      <Button
        aria-label={copy.buttonAria(negative)}
        data-negative={negative}
        data-testid="listening-button"
        onClick={() => setOpen(true)}
        size="sm"
        variant="outline"
      >
        <span className="relative inline-flex">
          <EarIcon className="size-4" />
          {negative > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-destructive"
            />
          ) : null}
        </span>
        <span className="max-sm:sr-only">{copy.button}</span>
        {negative > 0 ? (
          <span className="tabular-nums text-muted-foreground">{negative}</span>
        ) : null}
      </Button>
      <ListeningSheet brandId={brandId} onOpenChange={setOpen} open={open} />
    </>
  );
}
