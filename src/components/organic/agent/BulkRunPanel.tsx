'use client';

import { resolveOrganicLifecycle } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StatusLabel } from '@/components/shared/agent-cards/agentCardKit';
import { type ParsedRunEvent, useRunEventStream } from '@/hooks/useRunEventStream';
import { useGenerationSummaries } from '@/lib/organic/generationSummaries';
import { useCalendarStore } from '@/lib/organic/store';
import { fetchBulkPlanBatch } from '@/lib/organic-agent/headlessBatch';
import { resolveConceptStatus } from './conceptStatus';
import { HeadlessBatchCard } from './HeadlessBatchCard';
import type { BulkRunState, BulkRunStatus } from './types';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function foldEvent(prev: BulkRunState, event: ParsedRunEvent): BulkRunState {
  // bulkExecution.ts stores the V2 envelope as payload, so event.data is the
  // full envelope and the actual run-event data lives at event.data.event.
  const inner = isRecord(event.data.event) ? event.data.event : event.data;

  switch (event.type) {
    case 'run_started':
      return {
        ...prev,
        total: typeof inner.totalPlacements === 'number' ? inner.totalPlacements : prev.total,
      };
    case 'slot_completed': {
      const pl = isRecord(inner.placement) ? inner.placement : {};
      const platform = isRecord(pl.platform) ? String(pl.platform.name ?? 'unknown') : 'unknown';
      const format = isRecord(pl.content) ? String(pl.content.format ?? 'unknown') : 'unknown';
      return {
        ...prev,
        completed: prev.completed + 1,
        byPlatform: { ...prev.byPlatform, [platform]: (prev.byPlatform[platform] ?? 0) + 1 },
        byFormat: { ...prev.byFormat, [format]: (prev.byFormat[format] ?? 0) + 1 },
      };
    }
    case 'slot_failed':
      return { ...prev, failed: prev.failed + 1 };
    case 'run_completed':
      return {
        ...prev,
        status: 'completed' as BulkRunStatus,
        completedAt: event.ts || prev.completedAt,
      };
    case 'run_failed':
      return { ...prev, status: 'failed' as BulkRunStatus };
    default:
      return prev;
  }
}

function useBulkRunProgress(runId: string, total: number): BulkRunState {
  const [state, setState] = useState<BulkRunState>({
    runId,
    planId: runId.replace(/^run_/, ''),
    brandId: '',
    total,
    completed: 0,
    failed: 0,
    byPlatform: {},
    byFormat: {},
    status: 'running',
  });

  const handleEvent = useCallback((event: ParsedRunEvent) => {
    setState((prev) => foldEvent(prev, event));
  }, []);

  useRunEventStream(runId, handleEvent);

  return state;
}

