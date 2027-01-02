'use client';

// "Recommended actions" on the canvas (owner decision 2026-12-14): the single approval queue. Every
// change an AI recommends — an Optimizer recommendation, a Scout rule, a post ready to publish, a
// change a chat previewed — is listed here, and nothing changes an account until the person
// approves it. Each row opens to say what it does, on which campaign or ad set, why, its expected
// gain or saving, and what happens if it is not done. One, several or all can be approved; what
// was approved is listed under the queue with its result and Undo. The same queue is the inbox
// sheet's and the MCP's (live_manage list_actions / decide_actions / undo_action), decided through
// the same routes.

import type {
  LiveActionOutcome,
  LiveApprovalsWaiting,
  LiveInboxAction,
} from '@continuum/contracts';
import { liveActionPreviewOf } from '@continuum/contracts';
import { useMemo, useState } from 'react';
import { Check, ChevronDown, CirclePause, Undo2 } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { useLivePaused } from '../ahora/paused';
import { liveErrorText } from '../errorCopy';
import { LIVE_OPEN_INBOX_EVENT } from '../organic/api';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { prelaunchTargetOfAction } from './ActionCard';
import { ActionChanges, ActionImpact, ActionRevert, ActionSpend } from './ActionPreview';
import {
  useApproveAction,
  useBulkDecide,
  useInboxCount,
  useInboxList,
  useInboxRealtime,
  useRevertAction,
} from './api';
import { type InboxLocale, inboxCopyFor, useInboxCopy, useInboxLocale } from './copy';
import { canDecide, formatFigure } from './format';

/** Decided changes shown under the queue, newest first. */
const APPLIED_SHOWN = 5;

const COPY = {
  es: {
    waiting: (n: number) =>
      n === 1 ? '1 acción espera tu aprobación' : `${n} acciones esperan tu aprobación`,
    made: {
      posts: ['publicación', 'publicaciones'],
      optimizer: 'del Optimizer',
      executions: 'en Ejecutar',
      other: 'más',
      and: 'y',
    },
    nothingChanges: 'Nada cambia en tus cuentas hasta que lo apruebas.',
    approve: 'Aprobar',
    paused: 'En pausa',
    approving: 'Aprobando…',
    approveSelected: (n: number) => `Aprobar seleccionadas (${n})`,
    approveAll: 'Aprobar todas',
    review: 'Revisar en la bandeja',
    what: 'Qué hace',
    where: 'Dónde',
    why: 'Por qué',
    expected: 'Ganancia o ahorro esperado',
    noExpected: 'Sin estimación de impacto.',
    ifNot: 'Si no se hace',
    ifNotWith: (figure: string) =>
      `La cuenta sigue igual y no se obtiene el impacto estimado (${figure}).`,
    ifNotPlain: 'La cuenta sigue igual: nada cambia sin tu aprobación.',
    empty: 'No hay ninguna acción recomendada esperando tu aprobación.',
    emptyButExecute: (n: number) =>
      n === 1
        ? 'Aquí no queda nada por aprobar. 1 acción espera tu aprobación en Ejecutar.'
        : `Aquí no queda nada por aprobar. ${n} acciones esperan tu aprobación en Ejecutar.`,
    failed: 'No se pudo leer la cola de aprobación.',
    retry: 'Reintentar',
    applied: 'Aprobadas',
    undo: 'Deshacer',
    undoing: 'Deshaciendo…',
    /** «aplicadas» only for changes read back on the platform (QE-03). */
    result: ({ applied, scheduled, sent, approved, failed }: DecisionCount) =>
      `${[
        applied > 0 ? `${applied} ${applied === 1 ? 'aplicada' : 'aplicadas'}` : null,
        scheduled > 0 ? `${scheduled} ${scheduled === 1 ? 'programada' : 'programadas'}` : null,
        sent > 0 ? `${sent} ${sent === 1 ? 'enviada' : 'enviadas'} sin confirmar` : null,
        approved > 0 ? `${approved} ${approved === 1 ? 'aprobada' : 'aprobadas'}` : null,
        failed > 0 ? `${failed} sin aplicar` : null,
      ]
        .filter(Boolean)
        .join(', ')}.`,
    readOnly: 'Tu rol puede leer estas acciones, pero no aprobarlas.',
  },
  en: {
    waiting: (n: number) =>
      n === 1 ? '1 action waits for your approval' : `${n} actions wait for your approval`,
    made: {
      posts: ['post', 'posts'],
      optimizer: 'from the Optimizer',
      executions: 'in Execute',
      other: 'more',
      and: 'and',
    },
    nothingChanges: 'Nothing changes on your accounts until you approve it.',
    approve: 'Approve',
    paused: 'Paused',
    approving: 'Approving…',
    approveSelected: (n: number) => `Approve selected (${n})`,
    approveAll: 'Approve all',
    review: 'Review in the inbox',
    what: 'What it does',
    where: 'Where',
    why: 'Why',
    expected: 'Expected gain or saving',
    noExpected: 'No impact estimate.',
    ifNot: 'If not done',
    ifNotWith: (figure: string) =>
      `The account stays as it is and the estimated impact (${figure}) is not captured.`,
    ifNotPlain: 'The account stays as it is: nothing changes without your approval.',
    empty: 'No recommended action is waiting for your approval.',
    emptyButExecute: (n: number) =>
      n === 1
        ? 'Nothing left to approve here. 1 action waits for your approval in Execute.'
        : `Nothing left to approve here. ${n} actions wait for your approval in Execute.`,
    failed: 'The approval queue could not be read.',
    retry: 'Retry',
    applied: 'Approved',
    undo: 'Undo',
    undoing: 'Undoing…',
    result: ({ applied, scheduled, sent, approved, failed }: DecisionCount) =>
      `${[
        applied > 0 ? `${applied} applied` : null,
        scheduled > 0 ? `${scheduled} scheduled` : null,
        sent > 0 ? `${sent} sent, not confirmed` : null,
        approved > 0 ? `${approved} approved` : null,
        failed > 0 ? `${failed} not applied` : null,
      ]
        .filter(Boolean)
        .join(', ')}.`,
    readOnly: 'Your role can read these actions, but not approve them.',
  },
} as const;

