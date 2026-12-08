'use client';

import {
  type AssetReviewEvent,
  clientTurnReport,
  type MediaAssetVersion,
  type MediaComment,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { useReviewStateLabels } from '@/components/library/review/useReviewStateLabels';
import { listReviewEvents } from '@/lib/library/review';
import { REVIEW_STATUS_META } from '@/lib/library/reviewStatus';
import { cn } from '@/lib/utils';
import { formatTimecodeRange } from './annotationGeometry';

/**
 * The client turn of one asset: what the next turn owes (client notes first, notes on an older cut
 * flagged) and each round's notes, resolutions and decisions. Computed by the shared
 * `clientTurnReport` from what the detail already holds plus the review history.
 */
export function ClientTurnPanel({
  brandId,
  assetId,
  comments,
  versions,
  headVersionId,
  onOpenNote,
}: {
  brandId: string;
  assetId: string;
  comments: readonly MediaComment[];
  versions: readonly MediaAssetVersion[];
  headVersionId: string | null;
  onOpenNote: (commentId: string) => void;
}) {
  const translateUi = useUiTranslations('library');
  const [events, setEvents] = useState<AssetReviewEvent[] | null>(null);
  useEffect(() => {
    let live = true;
    listReviewEvents({ brandId, assetId })
      .then((history) => live && setEvents(history.events))
      // Rounds still count notes without the history; decisions are what goes missing.
      .catch(() => live && setEvents([]));
    return () => {
      live = false;
    };
  }, [brandId, assetId]);
  const report = useMemo(
    () => clientTurnReport({ comments, versions, events: events ?? [], headVersionId }),
    [comments, versions, events, headVersionId],
  );
  // The brand's own state names, localized: the same labels the Info tab and the board show.
  const reviewLabels = useReviewStateLabels(brandId);
  const status = report.reviewStatus
    ? { ...REVIEW_STATUS_META[report.reviewStatus], label: reviewLabels[report.reviewStatus].label }
    : null;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 text-sm"
      data-testid="client-turn"
    >
      <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {status ? (
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <span aria-hidden className={cn('size-1.5 rounded-full', status.dotClass)} />
            {status.label}
          </span>
        ) : null}
        {translateUi('turn_owed_summary_1e7a9b35', {
          owed: report.totals.owed,
          client: report.totals.clientOwed,
          stale: report.totals.stale,
        })}
      </p>

      <section className="flex flex-col gap-1.5">
        <h3 className="m-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {translateUi('turn_owed_heading_5c8a2e61')}
        </h3>
        {report.owed.length ? (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {report.owed.map((owed) => (
              <li key={owed.id}>
                <button
                  type="button"
                  onClick={() => onOpenNote(owed.id)}
                  className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-muted"
                >
                  <span className="flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
                    {owed.client ? (
                      <span className="rounded bg-amber-500/15 px-1 font-medium text-amber-700 dark:text-amber-300">
                        {translateUi('turn_client_6f1b3a72')}
                      </span>
                    ) : null}
                    {owed.versionNumber ? (
                      <span className="font-mono">v{owed.versionNumber}</span>
                    ) : null}
                    {owed.timeMs !== null ? (
                      <span className="font-mono tabular-nums">
                        {formatTimecodeRange(owed.timeMs, null)}
                      </span>
                    ) : null}
                    {owed.stale ? (
                      <span className="italic">{translateUi('turn_older_cut_2a9e5c08')}</span>
                    ) : null}
                    <span>{owed.author}</span>
                  </span>
                  <span className="line-clamp-2">{owed.text}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-xs text-muted-foreground">
            {translateUi('turn_nothing_open_4c2d8e19')}
          </p>
        )}
      </section>

      {report.rounds.length ? (
        <section className="flex flex-col gap-1.5">
          <h3 className="m-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {translateUi('turn_rounds_7b4f0d13')}
          </h3>
          <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
            {[...report.rounds].reverse().map((round) => (
              <li key={round.versionId} className="flex flex-col gap-0.5 text-xs">
                <span className="flex items-center gap-2">
                  <span className="font-mono font-medium">v{round.versionNumber}</span>
                  <span className="truncate text-muted-foreground">{round.fileName}</span>
                </span>
                <span className="text-muted-foreground">
                  {translateUi('turn_round_line_3d6f9a24', {
                    notes: round.notesWritten,
                    client: round.clientNotes,
                    resolved: round.resolvedHere,
                  })}
                </span>
                {round.decisions.map((decision) => (
                  <span key={decision.at} className="text-muted-foreground">
                    {reviewLabels[decision.from].label} → {reviewLabels[decision.to].label}
                    {decision.by ? ` · ${decision.by}` : ''}
                  </span>
                ))}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
