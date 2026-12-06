'use client';

import type { CanvasRunHistoryEntry, CanvasRunNodeEvent } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { listCanvasRuns, useCanvasRunStore } from '../hooks/useWorkflowExecution';

/** The run route's own wording for a cancel (App/ai-studio/canvas/runRoutes.ts). */
const CANCELLED = 'Cancelled from the canvas.';

export function runDurationMs(run: CanvasRunHistoryEntry): number | null {
  if (!run.started_at || !run.finished_at) return null;
  const ms = Date.parse(run.finished_at) - Date.parse(run.started_at);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

type Translate = ReturnType<typeof useUiTranslations>;

const runLabel = (run: CanvasRunHistoryEntry, t: Translate): string => {
  if (run.status === 'done') return t('done_11a6767d');
  if (run.status === 'running') return t('running_f4ccae29');
  if (run.status === 'pending') return t('queued_661ff40a');
  return run.error === CANCELLED ? t('statusCancelled') : t('compositionFailed');
};

const nodeLabel = (event: CanvasRunNodeEvent, t: Translate): string =>
  ({
    completed: t('done_11a6767d'),
    failed: t('compositionFailed'),
    running: t('running_f4ccae29'),
    awaiting: t('queued_661ff40a'),
  })[event.status];

/** The rows themselves: one run per entry, its status, duration and every node's outcome. */
export function RunHistoryList({ runs }: { runs: readonly CanvasRunHistoryEntry[] }) {
  const t = useUiTranslations('studio');
  if (runs.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('nothing_to_show_bf083e34')}</p>;
  }
  return (
    <ol className="flex flex-col gap-3">
      {runs.map((run) => {
        const duration = runDurationMs(run);
        return (
          <li key={run.id} className="rounded-md border p-3 text-sm" data-run-id={run.id}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{runLabel(run, t)}</span>
              <time className="text-xs text-muted-foreground" dateTime={run.created_at}>
                {new Date(run.created_at).toLocaleString()}
              </time>
            </div>
            {duration !== null && (
              <div className="text-xs text-muted-foreground">
                {t('duration_4fc52a3c')}: {formatDuration(duration)}
              </div>
            )}
            {run.error && run.error !== CANCELLED && (
              <p className="mt-1 text-xs text-destructive">{run.error}</p>
            )}
            {run.node_events.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1">
                {run.node_events.map((event) => (
                  <li key={event.node_id} className="flex justify-between gap-2 text-xs">
                    <span className="truncate">{event.node_type ?? event.node_id}</span>
                    <span title={event.error}>
                      {nodeLabel(event, t)}
                      {event.duration_ms !== null ? ` · ${formatDuration(event.duration_ms)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Past runs of the open room. */
export function RunHistoryDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useUiTranslations('studio');
  const runtime = useCanvasRunStore((state) => state.runtime);
  const runs = useQuery({
    queryKey: ['canvas-runs', runtime?.brandProfileId, runtime?.roomId],
    queryFn: () => listCanvasRuns(runtime?.brandProfileId ?? '', runtime?.roomId ?? ''),
    enabled: open && runtime !== null,
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-96 overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t('history_0e769600')}</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-4">
          {runs.isPending ? (
            <p className="text-sm text-muted-foreground">{t('loading_history_9a0b6655')}</p>
          ) : (
            <RunHistoryList runs={runs.data ?? []} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
