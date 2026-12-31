'use client';

// 1 · Acciones: the brand's changes on four columns (Pendiente, Programado, En curso, Hecho), the
// decided Recommended actions and the Optimizer's automatic changes among the done ones. A card
// opens its detail; a pending one the client may approve says so, a done one can be undone.

import type { Execution } from '@continuum/contracts';
import { type KeyboardEvent, type MouseEvent, useState } from 'react';
import {
  CalendarClock,
  ChevronDown,
  ListChecks,
  ListFilter,
  MessageSquarePlus,
  Undo2,
} from '@/components/icons';
import { useExecuteCopy, useExecuteLocale } from './copy';
import { reproposeInChat } from './events';
import { dayTime, relativeDay, shortDay, signedPercent } from './format';
import {
  BOARD_COLUMNS,
  type BoardColumn,
  boardOf,
  canUndo,
  changePercent,
  legacyChatTaskOf,
  measuredOf,
  taskOf,
} from './model';
import { CreditsChip, InternalChip, OriginChip, Person, type Runner, StatusPill } from './parts';
import {
  EX_BOARD,
  EX_CARD_FOOT,
  EX_CARD_IMPACT,
  EX_CARD_META,
  EX_CARD_TITLE,
  EX_COL,
  EX_COL_COUNT,
  EX_COL_HEAD,
  EX_IMPACT_BAD,
  EX_IMPACT_GOOD,
  EX_IMPACT_NEUTRAL,
  EX_PBAR,
  EX_PBAR_FILL,
  EX_PEOPLE,
  EX_SEC,
  EX_SH,
  EX_SH_COUNT,
  EX_SH_RIGHT,
  EX_SH_SUB,
  EX_SH_TITLE,
  EX_WHEN,
  exButton,
  exCard,
  exSectionIcon,
  exStatus,
} from './styles';

const COLUMN_STATUS: Record<BoardColumn, Execution['status']> = {
  pending: 'pending_approval',
  scheduled: 'scheduled',
  running: 'running',
  done: 'done',
};

const stop = (event: MouseEvent | KeyboardEvent) => event.stopPropagation();

