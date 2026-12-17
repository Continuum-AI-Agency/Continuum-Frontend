'use client';

// <BrandDatesButton brandId/> — the header tool that opens the brand's dates (F33): the country
// whose quincenas and holidays the charts draw, and the team's own dates. The panel is the
// BrandDatesSettings, in a popover, so the header grows by one button and no new page.

import { CalendarDays } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { BrandDatesSettings } from './BrandDatesSettings';
import { useEventsCopy } from './copy';

export type BrandDatesButtonProps = {
  brandId: string;
  /** False for a role that cannot edit the brand: the dates open read-only. */
  canEdit?: boolean;
  className?: string;
};

export function BrandDatesButton({ brandId, canEdit, className }: BrandDatesButtonProps) {
  const copy = useEventsCopy();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            size="sm"
            variant="outline"
            className={className}
            aria-label={copy.datesTitle}
            title={copy.datesTitle}
            data-testid="brand-dates-button"
          />
        }
      >
        <CalendarDays aria-hidden="true" />
        {/* A narrow header keeps the icon; the name stays for screen readers. */}
        <span className="max-sm:sr-only">{copy.datesTitle}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-4">
        <BrandDatesSettings brandId={brandId} {...(canEdit === undefined ? {} : { canEdit })} />
      </PopoverContent>
    </Popover>
  );
}
