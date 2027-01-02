'use client';

// The Ejecutar card in the Live chat: the change Jaina proposed (the `data-jaina-execution-plan`
// part, parsed with liveExecutionPlanFrameSchema), with each step's exact before → after. Approving
// it applies it on the platform, reads it back and says so (spec 2026-12-25 §1):
//
//   Por aprobar      "Aplicar en Meta/Google" → POST /:id/approve {execute: true}; a change with
//                    no way back asks a second time on the card. "Ajustar" → PATCH /:id.
//                    "Descartar" → POST /:id/discard.
//   Aplicando…       the run is going: the card re-reads the plan until it ends.
//   Espera a un administrador   a member approved a change only an admin may make: a yellow box
//                    with why (the steps' access checks), that nothing changed, and who approved
//                    it when the server names them; an admin sees "Aprobar como administrador".
//   Aplicado en Meta only once the platform's own read matched: "Confirmado al releer · 14:05",
//                    then "Deshacer" (or "Pausar" for a Google creation).
//   Enviado · sin confirmar   the platform took it and nothing read it back (QE-02): never
//                    "Aplicado"; "Deshacer" stays.
//   No se aplicó     the platform's reason, "Reintentar", and the way back for what did apply.
//   Deshecho (read back) · Deshacer enviado · sin confirmar · Pendiente de Ana · Hecha · Descartado
//
// The card speaks the brand's language (Execution.language), whoever reads it (owner, 2026-12-28).
// The part is not replayed on a reload, so the tab is where the plan stays.

import {
  type Execution,
  type ExecutionCardState,
  type ExecutionStep,
  executionCardLabel,
  executionCardStateOf,
  executionHasRed,
  executionLanguageOf,
  executionPlatformOf,
  executionSettledNoteOf,
  executionWaitNoteOf,
  executionStepConfirmed,
  isPlannerFixStep,
  type LiveExecutionPlanFrame,
  liveExecutionPlanFrameSchema,
} from '@continuum/contracts';
import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Circle,
  Coins,
  Eye,
  ListChecks,
  Lock,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  ShieldAlert,
  Spinner,
  UserRound,
  X,
} from '@/components/icons';
import { useHydrated } from '@/hooks/useHydrated';
import { useLiveContext } from '../shell/LiveContext';
import { type ExecuteErrorCode, useExecution } from './api';
import { cardCopyFor, cardDateOf, cardTimeOf } from './cardCopy';
import { executeCopyFor } from './copy';
import { openExecute } from './events';
import { diffRowWords } from './format';
import { shortNameOf } from './model';
import { InternalChip, OriginChip, useExecuteRunner } from './parts';
import { isPortfolioPlan, PortfolioPlanCard } from './PortfolioPlanCard';
import { EX_LINK, exButton, exStatus, type StatusTone } from './styles';

const MAX_STEPS = 3;
const MAX_ROWS = 2;

const STATE_TONE: Record<ExecutionCardState, StatusTone> = {
  to_approve: 'pend',
  applying: 'curso',
  waiting_admin: 'curso',
  applied: 'hecho',
  sent_unconfirmed: 'curso',
  not_applied: 'bloq',
  undone: 'pend',
  undo_unconfirmed: 'curso',
  task_open: 'prog',
  task_done: 'hecho',
  discarded: 'pend',
};

const PLATFORM_NAME = { meta: 'Meta', google: 'Google' } as const;

const isPlatformStep = (step: ExecutionStep) => step.kind === 'platform_change';
const firstTask = (execution: Execution) =>
  execution.steps.find((step) => step.params.kind === 'human_task');
const ownerOf = (execution: Execution) => {
  const task = firstTask(execution);
  return task?.params.kind === 'human_task' ? task.params.owner.name : null;
};

/**
 * Why an admin must approve it, in the card's language: each step that needs one carries a yellow
 * access check the server wrote in both languages. (`approval.adminReasons` is English only.)
 */
