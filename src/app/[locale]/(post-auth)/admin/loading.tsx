import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const ROWS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

// No title row: the page keeps its name and «View as» in the app header's one bar.
export default function AdminLoading() {
  return (
    <div className="flex h-[var(--app-content-h)] min-h-0 w-full max-w-none flex-col overflow-hidden px-[var(--page-pad-inline)] py-[var(--page-pad-block)]">
      <Card className="glass-panel border-subtle min-h-0 flex-1 py-0">
        <CardContent className="space-y-3 p-[var(--card-pad)]">
          <Skeleton className="h-9 w-full max-w-md bg-muted/70" />
          {ROWS.map((row) => (
            <Skeleton key={row} className="h-12 w-full bg-muted/70" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
