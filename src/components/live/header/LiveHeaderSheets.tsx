'use client';

// The sheets and dialogs the Live header's "…" menu opens (Herramientas, and Contexto beside it):
// Scout, the competition wall, the trend radar, live listening, the brand's dates, the connection
// lights and "Completá tu contexto". One chunk of its own, loaded when the person reaches for the
// menu or when idle, never with the canvas. They are drawn here, outside the menu, so a sheet
// stays open after the menu that opened it closes.

import { useConnectionHealth } from '@/components/live/suggest/api';
import { ConnectionLightsList } from '@/components/live/suggest/ConnectionLights';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CompetitionSheet } from '../competition/CompetitionButton';
import { ContextDrawer } from '../context/ContextDrawer';
import { BrandDatesSettings } from '../events/BrandDatesSettings';
import { useEventsCopy } from '../events/copy';
import { ListeningSheet } from '../listening/ListeningButton';
import { useSuggestCopy } from '../suggest/copy';
import { TrendsSheet } from '../trends/TrendsButton';
import { WatchmanOverlay } from '../watchman/WatchmanOverlay';

export type LiveHeaderSheet =
  | 'scout'
  | 'scout-findings'
  | 'competition'
  | 'trends'
  | 'listening'
  | 'dates'
  | 'connections'
  | 'context'
  | null;

function ConnectionsDialog({
  brandId,
  open,
  onOpenChange,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useSuggestCopy();
  const health = useConnectionHealth(brandId);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="live-connections-dialog">
        <DialogHeader>
          <DialogTitle>{copy.lightsTitle}</DialogTitle>
          <DialogDescription className="sr-only">{copy.lightsTitle}</DialogDescription>
        </DialogHeader>
        {health.data ? <ConnectionLightsList lights={health.data.lights} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function DatesDialog({
  brandId,
  open,
  onOpenChange,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useEventsCopy();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="live-dates-dialog">
        <DialogHeader>
          <DialogTitle>{copy.datesTitle}</DialogTitle>
          <DialogDescription className="sr-only">{copy.datesTitle}</DialogDescription>
        </DialogHeader>
        <BrandDatesSettings brandId={brandId} />
      </DialogContent>
    </Dialog>
  );
}

export function LiveHeaderSheets({
  brandId,
  open,
  onOpenChange,
}: {
  brandId: string;
  open: LiveHeaderSheet;
  onOpenChange: (open: LiveHeaderSheet) => void;
}) {
  const toggle = (which: Exclude<LiveHeaderSheet, null>) => (next: boolean) =>
    onOpenChange(next ? which : null);
  return (
    <>
      <WatchmanOverlay
        brandId={brandId}
        open={open === 'scout' || open === 'scout-findings'}
        onOpenChange={toggle('scout')}
        initialTab={open === 'scout-findings' ? 'alerts' : 'rules'}
      />
      <CompetitionSheet
        brandId={brandId}
        open={open === 'competition'}
        onOpenChange={toggle('competition')}
      />
      <TrendsSheet brandId={brandId} open={open === 'trends'} onOpenChange={toggle('trends')} />
      <ListeningSheet
        brandId={brandId}
        open={open === 'listening'}
        onOpenChange={toggle('listening')}
      />
      <DatesDialog brandId={brandId} open={open === 'dates'} onOpenChange={toggle('dates')} />
      <ConnectionsDialog
        brandId={brandId}
        open={open === 'connections'}
        onOpenChange={toggle('connections')}
      />
      <ContextDrawer brandId={brandId} open={open === 'context'} onOpenChange={toggle('context')} />
    </>
  );
}