export function adminWhyOf(execution: Execution, language: 'es' | 'en'): string[] {
  const reasons = execution.steps.flatMap((step) =>
    step.checks
      .filter((check) => check.key === 'access' && check.status === 'yellow')
      .map((check) => check.reason[language].trim()),
  );
  return [...new Set(reasons.filter(Boolean))];
}

/** The refusals that say the plan left the board since the card was drawn. */
const LEFT_REFUSALS: readonly ExecuteErrorCode[] = [
  'expired',
  'replaced',
  'no_longer_applies',
  'discarded',
];

/**
 * The chat's part, parsed at the boundary: a frame that does not read draws nothing. A plan whose
 * one step is an Optimizer portfolio draws the «Armar portafolio» layout (PortfolioPlanCard).
 */
export function ExecutionPlanCard({ data }: { data: unknown }) {
  const frame = liveExecutionPlanFrameSchema.safeParse(data);
  if (!frame.success) return null;
  return isPortfolioPlan(frame.data.execution) ? (
    <PortfolioPlanCard frame={frame.data} />
  ) : (
    <PlanCard frame={frame.data} />
  );
}

function PlanCard({ frame }: { frame: LiveExecutionPlanFrame }) {
  const { brandId } = useLiveContext();
  const runner = useExecuteRunner(brandId);
  const [answer, setAnswer] = useState<Execution | null>(null);
  const execution = answer ?? frame.execution;
  // "Aplicar" answers once the change is written and read back (seconds; up to ~35 s when the
  // platform holds the object): the card says "Aplicando…" from the click, not from the answer.
  const [sending, setSending] = useState(false);
  const planState = executionCardStateOf(execution);
  const state = sending && planState === 'to_approve' ? 'applying' : planState;
  // The chat holds the plan as it was proposed. A tap the server refuses because the plan left
  // since (it expired, a newer one replaced it, it no longer applies, someone discarded it) makes
  // the card read it again, so it says why instead of keeping its old buttons.
  const leftSince =
    planState !== 'discarded' && runner.refused !== null && LEFT_REFUSALS.includes(runner.refused);
  // While it applies, the card follows the plan (the read polls while something runs).
  const live = useExecution(brandId, planState === 'applying' || leftSince ? execution.id : null);
  useEffect(() => {
    if (live.data?.execution) setAnswer(live.data.execution);
  }, [live.data]);

  const language = executionLanguageOf(execution);
  const words = cardCopyFor(language);
  const copy = executeCopyFor(language);
  // Clock times are the reader's, drawn once hydrated: the server draws in its own time zone, and a
  // time that differs from the browser's makes React throw the server's tree away (readerClock.ts).
  const hydrated = useHydrated();
  const clockOf = (iso: string) => (hydrated ? cardTimeOf(iso, language) : null);
  const platform = executionPlatformOf(execution);
  const where = platform ? PLATFORM_NAME[platform] : null;
  const label = executionCardLabel(state, { language, platform, owner: ownerOf(execution) });

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(execution.title);
  const [summary, setSummary] = useState(execution.summary ?? '');
  const [note, setNote] = useState('');
  const [askNote, setAskNote] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const red = executionHasRed(execution);
  const reds = execution.checks.filter((check) => check.status === 'red').length;
  const asksNote = askNote || runner.refused === 'needs_exception';
  const access = frame.access;
  const canApply =
    frame.actions.includes('approve_and_execute') &&
    access.canApprove &&
    execution.status === 'pending_approval';
  // A plan set aside keeps its status (discarded, expired, replaced): nothing of it is adjusted
  // or discarded again.
  const canAdjust =
    frame.actions.includes('edit') &&
    access.canPropose &&
    !execution.approval.discardedAt &&
    (execution.status === 'pending_approval' || execution.status === 'draft');
  // While it waits for an admin, «Descartar» withdraws it (approve-card mockup) — only when the
  // server says this reader may (approval.withdrawable: its approver or an admin, nothing run yet).
  // A server that does not say so refuses the discard, so the card offers none; nor after a refusal.
  const canWithdraw =
    planState === 'waiting_admin' &&
    frame.actions.includes('discard') &&
    execution.approval.withdrawable === true &&
    runner.refused !== 'already_started' &&
    runner.refused !== 'cannot_withdraw';
  const canDiscard =
    (frame.actions.includes('discard') && access.canApprove && canAdjust) || canWithdraw;
  const noWayBack = execution.steps.some((step) => step.changeClass === 'irreversible');
  const failed = execution.steps.find((step) => step.status === 'failed');
  const doneUndoable = execution.steps.filter(
    (step) => step.status === 'done' && step.undo.available,
  );
  const pauses = doneUndoable.length > 0 && doneUndoable.every((s) => s.undo.verb === 'pause');
  const undonePaused = execution.steps.some((s) => s.status === 'undone' && s.undo.verb === 'pause');
  // An undo that did not go through leaves the step done, with why on it.
  const undoFailed = execution.steps.find((s) => s.status === 'done' && s.error);
  // A platform change is read back on the platform; a planner fix on the planner. "Aplicado" is
  // only ever drawn over such a read (executionCardStateOf), so its line names the read's time.
  const verified = execution.steps
    .filter((step) => isPlatformStep(step) || isPlannerFixStep(step.params))
    .find(executionStepConfirmed)?.result?.verified;
  // Sent and not read back keeps the way back: the change may well have landed (QE-02).
  const undoable = state === 'applied' || state === 'sent_unconfirmed';
  // The approved card (approve-card, 2026-12-28): where the change lands (the platform and the
  // object, under the title; who proposed it keeps its chip), whether it can be undone, how far
  // "Aplicando…" got, and the way to Ejecutar.
  const platformSteps = execution.steps.filter(isPlatformStep);
  const landsOn = where ? (platformSteps[0]?.diff.target ?? null) : null;
  // P3 a (owner 2027-01-01): «Por qué:» with the plan's reason, when the server sends one; a server
  // that does not keeps «Impacto esperado» (the ad account beside the object is the same: optional).
  const why = execution.why?.trim() || null;
  const reversible =
    where !== null &&
    platformSteps.length > 0 &&
    platformSteps.every((s) => s.changeClass === 'reversible' || s.changeClass === 'needs_admin');
  // The write answered and the read-back is what is left (the card follows the plan while it runs).
  const rereading = platformSteps.length > 0 && platformSteps.every((s) => s.status === 'done');
  const backTo = (() => {
    if (undonePaused) return null;
    const rows = platformSteps.flatMap((s) => s.diff.rows.map((row) => ({ row, target: s.diff.target })));
    const only = rows.length === 1 ? rows[0] : undefined;
    return only ? diffRowWords(only.row, only.target, language).before : null;
  })();
  const seesExecute =
    state === 'waiting_admin' ||
    state === 'applied' ||
    state === 'sent_unconfirmed' ||
    state === 'undone' ||
    state === 'undo_unconfirmed';

  const settle = (next: Execution | null) => {
    if (next) setAnswer(next);
    return next;
  };
  const apply = async () => {
    if ((red || asksNote) && note.trim().length < 10) {
      // The Backend would answer 409 needs_exception: ask for the note first.
      setAskNote(true);
      return;
    }
    if (noWayBack && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setSending(true);
    try {
      settle(
        await runner.run({
          kind: 'approve',
          id: execution.id,
          execute: true,
          ...(note.trim() ? { exceptionNote: note.trim() } : {}),
        }),
      );
    } finally {
      setSending(false);
    }
  };
  const save = async () => {
    const next = settle(
      await runner.run({
        kind: 'edit',
        id: execution.id,
        patch: { title: title.trim(), ...(summary.trim() ? { summary: summary.trim() } : {}) },
      }),
    );
    if (next) setEditing(false);
  };

  const field =
    'w-full rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[9px] py-[5px] text-[12.5px] text-[var(--live-chrome-ink)] outline-none focus-visible:border-[var(--live-chrome-accent)]';
  const line = 'm-0 text-[11.5px] text-[var(--live-chrome-ink-muted)]';
  const credits = execution.credits;
  const charges = !credits.unmetered && credits.total > 0;
  const task = firstTask(execution);
  // «Espera a un administrador»: why, in the brand's language, and who approved it. The server
  // names the approver on its reads (approvedByName); a payload without the name leaves the line out.
  const adminWhy = state === 'waiting_admin' ? adminWhyOf(execution, language) : [];
  // «Vence en X h si nadie lo aprueba»: the 48 h restart from the member's approval (F9). It reads
  // the reader's clock, so it is drawn once hydrated, like the clock times above.
  const expires =
    hydrated && state === 'waiting_admin'
      ? executionWaitNoteOf(execution, language, new Date())
      : null;
  const approver = execution.approval.approvedByName?.trim() || null;
  // «Descartado por Ana R.»: a person's «Descartar», when the server names them.
  const discarder = shortNameOf(execution.approval.discardedByName);
  // «(operador)» after the name, when the server sends the approver's role.
  const approverRole = execution.approval.approvedByRole ?? null;

  return (
    <div
      className="grid gap-[8px] rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[10px] text-[12.5px] text-[var(--live-chrome-ink)]"
      data-testid="execution-plan-card"
      data-execution-id={execution.id}
      data-status={execution.status}
      data-card-state={state}
      lang={language}
    >
      <div className="flex flex-wrap items-center gap-[6px]">
        <span className="text-[10px] tracking-[0.07em] text-[var(--live-chrome-ink-muted)] uppercase">
          {state === 'task_open' || state === 'task_done'
            ? words.taskEyebrow
            : where
              ? words.eyebrowOn(where)
              : words.eyebrow}
        </span>
        <span className="flex-1" />
        <span className={exStatus(STATE_TONE[state])} data-testid="execution-plan-state">
          {label}
        </span>
      </div>
      {editing ? (
        <div className="grid gap-[6px]">
          <label className="grid gap-[3px] text-[11px] text-[var(--live-chrome-ink-muted)]">
            {copy.editTitle}
            <input
              className={field}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              data-testid="execution-plan-edit-title"
            />
          </label>
          <label className="grid gap-[3px] text-[11px] text-[var(--live-chrome-ink-muted)]">
            {copy.editSummary}
            <textarea
              className={`${field} min-h-[56px]`}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              maxLength={2000}
            />
          </label>
        </div>
      ) : (
        <div className="grid gap-[3px]">
          <b className="leading-[1.35] font-semibold">{execution.title}</b>
          {/* With «Por qué:» the approved card has no summary line: the reason is said once. */}
          {execution.summary && !why ? <p className={line}>{execution.summary}</p> : null}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-[6px]">
        {landsOn ? (
          <span
            className="flex min-w-0 items-center gap-[6px]"
            data-testid="execution-plan-where"
          >
            <span className="inline-flex h-[20px] items-center gap-[5px] whitespace-nowrap rounded-full bg-[var(--live-chrome-accent-soft)] px-[7px] text-[10.5px] font-semibold text-[var(--live-chrome-accent-ink)]">
              <span aria-hidden="true" className="size-[6px] rounded-full bg-current" />
              {where}
            </span>
            {landsOn.accountName ? (
              <>
                <span
                  className="min-w-0 max-w-[45%] truncate text-[11.5px] text-[var(--live-chrome-ink-muted)]"
                  data-testid="execution-plan-account"
                >
                  {landsOn.accountName}
                </span>
                <span
                  aria-hidden="true"
                  className="text-[11.5px] text-[var(--live-chrome-ink-muted)]"
                >
                  ·
                </span>
              </>
            ) : null}
            <span className="min-w-0 truncate text-[11.5px] text-[var(--live-chrome-ink-muted)]">
              {landsOn.name}
            </span>
          </span>
        ) : null}
        <OriginChip source={execution.source} />
        <InternalChip execution={execution} />
        {reds > 0 ? (
          <span
            className="text-[11px] font-semibold text-[var(--live-chrome-bad)]"
            data-testid="execution-plan-reds"
          >
            {copy.card.redChecks(reds)}
          </span>
        ) : null}
      </div>
      <ol className="m-0 grid list-none gap-[6px] p-0">
        {execution.steps.slice(0, MAX_STEPS).map((step) => (
          <li
            key={step.id}
            className="grid gap-[2px] rounded-[8px] bg-[var(--live-chrome-side)] px-[9px] py-[6px]"
          >
            <span className="font-medium">{step.title}</span>
            {step.diff.rows.slice(0, MAX_ROWS).map((row) => {
              const said = diffRowWords(row, step.diff.target, language);
              // Undone, the row reads the way it went: from the new value back to the old one.
              const back = (state === 'undone' || state === 'undo_unconfirmed') && !undonePaused;
              return (
                <span
                  key={row.field}
                  className="flex flex-wrap gap-[5px] text-[11.5px] tabular-nums"
                  data-testid="execution-plan-diff-row"
                >
                  <span className="text-[var(--live-chrome-ink-muted)]">{said.label}</span>
                  <span className="line-through decoration-[var(--live-chrome-ink-faint)]">
                    {back ? said.after : said.before}
                  </span>
                  <span aria-hidden="true">→</span>
                  <b
                    className={
                      state === 'applied'
                        ? 'font-semibold text-[var(--live-chrome-good)]'
                        : 'font-semibold'
                    }
                  >
                    {back ? said.before : said.after}
                  </b>
                </span>
              );
            })}
          </li>
        ))}
        {execution.steps.length > MAX_STEPS ? (
          <li className="text-[11px] text-[var(--live-chrome-ink-muted)]">
            {copy.card.stepsMore(execution.steps.length - MAX_STEPS)}
          </li>
        ) : null}
      </ol>
      {state === 'to_approve' && why ? (
        <p
          className="m-0 text-[11.5px] text-[var(--live-chrome-ink-muted)]"
          data-testid="execution-plan-why"
        >
          <b className="font-medium text-[var(--live-chrome-ink)]">{copy.card.why}</b> {why}
        </p>
      ) : state === 'to_approve' && execution.expectedImpact ? (
        <p className="m-0 text-[11.5px]">
          <span className="text-[var(--live-chrome-ink-muted)]">{copy.card.impact}: </span>
          <b className="font-semibold text-[var(--live-chrome-good)]">
            {execution.expectedImpact.text}
          </b>
        </p>
      ) : null}
      {state === 'to_approve' ? (
        <div className="flex flex-wrap items-center gap-x-[10px] gap-y-[2px]">
        <p className={line} data-testid="execution-plan-credits">
          {credits.unmetered
            ? copy.creditsUnmetered
            : credits.total === 0
              ? copy.creditsFree
              : copy.creditsEstimate(credits.total)}
          {!credits.unmetered && credits.balance !== null
            ? ` · ${copy.creditsBalance(Math.floor(credits.balance))}`
            : ''}
          {credits.affordable === false ? (
            <b className="ml-[4px] font-semibold text-[var(--live-chrome-bad)]">
              {copy.creditsShort}
            </b>
          ) : null}
        </p>
        {noWayBack ? (
          <span
            className="inline-flex items-center gap-[4px] text-[11.5px] font-semibold text-[var(--live-chrome-bad)]"
            data-testid="execution-plan-reversible"
          >
            <Lock aria-hidden="true" className="size-[12px]" />
            {words.irreversible}
          </span>
        ) : reversible ? (
          <span
            className="inline-flex items-center gap-[4px] text-[11.5px] text-[var(--live-chrome-ink-muted)]"
            data-testid="execution-plan-reversible"
          >
            <RotateCcw aria-hidden="true" className="size-[12px]" />
            {words.reversible}
          </span>
        ) : null}
        </div>
      ) : null}

      {state === 'applying' && where ? (
        <ol
          className="m-0 grid list-none gap-[4px] p-0 text-[11.5px]"
          role="status"
          data-testid="execution-plan-applying"
        >
          <ApplyStep phase="done">{words.stepPreview}</ApplyStep>
          <ApplyStep phase={rereading ? 'done' : 'now'}>{words.stepApply(where)}</ApplyStep>
          <ApplyStep phase={rereading ? 'now' : 'next'}>{words.stepReread(where)}</ApplyStep>
        </ol>
      ) : state === 'applying' ? (
        <p className={line} role="status" data-testid="execution-plan-applying">
          {words.applying('Continuum')}
        </p>
      ) : null}
      {state === 'waiting_admin' ? (
        <div
          className="flex items-start gap-[7px] rounded-[8px] bg-[var(--live-chrome-warn-soft)] px-[9px] py-[7px] text-[11.5px] leading-[1.45] text-[var(--live-chrome-ink)]"
          role="status"
          data-testid="execution-plan-waiting-admin"
        >
          <ShieldAlert
            aria-hidden="true"
            className="mt-px size-[14px] flex-none text-[var(--live-chrome-warn)]"
          />
          <p className="m-0">
            {adminWhy.length > 0
              ? `${adminWhy.join(' ')} ${words.adminNothingChanged(where)}`
              : words.adminWaits(where)}
          </p>
        </div>
      ) : null}
      {state === 'waiting_admin' && expires ? (
        <p className={line} data-testid="execution-plan-expires">
          {expires}
        </p>
      ) : null}
      {state === 'waiting_admin' && (approver || charges) ? (
        <p className="m-0 flex flex-wrap items-center gap-x-[10px] gap-y-[2px] text-[11px] text-[var(--live-chrome-ink-muted)]">
          {approver ? (
            <span className="inline-flex items-center gap-[4px]" data-testid="execution-plan-approved-by">
              <UserRound aria-hidden="true" className="size-[12px]" />
              {words.approvedBy(
                approver,
                execution.approval.approvedAt ? clockOf(execution.approval.approvedAt) : null,
                approverRole,
              )}
            </span>
          ) : null}
          {charges ? (
            <span className="inline-flex items-center gap-[4px]" data-testid="execution-plan-cost">
              <Coins aria-hidden="true" className="size-[12px]" />
              {copy.credits(credits.total)}
            </span>
          ) : null}
        </p>
      ) : null}
      {state === 'applied' ? (
        <p className="m-0 flex flex-wrap items-center gap-x-[10px] gap-y-[2px] text-[11.5px] text-[var(--live-chrome-ink-muted)]">
          <span className="inline-flex items-center gap-[5px]" data-testid="execution-plan-confirmed">
            <Eye aria-hidden="true" className="size-[13px]" />
            {where
              ? words.readBackOn(where, clockOf(verified?.at ?? execution.updatedAt))
              : words.readBack(clockOf(verified?.at ?? execution.updatedAt))}
          </span>
          {!credits.unmetered && credits.total > 0 ? (
            <span className="inline-flex items-center gap-[4px]" data-testid="execution-plan-charged">
              <Coins aria-hidden="true" className="size-[12px]" />
              {copy.credits(credits.total)}
            </span>
          ) : null}
        </p>
      ) : null}
      {state === 'sent_unconfirmed' ? (
        <p className={line} role="status" data-testid="execution-plan-unconfirmed">
          {words.sentUnconfirmed(where ?? 'Continuum')}
        </p>
      ) : null}
      {undoable && undoFailed?.error ? (
        <p
          className="m-0 text-[11.5px] font-medium text-[var(--live-chrome-bad)]"
          role="alert"
          data-testid="execution-plan-undo-failed"
        >
          {undoFailed.error.reason?.[language] ?? words.undoNotApplied}
        </p>
      ) : null}
      {state === 'not_applied' ? (
        <p
          className="m-0 text-[11.5px] font-medium text-[var(--live-chrome-bad)]"
          role="alert"
          data-testid="execution-plan-reason"
        >
          {failed?.error?.reason?.[language] ?? words.notAppliedFallback}
        </p>
      ) : null}
      {state === 'undone' ? (
        <p className={line} data-testid="execution-plan-undone">
          {undonePaused ? words.paused : backTo ? words.undoneTo(backTo) : words.undone}
        </p>
      ) : null}
      {state === 'undo_unconfirmed' ? (
        <p className={line} role="status" data-testid="execution-plan-undo-unconfirmed">
          {words.undoUnconfirmed(where ?? 'Continuum')}
        </p>
      ) : null}
      {state === 'discarded' ? (
        <p className={line} data-testid="execution-plan-discarded">
          {executionSettledNoteOf(execution, language) ??
            (discarder ? words.discardedBy(discarder) : words.discarded)}
        </p>
      ) : null}
      {(state === 'task_open' || state === 'task_done') &&
      task?.params.kind === 'human_task' ? (
        <p className={line} data-testid="execution-plan-due">
          {words.due(cardDateOf(task.params.dueAt, language))}
        </p>
      ) : null}

      {asksNote && canApply ? (
        <label className="grid gap-[4px] text-[11.5px]">
          <span className="font-semibold text-[var(--live-chrome-bad)]">{copy.exceptionLabel}</span>
          <textarea
            className={`${field} min-h-[56px]`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={copy.exceptionPlaceholder}
            maxLength={1000}
            data-testid="execution-plan-exception"
          />
          <span className="text-[var(--live-chrome-ink-muted)]">{copy.exceptionHint}</span>
        </label>
      ) : null}
      {confirming && canApply ? (
        <p
          className="m-0 rounded-[7px] bg-[var(--live-chrome-warn-soft)] px-[9px] py-[6px] text-[11.5px] font-medium text-[var(--live-chrome-warn)]"
          role="alert"
          data-testid="execution-plan-no-way-back"
        >
          {platform === 'google'
            ? words.googleCreateWarning
            : words.irreversibleWarning(where ?? 'Continuum')}
        </p>
      ) : null}

      <Actions>
        {editing ? (
          <>
            <button
              type="button"
              className={exButton('pri')}
              onClick={() => void save()}
              disabled={runner.pending || !title.trim()}
              data-testid="execution-plan-save"
            >
              {copy.save}
            </button>
            <button type="button" className={exButton('quiet')} onClick={() => setEditing(false)}>
              {copy.cancel}
            </button>
          </>
        ) : (
          <>
            {canApply && state === 'to_approve' ? (
              <button
                type="button"
                className={exButton('pri')}
                onClick={() => void apply()}
                disabled={runner.pending || (asksNote && note.trim().length < 10)}
                data-testid="execution-plan-approve-run"
              >
                <Play aria-hidden="true" />
                {confirming ? words.confirmIrreversible : where ? words.apply(where) : words.applyGeneric}
              </button>
            ) : null}
            {canApply && state === 'task_open' ? (
              <button
                type="button"
                className={exButton('pri')}
                onClick={() => void apply()}
                disabled={runner.pending}
                data-testid="execution-plan-approve-run"
              >
                <ListChecks aria-hidden="true" />
                {words.createTask}
              </button>
            ) : null}
            {confirming && canApply ? (
              <button type="button" className={exButton('quiet')} onClick={() => setConfirming(false)}>
                {copy.cancel}
              </button>
            ) : null}
            {state === 'waiting_admin' && access.canApproveAdmin ? (
              <button
                type="button"
                className={exButton('pri')}
                onClick={() =>
                  void runner
                    .run({ kind: 'approve', id: execution.id, execute: true })
                    .then(settle)
                }
                disabled={runner.pending}
                data-testid="execution-plan-admin-approve"
              >
                <Check aria-hidden="true" />
                {words.approveAsAdmin}
              </button>
            ) : null}
            {undoable && access.canApprove && doneUndoable.length > 0 ? (
              <button
                type="button"
                className={exButton('plain')}
                onClick={() =>
                  void runner.run({ kind: 'undo', id: execution.id }).then(settle)
                }
                disabled={runner.pending}
                data-testid="execution-plan-undo"
              >
                {pauses ? <Pause aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                {pauses ? words.pause : words.undo}
              </button>
            ) : null}
            {state === 'not_applied' && access.canApprove && failed ? (
              <button
                type="button"
                className={exButton('pri')}
                onClick={() =>
                  void runner
                    .run({ kind: 'retry', id: execution.id, stepId: failed.id })
                    .then(settle)
                }
                disabled={runner.pending}
                data-testid="execution-plan-retry"
              >
                <RotateCcw aria-hidden="true" />
                {words.retry}
              </button>
            ) : null}
            {state === 'not_applied' && access.canApprove && doneUndoable.length > 0 ? (
              <button
                type="button"
                className={exButton('plain')}
                onClick={() =>
                  void runner
                    .run({
                      kind: 'undo',
                      id: execution.id,
                      stepIds: doneUndoable.map((step) => step.id),
                    })
                    .then(settle)
                }
                disabled={runner.pending}
                data-testid="execution-plan-give-back"
              >
                {words.giveBack}
              </button>
            ) : null}
            {canAdjust && !confirming && !sending ? (
              <button
                type="button"
                className={exButton('quiet')}
                onClick={() => {
                  setTitle(execution.title);
                  setSummary(execution.summary ?? '');
                  setEditing(true);
                }}
                data-testid="execution-plan-edit"
              >
                <Pencil aria-hidden="true" />
                {words.adjust}
              </button>
            ) : null}
            {canDiscard && !confirming && !sending ? (
              <button
                type="button"
                className={exButton('quiet')}
                onClick={() =>
                  void runner.run({ kind: 'discard', id: execution.id }).then(settle)
                }
                disabled={runner.pending}
                data-testid="execution-plan-discard"
              >
                <X aria-hidden="true" />
                {words.discard}
              </button>
            ) : null}
            {seesExecute ? (
              <button
                type="button"
                className={`${EX_LINK} ml-auto`}
                onClick={() => openExecute(execution.id)}
                data-testid="execution-plan-see-execute"
              >
                {words.seeInExecute}
                <ArrowUpRight aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </Actions>
    </div>
  );
}

/** One line of "Aplicando…": done (✓), going now (spinner), or still to come (○). */
function ApplyStep({
  phase,
  children,
}: {
  phase: 'done' | 'now' | 'next';
  children: React.ReactNode;
}) {
  const Icon = phase === 'done' ? Check : phase === 'now' ? Spinner : Circle;
  const tone =
    phase === 'now'
      ? 'font-medium text-[var(--live-chrome-accent-ink)]'
      : phase === 'done'
        ? 'text-[var(--live-chrome-ink)]'
        : 'text-[var(--live-chrome-ink-muted)]';
  return (
    <li className={`flex items-center gap-[6px] ${tone}`} data-phase={phase}>
      <Icon
        aria-hidden="true"
        className={
          phase === 'now'
            ? 'size-[13px] shrink-0 animate-spin motion-reduce:animate-none'
            : phase === 'done'
              ? 'size-[13px] shrink-0 text-[var(--live-chrome-good)]'
              : 'size-[13px] shrink-0'
        }
      />
      {children}
    </li>
  );
}

function Actions({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-[6px] border-t border-[var(--live-chrome-line)] pt-[8px] empty:hidden">
      {children}
    </div>
  );
}
