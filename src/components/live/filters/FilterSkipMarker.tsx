'use client';

// The note a module frame shows when the canvas filter did not reach it: "Este módulo no se puede
// filtrar por campaña". It reads what the last apply said about this module from the query cache
// (lib/live/filters.ts) and never fetches; with no filter applied, or a module the filter reached,
// it draws nothing. `partial` modules took some parts of the filter and say which they could not.

import { useTranslations } from 'next-intl';
import { FunnelX } from '@/components/icons';
import { useLiveFilterSkip } from '@/lib/live/filters';
import { cn } from '@/lib/utils';

export type FilterSkipMarkerProps = {
  brandId: string;
  canvasId: string | null;
  moduleId: string;
  className?: string;
};

/** Why the canvas filter skipped this module, or null (the hook a frame uses on its own). */
export function useFilterSkipReason(
  brandId: string,
  canvasId: string | null,
  moduleId: string,
): { reason: string; partial: boolean } | null {
  const skip = useLiveFilterSkip(brandId, canvasId, moduleId);
  return skip ? { reason: skip.reason, partial: skip.partial } : null;
}

export function FilterSkipMarker({
  brandId,
  canvasId,
  moduleId,
  className,
}: FilterSkipMarkerProps) {
  const t = useTranslations('dashboard');
  const skip = useFilterSkipReason(brandId, canvasId, moduleId);
  if (!skip) return null;
  return (
    <p
      className={cn(
        'flex min-w-0 items-start gap-1.5 text-[11.5px] leading-snug text-[var(--live-ink-faint)]',
        className,
      )}
      data-testid="live-filter-skip"
      data-partial={skip.partial}
    >
      <FunnelX className="mt-px size-3 shrink-0" aria-hidden="true" />
      <span className="sr-only">
        {skip.partial ? t('live_filter_skip_partial') : t('live_filter_skip_none')}
      </span>
      <span>{skip.reason}</span>
    </p>
  );
}
