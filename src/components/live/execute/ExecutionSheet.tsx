'use client';

// One Execution in full, beside the tab: what it changes (each step's exact before → after), its
// checks, what it costs, who asked and who approved, and the log. From here a plan is sent for
// approval, approved (with the note a red check needs), run, retried step by step, undone step by
// step, a person's task marked done, and its result measured. A read-only item (an Optimizer
// change, a decided Recommended action) is shown, never run.

import {
  type Execution,
  type ExecutionStep,
  executionHasRed,
  executionMoneyCurrency,
} from '@continuum/contracts';
import { useState } from 'react';
import { Check, Play, RotateCcw, Undo2 } from '@/components/icons';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useExecution } from './api';
import { useExecuteCopy, useExecuteLocale } from './copy';
import { dayMonth, dayTime, diffRowWords, metricValue } from './format';
import { canUndo, checkNameKeyOf, setAsideLineOf } from './model';
import { CreditsChip, InternalChip, OriginChip, type Runner, StatusPill } from './parts';
import { exButton, exStatus } from './styles';

const H4 =
  'm-0 text-[10px] font-semibold tracking-[0.06em] text-[var(--live-chrome-ink-muted)] uppercase';
const BOX =
  'grid gap-[8px] rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[10px]';

function StepRow({
  execution,
  step,
  setAside,
  runner,
}: {
  execution: Execution;
  step: ExecutionStep;
  /** The plan was set aside (expired, replaced, no longer applies, discarded). */
  setAside: boolean;
  runner: Runner;
}) {
  const copy = useExecuteCopy();
  const locale = useExecuteLocale();
  // A plan set aside offers nothing (the server refuses each with 409), its steps included.
  const writable = !execution.readOnly && !setAside;
  // A step of a plan set aside that had not run never will: «No se aplicó», not «Pendiente».
  const notApplied = setAside && (step.status === 'pending' || step.status === 'waiting');
  return (
    <li className={BOX} data-testid="execute-step" data-step-status={step.status}>
      <div className="flex flex-wrap items-center gap-[6px]">
        <b className="min-w-0 flex-1 font-semibold">{step.title}</b>
        <span
          className={exStatus(
            notApplied
              ? 'aside'
              : step.status === 'done'
                ? 'hecho'
                : step.status === 'failed'
                  ? 'bloq'
                  : step.status === 'running' || step.status === 'waiting'
                    ? 'curso'
                    : 'pend',
          )}
          data-testid="execute-step-status"
          data-step-pill={notApplied ? 'not_applied' : step.status}
        >
          {notApplied ? copy.stepNotApplied : copy.stepStatus[step.status]}
        </span>
      </div>
      <span className="text-[11px] text-[var(--live-chrome-ink-muted)]">
        {copy.kind[step.kind]}
        {step.diff.target ? ` · ${step.diff.target.name}` : ''}
        {step.credits > 0 ? ` · ${copy.credits(step.credits)}` : ''}
      </span>
      {step.diff.rows.length > 0 ? (
        <ul
          className="m-0 grid list-none gap-[2px] p-0 text-[11.5px]"
          data-testid="execute-step-diff"
        >
          {step.diff.rows.map((row) => {
            const said = diffRowWords(row, step.diff.target, locale);
            return (
              <li key={row.field} className="flex flex-wrap gap-[6px]">
                <span className="text-[var(--live-chrome-ink-muted)]">{said.label}</span>
                <span className="tabular-nums line-through decoration-[var(--live-chrome-ink-faint)]">
                  {said.before}
                </span>
                <span aria-hidden="true">→</span>
                <b className="font-semibold tabular-nums">{said.after}</b>
              </li>
            );
          })}
        </ul>
      ) : null}
      {step.params.kind === 'human_task' ? (
        <p className="m-0 text-[11.5px] whitespace-pre-wrap text-[var(--live-chrome-ink-muted)]">
          {step.params.owner.name} · {step.params.instructions}
        </p>
      ) : null}
      {step.result ? (
        <p className="m-0 text-[11.5px] text-[var(--live-chrome-good)]">{step.result.summary}</p>
      ) : null}
      {step.error ? (
        <p
          className="m-0 text-[11.5px] text-[var(--live-chrome-bad)]"
          role="alert"
          data-testid="execute-step-error"
        >
          {step.error.message}
        </p>
      ) : null}
      {writable ? (
        <div className="flex flex-wrap items-center gap-[6px]">
          {step.status === 'failed' ? (
            <button
              type="button"
              className={exButton('out')}
              onClick={() =>
                void runner.run(
                  { kind: 'retry', id: execution.id, stepId: step.id },
                  copy.done.retried,
                )
              }
              disabled={runner.pending}
              data-testid="execute-step-retry"
            >
              <RotateCcw aria-hidden="true" />
              {copy.retry}
            </button>
          ) : null}
          {step.status === 'waiting' && step.params.kind === 'human_task' ? (
            <button
              type="button"
              className={exButton('pri')}
              onClick={() =>
                void runner.run(
                  { kind: 'complete', id: execution.id, stepId: step.id },
                  copy.done.completed,
                )
              }
              disabled={runner.pending}
              data-testid="execute-step-complete"
            >
              <Check aria-hidden="true" />
              {copy.markDone}
            </button>
          ) : null}
          {step.status === 'done' ? (
            step.undo.available ? (
              <button
                type="button"
                className={exButton('quiet')}
                onClick={() =>
                  void runner.run(
                    { kind: 'undo', id: execution.id, stepIds: [step.id] },
                    copy.done.undone,
                  )
                }
                disabled={runner.pending}
                data-testid="execute-step-undo"
              >
                <Undo2 aria-hidden="true" />
                {copy.undo}
              </button>
            ) : (
              <span
                className="text-[11px] text-[var(--live-chrome-ink-faint)]"
                data-testid="execute-step-undo-reason"
              >
                {copy.undoUnavailable}
                {step.undo.reason ? `: ${step.undo.reason}` : ''}
              </span>
            )
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function ExecutionSheet({
  brandId,
  executionId,
  fallback,
  canApprove,
  canPropose,
  runner,
  onClose,
}: {
  brandId: string;
  executionId: string | null;
  /** The list's copy, drawn until the full read (with its log) lands; a mirror has only this. */
  fallback: Execution | null;
  canApprove: boolean;
  canPropose: boolean;
  runner: Runner;
  onClose: () => void;
}) {
  const copy = useExecuteCopy();
  const locale = useExecuteLocale();
  const read = useExecution(brandId, fallback && !fallback.readOnly ? executionId : null);
  const execution = read.data?.execution ?? fallback;
  const events = read.data?.events ?? [];
  const [note, setNote] = useState('');
  const red = execution ? executionHasRed(execution) : false;
  const money = execution ? executionMoneyCurrency(execution) : null;
  const noteReady = !red || note.trim().length >= 10;
  // Set aside (expired, replaced, no longer applies, discarded): it says why and offers no action,
  // since the server refuses each with 409.
  const setAside = execution ? setAsideLineOf(execution, locale, copy) : null;
  const now = Date.now();
  const measureDue =
    execution?.status === 'done' &&
    execution.measurements.some((m) => m.measuredAt === null && Date.parse(m.dueAt) <= now);
  const approve = (execute: boolean) => {
    if (!execution) return;
    void runner.run(
      {
        kind: 'approve',
        id: execution.id,
        execute,
        ...(red ? { exceptionNote: note.trim() } : {}),
      },
      execute ? copy.done.ran : copy.done.scheduled,
    );
  };

  return (
    <Sheet open={executionId !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto bg-[var(--live-chrome-side)] text-[12.5px] text-[var(--live-chrome-ink)] sm:max-w-[440px]"
        data-testid="execute-sheet"
      >
        {execution ? (
          <>
            <SheetHeader className="gap-[6px] border-b border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)]">
              <span className={H4}>{copy.detailTitle}</span>
              <SheetTitle className="text-[15px] leading-[1.3] font-semibold">
                {execution.title}
              </SheetTitle>
              <div className="flex flex-wrap items-center gap-[6px]">
                {setAside ? (
                  <span
                    className={exStatus('aside')}
                    data-status="set_aside"
                    data-testid="execute-sheet-status"
                  >
                    {copy.setAside[execution.approval.discardReason?.code ?? 'discarded']}
                  </span>
                ) : (
                  <StatusPill status={execution.status} />
                )}
                <OriginChip source={execution.source} />
                <InternalChip execution={execution} />
                <CreditsChip execution={execution} />
              </div>
              {execution.summary ? (
                <SheetDescription className="text-[12px] text-[var(--live-chrome-ink-muted)]">
                  {execution.summary}
                </SheetDescription>
              ) : null}
            </SheetHeader>
            <div className="grid gap-[14px] p-[14px]">
              {execution.readOnly ? (
                <p className="m-0 rounded-[8px] bg-[var(--live-chrome-neutral-soft)] px-[10px] py-[8px] text-[11.5px] text-[var(--live-chrome-ink-muted)]">
                  {copy.readOnly}
                </p>
              ) : null}
              {execution.expectedImpact ? (
                <div className="grid gap-[2px]">
                  <span className={H4}>{copy.expectedImpact}</span>
                  <span>{execution.expectedImpact.text}</span>
                </div>
              ) : null}
              {!execution.readOnly ? (
                <div className="grid gap-[2px] text-[11.5px]" data-testid="execute-sheet-credits">
                  <span>
                    {execution.credits.unmetered
                      ? copy.creditsUnmetered
                      : execution.credits.total === 0
                        ? copy.creditsFree
                        : copy.creditsEstimate(execution.credits.total)}
                    {!execution.credits.unmetered && execution.credits.balance !== null
                      ? ` · ${copy.creditsBalance(Math.floor(execution.credits.balance))}`
                      : ''}
                  </span>
                  {execution.credits.affordable === false ? (
                    <span className="font-semibold text-[var(--live-chrome-bad)]">
                      {copy.creditsShort}
                    </span>
                  ) : null}
                  {execution.credits.charged > 0 ? (
                    <span className="text-[var(--live-chrome-ink-muted)]">
                      {copy.creditsCharged(execution.credits.charged)}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="grid gap-[6px]">
                <span className={H4}>{copy.steps}</span>
                <ol className="m-0 grid list-none gap-[6px] p-0">
                  {execution.steps.map((step) => (
                    <StepRow
                      key={step.id}
                      execution={execution}
                      step={step}
                      setAside={setAside !== null}
                      runner={runner}
                    />
                  ))}
                </ol>
              </div>
              {execution.checks.length > 0 ? (
                <div className="grid gap-[6px]">
                  <span className={H4}>{copy.checks}</span>
                  <ul className={`${BOX} m-0 list-none`}>
                    {execution.checks.map((check, index) => (
                      <li
                        // biome-ignore lint/suspicious/noArrayIndexKey: a check repeats per step
                        key={`${check.key}-${index}`}
                        className="flex flex-wrap gap-[6px] text-[11.5px]"
                        data-check-status={check.status}
                      >
                        <span
                          className={exStatus(
                            check.status === 'green'
                              ? 'hecho'
                              : check.status === 'red'
                                ? 'bloq'
                                : check.status === 'yellow'
                                  ? 'curso'
                                  : 'pend',
                          )}
                        >
                          {copy.checkName[checkNameKeyOf(check, execution.steps)]}
                        </span>
                        <span className="min-w-0 flex-1 text-[var(--live-chrome-ink-muted)]">
                          {check.reason[locale]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {execution.measurements.length > 0 ? (
                <div className="grid gap-[6px]">
                  <span className={H4}>{copy.measurements}</span>
                  <ul className={`${BOX} m-0 list-none`}>
                    {execution.measurements.map((m) => (
                      <li key={m.horizonDays} className="flex flex-wrap gap-[6px] text-[11.5px]">
                        <b className="font-semibold">{copy.measurementAt(m.horizonDays)}</b>
                        {m.measuredAt ? (
                          <span>
                            {metricValue(m.before, m.metric, locale, money)} →{' '}
                            {metricValue(m.after, m.metric, locale, money)}
                            {m.verdict ? ` · ${copy.verdict[m.verdict]}` : ''}
                          </span>
                        ) : (
                          <span className="text-[var(--live-chrome-ink-muted)]">
                            {copy.measurementDue(dayMonth(m.dueAt, locale))}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {events.length > 0 ? (
                <div className="grid gap-[6px]">
                  <span className={H4}>{copy.log}</span>
                  <ol className={`${BOX} m-0 list-none`} data-testid="execute-log">
                    {events.map((event) => (
                      <li key={event.id} className="grid gap-[1px] text-[11px]">
                        <span className="tabular-nums text-[var(--live-chrome-ink-faint)]">
                          {dayTime(event.at, locale)}
                        </span>
                        <span>{event.detail ?? event.kind}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </div>
            {setAside ? (
              <div
                className="mt-auto border-t border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[14px] text-[12px] text-[var(--live-chrome-ink-muted)]"
                role="status"
                data-testid="execute-sheet-set-aside"
              >
                {setAside}
              </div>
            ) : !execution.readOnly ? (
              <div className="mt-auto grid gap-[8px] border-t border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[14px]">
                {execution.status === 'pending_approval' && canApprove && red ? (
                  <label className="grid gap-[4px] text-[11.5px]">
                    <span className="font-semibold text-[var(--live-chrome-bad)]">
                      {copy.exceptionLabel}
                    </span>
                    <textarea
                      className="min-h-[60px] rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[9px] py-[6px] text-[12px] outline-none focus-visible:border-[var(--live-chrome-accent)]"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder={copy.exceptionPlaceholder}
                      maxLength={1000}
                      data-testid="execute-exception-note"
                    />
                    <span className="text-[var(--live-chrome-ink-muted)]">
                      {copy.exceptionHint}
                    </span>
                  </label>
                ) : null}
                <div className="flex flex-wrap items-center gap-[6px]">
                  {execution.status === 'draft' && canPropose ? (
                    <button
                      type="button"
                      className={exButton('pri')}
                      onClick={() =>
                        void runner.run({ kind: 'submit', id: execution.id }, copy.done.submitted)
                      }
                      disabled={runner.pending}
                      data-testid="execute-sheet-submit"
                    >
                      {copy.submit}
                    </button>
                  ) : null}
                  {execution.status === 'pending_approval' && canApprove ? (
                    <>
                      <button
                        type="button"
                        className={exButton('pri')}
                        onClick={() => approve(true)}
                        disabled={runner.pending || !noteReady}
                        data-testid="execute-sheet-approve-run"
                      >
                        <Play aria-hidden="true" />
                        {copy.approveAndRun}
                      </button>
                      <button
                        type="button"
                        className={exButton('plain')}
                        onClick={() => approve(false)}
                        disabled={runner.pending || !noteReady}
                        data-testid="execute-sheet-approve"
                      >
                        {copy.approve}
                      </button>
                    </>
                  ) : null}
                  {execution.status === 'scheduled' && canApprove ? (
                    <button
                      type="button"
                      className={exButton('pri')}
                      onClick={() =>
                        void runner.run({ kind: 'execute', id: execution.id }, copy.done.ran)
                      }
                      disabled={runner.pending}
                      data-testid="execute-sheet-run"
                    >
                      <Play aria-hidden="true" />
                      {copy.runNow}
                    </button>
                  ) : null}
                  {canUndo(execution) && execution.status !== 'running' ? (
                    <button
                      type="button"
                      className={exButton('plain')}
                      onClick={() =>
                        void runner.run({ kind: 'undo', id: execution.id }, copy.done.undone)
                      }
                      disabled={runner.pending}
                      data-testid="execute-sheet-undo"
                    >
                      <Undo2 aria-hidden="true" />
                      {copy.undoAll}
                    </button>
                  ) : null}
                  {measureDue ? (
                    <button
                      type="button"
                      className={exButton('plain')}
                      onClick={() =>
                        void runner.run({ kind: 'measure', id: execution.id }, copy.done.measured)
                      }
                      disabled={runner.pending}
                      data-testid="execute-sheet-measure"
                    >
                      {copy.measureNow}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <SheetHeader>
            <SheetTitle>{copy.detailTitle}</SheetTitle>
          </SheetHeader>
        )}
      </SheetContent>
    </Sheet>
  );
}
