'use client';

// One finding waiting for a person (plan 079 "What arrives on a bad morning"): what was seen, the
// evidence behind it, the firm credit ceiling an approval can spend, and the two answers. An
// approval authorizes only that job; the watch's current revision rides with it, so an approval
// made against settings that changed since is refused rather than run.

import type { AutomationDecision, AutomationWatch } from '@continuum/contracts/watchman';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { decisionCeiling } from '@/lib/watchman/watchDraft';
import { FindingDetail } from './WatchEditor';
import type { WatchLabels } from './watchLabels';

export function WatchDecisionCard({
  labels,
  decision,
  also,
  watch,
  watchName,
  busy,
  onDecide,
}: {
  labels: WatchLabels;
  decision: AutomationDecision;
  /** The same finding raised by other watches, decided by this one answer's own watch only. */
  also: AutomationDecision[];
  watch: AutomationWatch | undefined;
  watchName: string;
  busy: boolean;
  onDecide: (choice: 'approve' | 'reject') => void;
}) {
  const { uiText } = labels;
  const generates = watch !== undefined && watch.draft.render !== 'off';
  const ceiling = decisionCeiling(watch);
  return (
    <article
      className="rounded-lg border p-4"
      aria-label={uiText('watch_decision_aria', { watch: watchName })}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{labels.decision[decision.state]}</Badge>
        <span>{watchName}</span>
        <span>{uiText('watch_decision_expires', { when: labels.when(decision.expiresAt) })}</span>
        {also.length ? <span>{uiText('watch_decision_also', { count: also.length })}</span> : null}
      </div>
      <div className="mt-2">
        <FindingDetail labels={labels} finding={decision.finding} />
      </div>
      {generates ? (
        <p className="mt-2 text-sm">
          {uiText('watch_decision_generate_detail', {
            count: watch.draft.variations,
            credits: ceiling,
          })}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || !watch} onClick={() => onDecide('approve')}>
          {generates
            ? uiText('watch_decision_generate', { count: watch.draft.variations })
            : uiText('watch_decision_approve')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !watch}
          onClick={() => onDecide('reject')}
        >
          {uiText('watch_decision_dismiss')}
        </Button>
      </div>
    </article>
  );
}

/** A decision after its answer: its state and, once something ran, the receipt as evidence. */
export function DecisionOutcome({
  labels,
  decision,
}: {
  labels: WatchLabels;
  decision: AutomationDecision;
}) {
  const { uiText } = labels;
  const receipt = decision.receipt;
  return (
    <div className="rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant={decision.state === 'waiting' ? 'default' : 'secondary'}>
          {labels.decision[decision.state]}
        </Badge>
        <span>{labels.kind[decision.finding.kind]}</span>
      </div>
      <p className="mt-1">{decision.finding.summary}</p>
      {receipt ? (
        <div className="mt-2 rounded bg-muted/60 p-2 text-xs">
          <p className="font-medium">
            {labels.receipt[receipt.status]} ·{' '}
            {uiText('watch_receipt_credits', { credits: receipt.credits })}
          </p>
          {receipt.detail ? <p className="mt-1 whitespace-pre-wrap">{receipt.detail}</p> : null}
          {receipt.assetIds?.length ? (
            <p className="mt-1">
              {uiText('watch_receipt_assets', { count: receipt.assetIds.length })}{' '}
              {receipt.assetIds.map((assetId, index) => (
                <Link
                  key={assetId}
                  href={`/library?assetId=${encodeURIComponent(assetId)}`}
                  className="me-2 underline underline-offset-2"
                >
                  {uiText('watch_receipt_open_library')} {index + 1}
                </Link>
              ))}
            </p>
          ) : null}
          {receipt.ref ? (
            <p className="mt-1 text-muted-foreground">
              <code>{receipt.ref}</code>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
