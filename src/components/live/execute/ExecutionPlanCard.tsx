'use client';

// The Ejecutar card in the Live chat: the plan Jaina proposed (the `data-jaina-execution-plan`
// part, parsed with liveExecutionPlanFrameSchema), with each step's exact before → after, its
// checks, what it costs and what it should do. Its buttons:
//
//   Aprobar y ejecutar  POST /:id/approve {execute: true} (a red check asks for the note first)
//   Mandar a Ejecutar   the plan is already pending approval: it only opens the tab on it
//   Editar              title and summary, PATCH /:id
//
// The part is not replayed on a reload, so the tab is where the plan stays.

import {
  type Execution,
  executionHasRed,
  type LiveExecutionPlanFrame,
  liveExecutionPlanFrameSchema,
} from '@continuum/contracts';
import { useState } from 'react';
import { Pencil, Play, SquareArrowOutUpRight } from '@/components/icons';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveContext } from '../shell/LiveContext';
import { useExecuteCopy } from './copy';
import { openExecute } from './events';
import { InternalChip, OriginChip, StatusPill, useExecuteRunner } from './parts';
import { exButton } from './styles';

const MAX_STEPS = 3;
const MAX_ROWS = 2;

const scalar = (value: string | number | boolean | null) =>
  value === null ? '—' : typeof value === 'boolean' ? (value ? '✓' : '✗') : String(value);

/** The chat's part, parsed at the boundary: a frame that does not read draws nothing. */
export function ExecutionPlanCard({ data }: { data: unknown }) {
  const frame = liveExecutionPlanFrameSchema.safeParse(data);
  return frame.success ? <PlanCard frame={frame.data} /> : null;
}

function PlanCard({ frame }: { frame: LiveExecutionPlanFrame }) {
  const copy = useExecuteCopy();
  const toast = useToastContext();
  const { brandId } = useLiveContext();
  const runner = useExecuteRunner(brandId);
  const [answer, setAnswer] = useState<Execution | null>(null);
  const execution = answer ?? frame.execution;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(execution.title);
  const [summary, setSummary] = useState(execution.summary ?? '');
  const [note, setNote] = useState('');
  const [askNote, setAskNote] = useState(false);
  const red = executionHasRed(execution);
  const reds = execution.checks.filter((check) => check.status === 'red').length;
  const yellows = execution.checks.filter((check) => check.status === 'yellow').length;
  // The card's own checks, or the Backend's word (its checks may be newer than the card's).
  const asksNote = askNote || runner.refused === 'needs_exception';
  const waiting = execution.status === 'pending_approval';
  const canRun =
    frame.actions.includes('approve_and_execute') && frame.access.canApprove && waiting;
  const credits = execution.credits;

  const approveAndRun = async () => {
    if ((red || asksNote) && note.trim().length < 10) {
      // The Backend would answer 409 needs_exception: ask for the note first.
      setAskNote(true);
      return;
    }
    const next = await runner.run(
      {
        kind: 'approve',
        id: execution.id,
        execute: true,
        ...(note.trim() ? { exceptionNote: note.trim() } : {}),
      },
      copy.done.ran,
    );
    if (next) setAnswer(next);
  };
  const save = async () => {
    const next = await runner.run(
      {
        kind: 'edit',
        id: execution.id,
        patch: { title: title.trim(), ...(summary.trim() ? { summary: summary.trim() } : {}) },
      },
      copy.done.saved,
    );
    if (next) {
      setAnswer(next);
      setEditing(false);
    }
  };
  const sendToTab = () => {
    openExecute(execution.id);
    toast?.show({ title: copy.card.inTab, variant: 'info' });
  };

  const field =
    'w-full rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[9px] py-[5px] text-[12.5px] text-[var(--live-chrome-ink)] outline-none focus-visible:border-[var(--live-chrome-accent)]';

  return (
    <div
      className="grid gap-[8px] rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[10px] text-[12.5px] text-[var(--live-chrome-ink)]"
      data-testid="execution-plan-card"
      data-execution-id={execution.id}
      data-status={execution.status}
    >
      <div className="flex flex-wrap items-center gap-[6px]">
        <span className="text-[10px] tracking-[0.07em] text-[var(--live-chrome-ink-muted)] uppercase">
          {copy.card.eyebrow}
        </span>
        <span className="flex-1" />
        <StatusPill status={execution.status} />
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
          {execution.summary ? (
            <p className="m-0 text-[12px] text-[var(--live-chrome-ink-muted)]">
              {execution.summary}
            </p>
          ) : null}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-[6px]">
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
        {yellows > 0 ? (
          <span className="text-[11px] font-semibold text-[var(--live-chrome-warn)]">
            {copy.card.yellowChecks(yellows)}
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
            {step.diff.rows.slice(0, MAX_ROWS).map((row) => (
              <span key={row.field} className="flex flex-wrap gap-[5px] text-[11.5px] tabular-nums">
                <span className="text-[var(--live-chrome-ink-muted)]">{row.label}</span>
                <span className="line-through decoration-[var(--live-chrome-ink-faint)]">
                  {scalar(row.before)}
                </span>
                <span aria-hidden="true">→</span>
                <b className="font-semibold">{scalar(row.after)}</b>
              </span>
            ))}
          </li>
        ))}
        {execution.steps.length > MAX_STEPS ? (
          <li className="text-[11px] text-[var(--live-chrome-ink-muted)]">
            {copy.card.stepsMore(execution.steps.length - MAX_STEPS)}
          </li>
        ) : null}
      </ol>
      {execution.expectedImpact ? (
        <p className="m-0 text-[11.5px]">
          <span className="text-[var(--live-chrome-ink-muted)]">{copy.card.impact}: </span>
          <b className="font-semibold text-[var(--live-chrome-good)]">
            {execution.expectedImpact.text}
          </b>
        </p>
      ) : null}
      <p
        className="m-0 text-[11.5px] text-[var(--live-chrome-ink-muted)]"
        data-testid="execution-plan-credits"
      >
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
      {asksNote && canRun ? (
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
      <div className="flex flex-wrap items-center gap-[6px] border-t border-[var(--live-chrome-line)] pt-[8px]">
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
            {canRun ? (
              <button
                type="button"
                className={exButton('pri')}
                onClick={() => void approveAndRun()}
                disabled={runner.pending || (asksNote && note.trim().length < 10)}
                data-testid="execution-plan-approve-run"
              >
                <Play aria-hidden="true" />
                {copy.approveAndRun}
              </button>
            ) : null}
            {frame.actions.includes('send_to_execute') ? (
              <button
                type="button"
                className={exButton('plain')}
                onClick={sendToTab}
                data-testid="execution-plan-send"
              >
                <SquareArrowOutUpRight aria-hidden="true" />
                {copy.sendToExecute}
              </button>
            ) : null}
            {frame.actions.includes('edit') &&
            frame.access.canPropose &&
            (waiting || execution.status === 'draft') ? (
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
                {copy.edit}
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
