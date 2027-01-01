// The planner's view waits for the brand's first drafts read. Before it lands the grid holds only
// the week scaffold, so the month drew empty for the 2–3 s `/api/organic/calendar/drafts` takes,
// which reads as "nothing planned". Until then the view's own skeleton stands in, as it does while
// the view's chunk loads; drafts the browser already holds draw at once, and a failed read ends
// the wait (its banner offers Retry).

import * as React from 'react';

import { PlannerViewSkeleton } from './PlannerViewSkeletons';

export type PlannerView = 'week' | 'month' | 'list';

/** Whether the view still waits: a brand is open, its first read has not finished, nothing to draw. */
export function waitsForFirstDrafts({
  brandProfileId,
  isHydrated,
  draftCount,
}: {
  brandProfileId: string | null | undefined;
  isHydrated: boolean;
  draftCount: number;
}): boolean {
  return Boolean(brandProfileId) && !isHydrated && draftCount === 0;
}

/** The view's boundary: its skeleton while its chunk loads, and while it waits for the drafts. */
export function PlannerViewBoundary({
  waiting,
  view,
  children,
}: {
  waiting: boolean;
  view: PlannerView;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <React.Suspense fallback={<PlannerViewSkeleton view={view} />}>
      {waiting ? (
        <div className="h-full" data-testid="planner-drafts-loading" aria-busy="true">
          <PlannerViewSkeleton view={view} />
        </div>
      ) : (
        children
      )}
    </React.Suspense>
  );
}
