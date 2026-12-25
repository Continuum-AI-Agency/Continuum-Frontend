'use client';

// 4 · Qué falta del cliente: what holds the work up and does not depend on the agency. The agency
// asks for it ("Pedir al cliente" opens the message to copy and send their usual way — nothing is
// sent from here); the client marks it done, or approves what waits for their OK.

import type { Execution } from '@continuum/contracts';
import { useState } from 'react';
import { BadgeCheck, Check, Copy, Hourglass, Send } from '@/components/icons';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useExecuteCopy, useExecuteLocale } from './copy';
import { shortDay } from './format';
import { type Audience, blockersOf, daysSince, isLate, taskOf } from './model';
import { Person, type Runner } from './parts';
import {
  EX_EMPTY,
  EX_MOD,
  EX_SEC,
  EX_SH,
  EX_SH_COUNT,
  EX_SH_SUB,
  EX_SH_TITLE,
  exButton,
  exSectionIcon,
} from './styles';

const MANY_DAYS = 3;

function BlockerRow({
  execution,
  audience,
  canApprove,
  now,
  runner,
  onOpen,
}: {
  execution: Execution;
  audience: Audience;
  canApprove: boolean;
  now: Date;
  runner: Runner;
  onOpen: (id: string) => void;
}) {
  const copy = useExecuteCopy();
  const locale = useExecuteLocale();
  const toast = useToastContext();
  const [asking, setAsking] = useState(false);
  const task = taskOf(execution);
  const waitingStep = execution.steps.find(
    (step) => step.params.kind === 'human_task' && step.status === 'waiting',
  );
  const days = daysSince(execution.createdAt, now);
  const late = isLate(execution, now);
  const due = task?.dueAt ? shortDay(task.dueAt, locale) : null;
  const approval = execution.status === 'pending_approval';
  const message = task?.instructions ?? execution.summary ?? execution.title;
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast?.show({ title: copy.copied, variant: 'success' });
    } catch {
      toast?.show({ title: copy.copyFailed, variant: 'info' });
    }
  };
  return (
    <div
      className="grid grid-cols-[30px_minmax(0,1fr)] gap-[10px] border-t border-[var(--live-chrome-line)] px-[12px] py-[11px] first:border-t-0"
      data-testid="execute-blocker"
      data-execution-id={execution.id}
    >
      <span
        className={`grid size-[30px] place-items-center rounded-[8px] [&_svg]:size-[15px] [&_svg]:stroke-[1.75] ${
          late || days >= MANY_DAYS
            ? 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]'
            : 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-chrome-warn)]'
        }`}
        aria-hidden="true"
      >
        {approval ? <BadgeCheck /> : <Hourglass />}
      </span>
      <div className="grid min-w-0 gap-[3px]">
        <span className="text-[10px] font-semibold tracking-[0.05em] text-[var(--live-chrome-ink-muted)] uppercase">
          {task?.owner.name ?? copy.sideClient}
        </span>
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-left leading-[1.35] font-semibold hover:underline"
          onClick={() => onOpen(execution.id)}
        >
          {execution.title}
        </button>
        <span className="text-[11px] text-[var(--live-chrome-ink-muted)]">
          {days === 0 ? (
            copy.askedAgo(0)
          ) : (
            <>
              {copy.asked}{' '}
              <strong className="font-semibold text-[var(--live-chrome-bad)]">
                {copy.askedDays(days)}
              </strong>
            </>
          )}
          {due ? ` · ${late ? copy.overdueSince(due) : copy.dueOn(due)}` : ''}
        </span>
        <div className="mt-[4px] flex flex-wrap items-center gap-[6px]">
          {audience === 'agency' ? (
            <button
              type="button"
              className={exButton('out')}
              aria-expanded={asking}
              onClick={() => setAsking((value) => !value)}
              data-testid="execute-ask-client"
            >
              <Send aria-hidden="true" />
              {copy.askClient}
            </button>
          ) : approval && canApprove ? (
            <button
              type="button"
              className={exButton('pri')}
              onClick={() =>
                void runner.run(
                  { kind: 'approve', id: execution.id, execute: false },
                  copy.done.approved,
                )
              }
              disabled={runner.pending}
              data-testid="execute-blocker-approve"
            >
              <Check aria-hidden="true" />
              {copy.approve}
            </button>
          ) : waitingStep ? (
            <button
              type="button"
              className={exButton('pri')}
              onClick={() =>
                void runner.run(
                  { kind: 'complete', id: execution.id, stepId: waitingStep.id },
                  copy.done.completed,
                )
              }
              disabled={runner.pending}
              data-testid="execute-blocker-complete"
            >
              <Check aria-hidden="true" />
              {copy.markDone}
            </button>
          ) : null}
        </div>
        {asking ? (
          <div
            className="mt-[8px] grid gap-[8px] rounded-[9px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-side)] px-[10px] py-[9px]"
            data-testid="execute-ask-message"
          >
            <span className="flex items-center gap-[6px] text-[10.5px] text-[var(--live-chrome-ink-muted)]">
              <Person name={task?.owner.name ?? copy.sideClient} side="client" />
              {copy.messageFor(task?.owner.name ?? copy.sideClient)}
            </span>
            <p
              className="m-0 text-[12px] leading-[1.5] whitespace-pre-wrap"
              data-testid="execute-ask-text"
            >
              {message}
            </p>
            <div className="flex flex-wrap items-center gap-[6px]">
              <button
                type="button"
                className={exButton('pri')}
                onClick={() => void copyMessage()}
                data-testid="execute-ask-copy"
              >
                <Copy aria-hidden="true" />
                {copy.copy}
              </button>
              <button type="button" className={exButton('quiet')} onClick={() => setAsking(false)}>
                {copy.cancel}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ExecuteBlockers({
  executions,
  audience,
  canApprove,
  now,
  runner,
  onOpen,
}: {
  executions: readonly Execution[];
  audience: Audience;
  canApprove: boolean;
  now: Date;
  runner: Runner;
  onOpen: (id: string) => void;
}) {
  const copy = useExecuteCopy();
  const blockers = blockersOf(executions, audience);
  return (
    <section className={EX_SEC} id="execute-falta" data-testid="execute-blockers">
      <div className={EX_SH}>
        <h3 className={EX_SH_TITLE}>
          <span className={exSectionIcon('bad')}>
            <Hourglass aria-hidden="true" />
          </span>
          {audience === 'client' ? copy.blockersClient : copy.blockers}
        </h3>
        <span className={EX_SH_COUNT}>{blockers.length}</span>
        <span className={EX_SH_SUB}>
          {audience === 'client' ? copy.blockersSubClient : copy.blockersSub}
        </span>
      </div>
      <div className={EX_MOD}>
        {blockers.length === 0 ? (
          <p className={EX_EMPTY}>{copy.blockersEmpty}</p>
        ) : (
          blockers.map((execution) => (
            <BlockerRow
              key={execution.id}
              execution={execution}
              audience={audience}
              canApprove={canApprove}
              now={now}
              runner={runner}
              onOpen={onOpen}
            />
          ))
        )}
      </div>
    </section>
  );
}