function ActionCard({
  execution,
  now,
  runner,
  canPropose,
  onOpen,
}: {
  execution: Execution;
  now: Date;
  runner: Runner;
  canPropose: boolean;
  onOpen: (id: string) => void;
}) {
  const copy = useExecuteCopy();
  const locale = useExecuteLocale();
  const waiting = execution.status === 'pending_approval';
  const steps = execution.steps.length;
  const doneSteps = execution.steps.filter((step) => step.status === 'done').length;
  const measured = measuredOf([execution])[0];
  const result14 = measured?.at14?.measuredAt
    ? changePercent(measured.at14.before, measured.at14.after)
    : null;
  const approver = execution.approval.approvedByName ?? null;
  const open = () => onOpen(execution.id);
  const legacy = legacyChatTaskOf(execution);
  const task = taskOf(execution);
  // A task with its person says whose it is; a task never reads as a change waiting for approval.
  const owned =
    !legacy && task?.owner.userId && execution.steps.every((s) => s.kind === 'human_task')
      ? task.owner.name
      : null;

  let when: React.ReactNode = null;
  if (execution.status === 'scheduled' && execution.scheduledFor) {
    when = (
      <span className={EX_WHEN}>
        <CalendarClock aria-hidden="true" />
        {dayTime(execution.scheduledFor, locale)}
      </span>
    );
  } else if (execution.status === 'running' || execution.status === 'failed') {
    const since = execution.steps.find((step) => step.startedAt)?.startedAt ?? execution.updatedAt;
    when = (
      <span className={EX_WHEN}>{copy.since(shortDay(since, locale).split(' ')[1] ?? '')}</span>
    );
  } else if (execution.status === 'done' || execution.status === 'undone') {
    when = canUndo(execution) ? (
      <button
        type="button"
        className={exButton('quiet')}
        onClick={(event) => {
          stop(event);
          void runner.run({ kind: 'undo', id: execution.id }, copy.done.undone);
        }}
        disabled={runner.pending}
        data-testid="execute-card-undo"
      >
        <Undo2 aria-hidden="true" />
        {copy.undo}
      </button>
    ) : (
      <span className={EX_WHEN}>
        {relativeDay(execution.executedAt ?? execution.updatedAt, locale, now, copy)}
      </span>
    );
  } else {
    when = <span className={EX_WHEN}>{relativeDay(execution.createdAt, locale, now, copy)}</span>;
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: the card holds its own buttons, so it cannot be one
    <div
      role="button"
      tabIndex={0}
      className={exCard(waiting)}
      onClick={open}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      }}
      aria-label={`${copy.open}: ${execution.title}`}
      data-testid="execute-card"
      data-execution-id={execution.id}
      data-status={execution.status}
    >
      <div className={EX_CARD_TITLE}>{execution.title}</div>
      <div className={EX_CARD_META}>
        <OriginChip source={execution.source} />
        <InternalChip execution={execution} />
        {legacy ? (
          <span
            className={exStatus(legacy === 'asks_change' ? 'bloq' : 'teal')}
            data-testid="execute-card-legacy"
            data-legacy={legacy}
          >
            {legacy === 'asks_change' ? copy.legacyAsksChange : copy.legacyNeedsOwner}
          </span>
        ) : owned && !['done', 'undone'].includes(execution.status) ? (
          <span className={exStatus('prog')} data-testid="execute-card-owner">
            {copy.taskWaitingOn(owned)}
          </span>
        ) : waiting ? (
          <span className={exStatus('teal')} data-testid="execute-card-needs-ok">
            {copy.missingApproval}
          </span>
        ) : null}
        {execution.status === 'failed' || execution.status === 'undone' ? (
          <StatusPill status={execution.status} />
        ) : null}
        <CreditsChip execution={execution} />
      </div>
      {execution.status === 'running' && steps > 0 ? (
        <div
          className={EX_PBAR}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={steps}
          aria-valuenow={doneSteps}
          aria-label={copy.stepOf(doneSteps, steps)}
        >
          <i
            className={EX_PBAR_FILL}
            style={{ width: `${Math.round((doneSteps / steps) * 100)}%` }}
          />
        </div>
      ) : null}
      {legacy === 'asks_change' ? (
        <div className={EX_CARD_IMPACT}>{copy.legacyAsksChangeHint}</div>
      ) : execution.replacedBy ? (
        <div className={`${EX_CARD_IMPACT} justify-start`} data-testid="execute-card-replaced-by">
          {copy.replacedBy}{' '}
          <button
            type="button"
            className="min-w-0 truncate font-medium text-[var(--live-chrome-ink)] underline underline-offset-2"
            onClick={(event) => {
              stop(event);
              if (execution.replacedBy) onOpen(execution.replacedBy.executionId);
            }}
          >
            {execution.replacedBy.title}
          </button>
        </div>
      ) : result14 !== null ? (
        <div className={EX_CARD_IMPACT}>
          {copy.resultAt14}
          <b
            className={
              measured?.verdict === 'worked'
                ? EX_IMPACT_GOOD
                : measured?.verdict === 'did_not_work'
                  ? EX_IMPACT_BAD
                  : EX_IMPACT_NEUTRAL
            }
            data-verdict={measured?.verdict ?? 'pending'}
          >
            {signedPercent(result14)}
          </b>
        </div>
      ) : execution.status === 'running' && steps > 0 ? (
        <div className={EX_CARD_IMPACT}>
          {copy.stepOf(doneSteps, steps)}
          {execution.expectedImpact ? (
            <b className={`${EX_IMPACT_GOOD} line-clamp-2`}>{execution.expectedImpact.text}</b>
          ) : null}
        </div>
      ) : execution.expectedImpact ? (
        <div className={EX_CARD_IMPACT}>
          {copy.expectedImpact}
          <b className={`${EX_IMPACT_GOOD} line-clamp-2`}>{execution.expectedImpact.text}</b>
        </div>
      ) : execution.status === 'done' && execution.measurements.length > 0 ? (
        <div className={EX_CARD_IMPACT}>
          {copy.expectedImpact}
          <b className={EX_IMPACT_NEUTRAL}>{copy.measuring}</b>
        </div>
      ) : null}
      <div className={EX_CARD_FOOT}>
        <span className={`${EX_PEOPLE} flex-1 overflow-hidden text-ellipsis`}>
          {approver ? <Person name={approver} side="team" /> : null}
          <span className="truncate">
            {approver ? copy.approvedBy(approver) : copy.requestedBy(copy.origin[execution.source])}
          </span>
        </span>
        {legacy === 'asks_change' && canPropose ? (
          // «Proponer de nuevo» (owner 2026-12-30): the request goes to the chat, written, not
          // sent; the plan Jaina files from it names this task and closes it once applied.
          <button
            type="button"
            className={exButton('pri')}
            onClick={(event) => {
              stop(event);
              reproposeInChat({
                brandId: execution.brandId,
                executionId: execution.id,
                text: copy.reproposeRequest(execution.title),
              });
            }}
            data-testid="execute-card-repropose"
          >
            <MessageSquarePlus aria-hidden="true" />
            {copy.legacyRepropose}
          </button>
        ) : (
          when
        )}
      </div>
    </div>
  );
}