function CountRow({ label, counts }: { label: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  if (entries.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-2xs uppercase tracking-wide text-muted-foreground">{label}</span>
      {entries.map(([key, n]) => (
        <span key={key} className="rounded bg-muted/60 px-1 py-0.5 text-2xs text-foreground/80">
          {key} {n}
        </span>
      ))}
    </div>
  );
}

/**
 * The plan's headless batch, looked up once its run has ended (fetchBulkPlanBatch says why). The
 * Backend makes it a moment after the run_completed event, so a lookup that comes too early is
 * retried for about half a minute. A plan whose batch was refused shows no card.
 */
function useBulkPlanBatch(
  brandId: string | null | undefined,
  run: BulkRunState,
  expectsBatch: boolean,
) {
  return useQuery({
    queryKey: ['organic', 'bulk-plan-batch', brandId ?? 'none', run.runId],
    queryFn: ({ signal }) =>
      fetchBulkPlanBatch({ brandId: brandId ?? '', planId: run.planId, signal }),
    enabled: Boolean(brandId && expectsBatch && run.completedAt),
    // Found once; from then on the card polls the batch itself.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: 6,
    retryDelay: (attempt) => Math.min(1_000 * 2 ** attempt, 8_000),
  }).data;
}

export function BulkRunPanel({
  runId,
  total,
  brandId,
  expectsBatch = false,
  onOpenDraft,
}: {
  runId: string;
  total: number;
  brandId?: string | null;
  /** The plan gave the director pieces (BulkPlacementSpec.headless), so a batch will be made. */
  expectsBatch?: boolean;
  onOpenDraft?: (draftId: string) => void;
}) {
  const uiText = useTranslations('organic');
  // The run-event stream drives the by-platform / by-format breakdowns (the summaries carry
  // platform but not format). The completion tally comes from the plan's post_generation_jobs
  // rows when it has them: a run that writes its drafts itself makes none, and only its stream
  // knows what is done (case E13: a finished run of 21 posts read "0/21").
  const run = useBulkRunProgress(runId, total);
  const { summaries } = useGenerationSummaries(brandId);
  const batch = useBulkPlanBatch(brandId, run, expectsBatch);

  const planId = run.planId;
  const planSummaries = useMemo(
    () => summaries.filter((s) => s.planId === planId),
    [summaries, planId],
  );
  const jobsCompleted = planSummaries.filter((s) => s.status === 'completed').length;
  const jobsFailed = planSummaries.filter((s) => s.status === 'failed').length;
  // A read of the rows taken before the stream's last events must not move the bar backwards.
  const byJobs =
    planSummaries.length > 0 && jobsCompleted + jobsFailed >= run.completed + run.failed;
  const completed = byJobs ? jobsCompleted : run.completed;
  const failed = byJobs ? jobsFailed : run.failed;
  const activeCount = planSummaries.filter(
    (s) => s.status === 'running' || s.status === 'queued',
  ).length;
  // Total = the real number of jobs created (so a partial dispatch or a deduped
  // re-click reports honestly), not run_started.totalPlacements. Before any job
  // row exists, fall back to the intended count so the bar isn't a transient 0/0.
  const displayTotal = byJobs ? planSummaries.length : run.total;
  const done = completed + failed;
  const pct = displayTotal > 0 ? Math.round((done / displayTotal) * 100) : 0;

  // Terminal status from the jobs when they exist; otherwise trust the stream.
  const status: BulkRunStatus =
    byJobs && activeCount === 0
      ? failed > 0 && completed === 0
        ? 'failed'
        : 'completed'
      : run.status;

  const lifecycle = resolveOrganicLifecycle({ status });
  const statusTone = resolveConceptStatus({ status }).tone;

  const requestCalendarRefetch = useCalendarStore((state) => state.requestCalendarRefetch);
  const reconciledRef = useRef(false);
  useEffect(() => {
    if (reconciledRef.current) return;
    if (status === 'completed' || status === 'failed') {
      reconciledRef.current = true;
      requestCalendarRefetch();
    }
  }, [status, requestCalendarRefetch]);

  return (
    <>
      <div
        className="mt-2 rounded-xl border border-border/60 bg-muted/20 p-3"
        data-testid="bulk-run-panel"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-2xs font-semibold uppercase tracking-widest text-muted-foreground">
            {uiText('bulk_generation_run_1cd0487')}
          </p>
          {/* The same pill words and tones as every other generation card, never the raw
              run status ("running" / "completed" read like log output). */}
          <StatusLabel
            tone={statusTone}
            title={uiText('lifecycleHint', { phase: lifecycle.phase })}
          >
            {uiText('lifecyclePill', { phase: lifecycle.phase })}
          </StatusLabel>
        </div>

        <div className="mb-2 flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/40">
            <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs tabular-nums text-muted-foreground">
            {uiText('bulkRunProgress', { done, total: displayTotal, failed })}
          </span>
        </div>

        <div className="space-y-1.5">
          <CountRow label={uiText('by_platform_64eb24a')} counts={run.byPlatform} />
          <CountRow label={uiText('by_format_ed7449b')} counts={run.byFormat} />
        </div>
      </div>
      {batch && onOpenDraft ? (
        <HeadlessBatchCard brandId={brandId} status={batch} live onOpenDraft={onOpenDraft} />
      ) : null}
    </>
  );
}