'use client';

// The tools in the Live header's "…" menu (LiveHeader): the connection lights (F34), Watchman
// (lane H), the competition wall (F27), the trend radar (F35), live listening (F36), the brand's
// dates (F33) and the agency tools (F41/F44/F43/F38/F42). They are drawn once the person reaches
// for the menu, so they are one chunk the header loads then (or when idle), never with the canvas.

import { AgencyToolsButton } from '@/components/live/agency/AgencyToolsButton';
import { BrandDatesButton } from '@/components/live/events/BrandDatesButton';
import { ListeningButton } from '@/components/live/listening/ListeningButton';
import { ConnectionLights } from '@/components/live/suggest/ConnectionLights';
import { TrendsButton } from '@/components/live/trends/TrendsButton';
import { WatchmanButton } from '@/components/live/watchman/WatchmanButton';
import { CompetitionBadge } from './CompetitionBadge';

export type HeaderToolsProps = {
  brandId: string;
  /** Opens a saved canvas (the agency tools hand off to one); without it they are not offered. */
  onOpenCanvas?: (canvasId: string) => void;
};

export function HeaderTools({ brandId, onOpenCanvas }: HeaderToolsProps) {
  return (
    <>
      <ConnectionLights brandId={brandId} />
      <WatchmanButton brandId={brandId} />
      <CompetitionBadge brandId={brandId} />
      <TrendsButton brandId={brandId} />
      <ListeningButton brandId={brandId} />
      <BrandDatesButton brandId={brandId} />
      {onOpenCanvas ? <AgencyToolsButton brandId={brandId} onOpenCanvas={onOpenCanvas} /> : null}
    </>
  );
}