export type RecommendedActionsCopy = (typeof COPY)[InboxLocale];

export function recommendedActionsCopy(locale: InboxLocale): RecommendedActionsCopy {
  return COPY[locale];
}

/** What the total is made of: "31 publicaciones, 11 del Optimizer, 2 en Ejecutar y 1 más". */
export function waitingBreakdown(
  waiting: LiveApprovalsWaiting,
  { made }: RecommendedActionsCopy,
): string {
  const parts = [
    waiting.posts > 0 ? `${waiting.posts} ${made.posts[waiting.posts === 1 ? 0 : 1]}` : null,
    waiting.optimizer > 0 ? `${waiting.optimizer} ${made.optimizer}` : null,
    waiting.executions > 0 ? `${waiting.executions} ${made.executions}` : null,
    waiting.other > 0 ? `${waiting.other} ${made.other}` : null,
  ].filter((part): part is string => part !== null);
  const last = parts.pop() ?? '';
  return parts.length > 0 ? `${parts.join(', ')} ${made.and} ${last}` : last;
}

/** The actions "Approve all" decides: the ones this person may decide that need no per-item review. */
/** Decisions as the summary counts them. */
export type DecisionCount = {
  applied: number;
  scheduled: number;
  sent: number;
  approved: number;
  failed: number;
};

/**
 * «Aplicada» only when the change ran and the platform was read back (the outcome's `verified`), or
 * when it changes nothing on a platform; one that ran unread was sent, not confirmed (QE-03). One
 * that only put a draft on the planner's clock, read back there, is «programada» (RR2).
 */