export function ExecuteBoard({
  executions,
  toDecide,
  unavailable,
  now,
  runner,
  canPropose,
  onOpen,
  onOpenInbox,
}: {
  executions: readonly Execution[];
  /** Recommended actions still waiting for a decision (the queue the old "Acciones" chip opened). */
  toDecide: number;
  unavailable: readonly string[];
  now: Date;
  runner: Runner;
  /** Whether the reader may propose a plan (the Backend's `access`): «Proponer de nuevo» asks it. */
  canPropose: boolean;
  onOpen: (id: string) => void;
  onOpenInbox: () => void;
}) {
  const copy = useExecuteCopy();
  const [source, setSource] = useState<Execution['source'] | null>(null);
  const sources = [...new Set(executions.map((e) => e.source))];
  const board = boardOf(executions, now, source);
  const total = BOARD_COLUMNS.reduce((sum, column) => sum + board[column].length, 0);
  return (
    <section className={EX_SEC} id="execute-acciones" data-testid="execute-actions">
      <div className={EX_SH}>
        <h3 className={EX_SH_TITLE}>
          <span className={exSectionIcon()}>
            <ListChecks aria-hidden="true" />
          </span>
          {copy.actions}
        </h3>
        <span className={EX_SH_COUNT}>{total}</span>
        <span className={EX_SH_SUB}>
          {copy.actionsSub}
          {unavailable.length > 0 ? ` ${copy.unavailable(unavailable.join(', '))}` : ''}
        </span>
        <div className={EX_SH_RIGHT}>
          {toDecide > 0 ? (
            <button
              type="button"
              className={exButton('soft')}
              onClick={onOpenInbox}
              aria-label={copy.toDecideAria(toDecide)}
              data-testid="execute-open-inbox"
            >
              <ListChecks aria-hidden="true" />
              {copy.toDecide(toDecide)}
            </button>
          ) : null}
          <label className={`${exButton('quiet')} relative font-medium`}>
            <ListFilter aria-hidden="true" />
            <span>{source ? copy.origin[source] : copy.allSources}</span>
            <ChevronDown aria-hidden="true" />
            <select
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={copy.sourceFilter}
              value={source ?? ''}
              onChange={(event) =>
                setSource((event.target.value || null) as Execution['source'] | null)
              }
              data-testid="execute-source-filter"
            >
              <option value="">{copy.allSources}</option>
              {sources.map((value) => (
                <option key={value} value={value}>
                  {copy.origin[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className={EX_BOARD}>
        {BOARD_COLUMNS.map((column) => (
          <div className={EX_COL} key={column} data-testid={`execute-column-${column}`}>
            <div className={EX_COL_HEAD}>
              <StatusPill
                status={COLUMN_STATUS[column]}
                label={copy.columns[column]}
                className="mr-[2px]"
              />
              <span className={EX_COL_COUNT}>{board[column].length}</span>
            </div>
            {board[column].length === 0 ? (
              <p className="px-[4px] pb-[4px] text-[11px] text-[var(--live-chrome-ink-faint)]">
                {copy.columnEmpty}
              </p>
            ) : (
              board[column].map((execution) => (
                <ActionCard
                  key={execution.id}
                  execution={execution}
                  now={now}
                  runner={runner}
                  canPropose={canPropose}
                  onOpen={onOpen}
                />
              ))
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
