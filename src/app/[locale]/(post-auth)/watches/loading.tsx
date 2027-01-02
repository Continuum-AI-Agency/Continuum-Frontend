import { Skeleton } from '@/components/ui/skeleton';

const ROW_COUNT = 3;

// No title row: the area's sections sit in the app header's one bar.
export default function WatchesLoading() {
  return (
    <div className="min-h-dvh bg-background px-[var(--page-pad-inline)] py-8 md:px-10">
      <div className="mx-auto max-w-5xl space-y-3">
        <div className="space-y-2">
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
