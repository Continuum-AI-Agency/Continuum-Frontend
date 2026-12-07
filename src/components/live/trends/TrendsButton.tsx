'use client';

// The Trends button in the Live header (trending-up icon): opens the radar in a sheet. When Live is
// not enabled for the brand the radar's read answers 403 and the sheet says so.

import { TrendingUpIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useTrendsCopy } from './copy';
import { TrendsRadar } from './TrendsRadar';

export function TrendsSheet({
  brandId,
  open,
  onOpenChange,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useTrendsCopy();
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="w-full gap-0 data-[side=right]:sm:max-w-3xl"
        data-testid="trends-sheet"
        side="right"
      >
        <SheetHeader className="border-b border-border/60">
          <SheetTitle className="flex items-center gap-2">
            <TrendingUpIcon className="size-4" />
            {copy.title}
          </SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <TrendsRadar brandId={brandId} enabled={open} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function TrendsButton({ brandId }: { brandId: string }) {
  const copy = useTrendsCopy();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        aria-label={copy.buttonAria}
        data-testid="trends-button"
        onClick={() => setOpen(true)}
        size="sm"
        variant="outline"
      >
        <TrendingUpIcon className="size-4" />
        <span className="max-sm:sr-only">{copy.button}</span>
      </Button>
      <TrendsSheet brandId={brandId} onOpenChange={setOpen} open={open} />
    </>
  );
}