export function decisionCount(
  outcomes: readonly LiveActionOutcome[],
  actions: readonly Pick<LiveInboxAction, 'id' | 'writesPlatform'>[],
): DecisionCount {
  const onPlatform = new Set(actions.filter((a) => a.writesPlatform).map((a) => a.id));
  const count: DecisionCount = { applied: 0, scheduled: 0, sent: 0, approved: 0, failed: 0 };
  for (const outcome of outcomes) {
    if (!outcome.ok) count.failed += 1;
    else if (outcome.status !== 'executed') count.approved += 1;
    else if (outcome.scheduledFor) count.scheduled += 1;
    else if (outcome.verified === true || !onPlatform.has(outcome.id)) count.applied += 1;
    else count.sent += 1;
  }
  return count;
}

export function bulkApprovable(
  actions: readonly LiveInboxAction[],
  access: { canApprove: boolean; canApproveAdmin: boolean },
): string[] {
  return actions
    .filter((action) => canDecide(action, access) && prelaunchTargetOfAction(action) === null)
    .map((action) => action.id);
}

/** What happens if the change is not made: the account stays as it is, and what that forgoes. */
export function ifNotDone(
  action: LiveInboxAction,
  copy: RecommendedActionsCopy,
  format: (figure: NonNullable<LiveInboxAction['projectedImpact']>['figures'][number]) => string,
): string {
  const figure = action.projectedImpact?.figures[0];
  return figure ? copy.ifNotWith(format(figure)) : copy.ifNotPlain;
}

/** A paid button while the brand's paid features wait for it to pay (S5): it says so and waits. */
function PausedButton({ label }: { label: string }) {
  return (
    <Button
      className="border-warning/40 text-warning"
      data-testid="recommended-action-paused"
      disabled
      size="xs"
      variant="outline"
    >
      <CirclePause />
      {label}
    </Button>
  );
}

function openInbox() {
  window.dispatchEvent(new Event(LIVE_OPEN_INBOX_EVENT));
}

function ActionRow({
  action,
  decidable,
  bulk,
  selected,
  onSelect,
  onApprove,
  busy,
  problem,
}: {
  action: LiveInboxAction;
  decidable: boolean;
  bulk: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onApprove: () => void;
  busy: boolean;
  problem: string | null;
}) {
  const inbox = useInboxCopy();
  const locale = useInboxLocale();
  const copy = recommendedActionsCopy(locale);
  const paused = useLivePaused();
  const [open, setOpen] = useState(false);
  const preview = liveActionPreviewOf(action);
  const format = (figure: Parameters<typeof formatFigure>[0]) =>
    formatFigure(figure, locale, inbox);
  const headline = action.projectedImpact?.figures[0];
  return (
    <li
      className="rounded-lg border border-border/70 px-2.5 py-2"
      data-testid="recommended-action"
      data-action-id={action.id}
      data-open={open ? 'true' : undefined}
    >
      <div className="flex min-w-0 items-start gap-2">
        {bulk ? (
          <Checkbox
            aria-label={action.title}
            checked={selected}
            className="mt-0.5"
            data-testid="recommended-action-select"
            onCheckedChange={(value) => onSelect(value === true)}
          />
        ) : null}
        <button
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-start gap-1.5 text-left"
          data-testid="recommended-action-toggle"
          onClick={() => setOpen((held) => !held)}
          type="button"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn('mt-0.5 size-3.5 shrink-0 transition-transform', open && 'rotate-180')}
          />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium leading-snug">{action.title}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {inbox.platform(action.target.platform)} · {inbox.level(action.target.level)} ·{' '}
              {action.target.name}
              {headline ? ` · ${format(headline)}` : ''}
            </span>
          </span>
        </button>
        {decidable && paused ? (
          <PausedButton label={copy.paused} />
        ) : decidable ? (
          <Button
            data-testid="recommended-action-approve"
            disabled={busy}
            onClick={onApprove}
            size="xs"
          >
            <Check />
            {busy ? copy.approving : copy.approve}
          </Button>
        ) : (
          <Button
            data-testid="recommended-action-review"
            onClick={openInbox}
            size="xs"
            variant="ghost"
          >
            {copy.review}
          </Button>
        )}
      </div>
      {open ? (
        <dl className="mt-2 space-y-2 pl-6 text-xs" data-testid="recommended-action-detail">
          <div>
            <dt className="font-medium text-muted-foreground">{copy.what}</dt>
            <dd>
              <ActionChanges changes={preview.changes} rowTestId="recommended-action-change" />
            </dd>
          </div>
          <div>
            <dt className="font-medium text-muted-foreground">{copy.where}</dt>
            <dd data-testid="recommended-action-where">
              {inbox.platform(action.target.platform)} · {inbox.level(action.target.level)} ·{' '}
              {action.target.name}
            </dd>
          </div>
          {action.projectedImpact?.text ? (
            <div>
              <dt className="font-medium text-muted-foreground">{copy.why}</dt>
              <dd data-testid="recommended-action-why">{action.projectedImpact.text}</dd>
            </div>
          ) : null}
          <div>
            <dt className="font-medium text-muted-foreground">{copy.expected}</dt>
            <dd>
              <ActionImpact
                formatFigure={format}
                impact={preview.impact}
                noImpact={copy.noExpected}
              />
              <ActionSpend spend={preview.spend} />
            </dd>
          </div>
          <div>
            <dt className="font-medium text-muted-foreground">{copy.ifNot}</dt>
            <dd data-testid="recommended-action-if-not">{ifNotDone(action, copy, format)}</dd>
          </div>
          <ActionRevert revert={preview.revert} />
        </dl>
      ) : null}
      {problem ? (
        <p className="mt-1 pl-6 text-xs text-destructive" role="alert">
          {problem}
        </p>
      ) : null}
    </li>
  );
}

