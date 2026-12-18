import { Skeleton } from '@/components/ui/skeleton';

const ROW_COUNT = 3;

export default function WatchesLoading() {
  return (
    <div className="min-h-dvh bg-background px-[var(--page-pad-inline)] py-8 md:px-10">
      <div className="mx-auto max-w-5xl space-y-3">
        <Skeleton className="h-3 w-28 bg-muted/70" />
        <Skeleton className="h-8 w-48 bg-muted/70" />
        <Skeleton className="h-3 w-full max-w-2xl bg-muted/70" />
        <div className="space-y-2 pt-4">
          {Array.from({ length: ROW_COUNT }).map((_, index) => (
            <div key={index} className="space-y-2 rounded-lg border border-border p-3">
              <Skeleton className="h-4 w-56 bg-muted/70" />
              <Skeleton className="h-3 w-3/4 bg-muted/70" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
