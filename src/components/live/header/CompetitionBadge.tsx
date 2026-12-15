'use client';

// The header's competition button (F27), reading only its badge: how many competitor ads were
// first seen since the person's last visit (GET /api/live/competition/fresh-count → {count,
// since}), one count the Backend holds a minute, instead of the whole wall. The wall itself loads
// when the sheet opens. Mounted by the header's "…" menu only once the person reaches for it.

import { useQuery } from '@tanstack/react-query';
import { MegaphoneIcon } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { CompetitionSheet } from '@/components/live/competition/CompetitionButton';
import { useCompetitionCopy } from '@/components/live/competition/copy';
import { Button } from '@/components/ui/button';
import { request } from '@/lib/api/http';

// Held here until it joins LIVE_COMPETITION_HTTP_PATHS in @continuum/contracts (the Backend
// holds the same shape in App/live/competition/routes.ts).
export const COMPETITION_FRESH_COUNT_PATH = '/api/live/competition/fresh-count';
export const competitionFreshCountSchema = z.object({
  count: z.number().int().nonnegative(),
  since: z.string(),
});
export type CompetitionFreshCount = z.infer<typeof competitionFreshCountSchema>;

const POLL_MS = 60_000;

export const competitionFreshCountKey = (brandId: string) =>
  ['live', brandId, 'competition', 'fresh-count'] as const;

export function useCompetitionFreshCount(brandId: string, enabled = true) {
  return useQuery({
    queryKey: competitionFreshCountKey(brandId),
    queryFn: () =>
      request<CompetitionFreshCount>({
        path: `${COMPETITION_FRESH_COUNT_PATH}?${new URLSearchParams({ brandId })}`,
        schema: competitionFreshCountSchema,
      }),
    enabled: Boolean(brandId) && enabled,
    staleTime: POLL_MS,
    refetchInterval: POLL_MS,
    retry: 1,
  });
}

export function CompetitionBadge({ brandId }: { brandId: string }) {
  const copy = useCompetitionCopy();
  const [open, setOpen] = useState(false);
  const fresh = useCompetitionFreshCount(brandId).data?.count ?? 0;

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
              className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-[var(--live-primary)]"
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