function Applied({ brandId }: { brandId: string }) {
  const locale = useInboxLocale();
  const copy = recommendedActionsCopy(locale);
  const history = useInboxList(brandId, 'history', true);
  const revert = useRevertAction(brandId);
  const approve = useApproveAction(brandId);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const applied = (history.data?.actions ?? [])
    .filter((action) => action.status === 'executed')
    .slice(0, APPLIED_SHOWN);
  if (applied.length === 0) return null;
  // Undo is the person's decision: the reverse change is filed and approved in one step.
  const undo = async (action: LiveInboxAction) => {
    setUndoing(action.id);
    setProblem(null);
    try {
      const reverse = await revert.mutateAsync(action.id);
      const decided = await approve.mutateAsync({ id: reverse.action.id });
      if (!decided.outcome.ok) setProblem(decided.outcome.error ?? decided.outcome.code ?? null);
    } catch (error) {
      setProblem(liveErrorText(error, locale, copy.failed));
    } finally {
      setUndoing(null);
    }
  };
  return (
    <section
      className="space-y-1.5 border-t border-border/60 pt-2"
      data-testid="recommended-applied"
    >
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {copy.applied}
      </h3>
      {problem ? (
        <p className="text-xs text-destructive" role="alert">
          {problem}
        </p>
      ) : null}
      <ul className="space-y-1">
        {applied.map((action) => (
          <li
            className="flex min-w-0 items-start justify-between gap-2 text-xs"
            data-testid="recommended-applied-row"
            key={action.id}
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{action.title}</span>
              {action.receipt?.summary ? (
                <span className="block truncate text-muted-foreground">
                  {action.receipt.summary}
                </span>
              ) : null}
            </span>
            {action.receipt?.revertPayload && history.data?.access.canApprove ? (
              <Button
                data-testid="recommended-applied-undo"
                disabled={undoing !== null}
                onClick={() => void undo(action)}
                size="xs"
                variant="ghost"
              >
                <Undo2 />
                {undoing === action.id ? copy.undoing : copy.undo}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RecommendedActions({ brandId }: { brandId: string }) {
  const locale = useInboxLocale();
  const copy = recommendedActionsCopy(locale);
  const inboxCopy = inboxCopyFor(locale);
  const paused = useLivePaused();
  useInboxRealtime(brandId);
  const list = useInboxList(brandId, 'pending', true);
  const waiting = useInboxCount(brandId).data?.waiting;
  const approve = useApproveAction(brandId);
  const bulk = useBulkDecide(brandId);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<string | null>(null);
  const data = list.data;
  const approvable = useMemo(() => (data ? bulkApprovable(data.actions, data.access) : []), [data]);

  // Live's one loading state: the shape of two rows and the line that says what is being read.
  if (list.isLoading)
    return (
      <LiveLoading
        className="gap-2"
        data-testid="recommended-actions-loading"
        label={inboxCopy.loading}
        line={inboxCopy.loading}
      >
        <LiveShimmer className="h-10" />
        <LiveShimmer className="h-10" />
      </LiveLoading>
    );
  if (list.error)
    return (
      <LiveError onRetry={() => void list.refetch()} reason={copy.failed} retryLabel={copy.retry} />
    );
  if (!data) return null;

  const record = (outcomes: readonly LiveActionOutcome[]) => {
    setProblems((held) => {
      const next = { ...held };
      for (const outcome of outcomes) {
        if (outcome.ok) delete next[outcome.id];
        else next[outcome.id] = outcome.error ?? outcome.code ?? copy.failed;
      }
      return next;
    });
    setSummary(copy.result(decisionCount(outcomes, data.actions)));
  };
  const approveOne = async (id: string) => {
    setBusy(id);
    try {
      record([(await approve.mutateAsync({ id })).outcome]);
    } catch (error) {
      setProblems((held) => ({
        ...held,
        [id]: liveErrorText(error, locale, copy.failed),
      }));
    } finally {
      setBusy(null);
    }
  };
  const approveMany = async (ids: string[]) => {
    if (ids.length === 0) return;
    const result = await bulk.mutateAsync({ ids, decision: 'approve' });
    record(result.results);
    setSelected(new Set());
  };
  const chosen = [...selected].filter((id) => approvable.includes(id));

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="recommended-actions">
      {data.actions.length === 0 ? (
        <LiveEmpty
          className="text-sm"
          inline
          message={
            waiting && waiting.executions > 0
              ? copy.emptyButExecute(waiting.executions)
              : copy.empty
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground" data-testid="recommended-waiting">
                {copy.waiting(waiting?.total ?? data.pending)}
              </span>
              {waiting ? (
                <span data-testid="recommended-waiting-parts">
                  {`: ${waitingBreakdown(waiting, copy)}`}
                </span>
              ) : null}
              {'. '}
              {data.access.canApprove ? copy.nothingChanges : copy.readOnly}
            </p>
            {approvable.length > 0 && paused ? (
              <PausedButton label={copy.paused} />
            ) : approvable.length > 0 ? (
              <span className="flex items-center gap-1.5">
                {chosen.length > 0 ? (
                  <Button
                    data-testid="recommended-approve-selected"
                    disabled={bulk.isPending}
                    onClick={() => void approveMany(chosen)}
                    size="xs"
                    variant="outline"
                  >
                    {copy.approveSelected(chosen.length)}
                  </Button>
                ) : null}
                <Button
                  data-testid="recommended-approve-all"
                  disabled={bulk.isPending}
                  onClick={() => void approveMany(approvable)}
                  size="xs"
                >
                  {bulk.isPending ? copy.approving : copy.approveAll}
                </Button>
              </span>
            ) : null}
          </div>
          {summary ? (
            <p className="text-xs text-muted-foreground" role="status">
              {summary}
            </p>
          ) : null}
          <ul className="space-y-1.5">
            {data.actions.map((action) => {
              const inBulk = approvable.includes(action.id);
              return (
                <ActionRow
                  action={action}
                  bulk={inBulk}
                  busy={busy === action.id}
                  decidable={inBulk}
                  key={action.id}
                  onApprove={() => void approveOne(action.id)}
                  onSelect={(on) =>
                    setSelected((held) => {
                      const next = new Set(held);
                      if (on) next.add(action.id);
                      else next.delete(action.id);
                      return next;
                    })
                  }
                  problem={problems[action.id] ?? null}
                  selected={selected.has(action.id)}
                />
              );
            })}
          </ul>
        </>
      )}
      <Applied brandId={brandId} />
    </div>
  );
}
