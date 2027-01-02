import { Skeleton } from '@/components/ui/skeleton';

/** The open section while its page loads: a header and two cards, the shape most sections have. */
export function SettingsSectionSkeleton() {
  return (
    <div className="space-y-[var(--page-section-gap)]" aria-busy="true">
      {/* The section's name is in the app header's bar; its one-line description stays here. */}
      <Skeleton className="h-4 w-80 max-w-full" />
      {[0, 1].map((card) => (
        <div key={card} className="space-y-3 rounded-lg border border-border/70 p-4">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-4/5" />
        </div>
      ))}
    </div>
  );
}

/** First load of Settings: the nav column and one section. */
export function SettingsFrameSkeleton() {
  return (
    <div className="h-[var(--app-content-h)] overflow-hidden px-[var(--page-pad-inline)] py-[var(--page-pad-block)]">
      <div className="grid grid-cols-1 gap-8 md:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="hidden space-y-1 md:block">
          <Skeleton className="mb-3 ml-3 h-3 w-16" />
          {Array.from({ length: 11 }, (_, item) => (
            <Skeleton key={item} className="h-10 w-full" />
          ))}
        </div>
        <div className="max-w-[60rem]">
          <SettingsSectionSkeleton />
        </div>
      </div>
    </div>
  );
}
