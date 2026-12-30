'use client';

// Ejecutar — where what was decided gets done (the owner-approved mockup, 2026-12-15). A Live
// tab beside the panels, drawn in place of the canvas. Top to bottom: the week in one sentence
// and four figures, then Acciones (the board), Plan de la semana, Qué falta del cliente,
// Lanzamientos and ¿Funcionó?. The client view hides the agency's internal items and puts the
// client's side first. Its sections, in page order and with their counts, are the tab's index
// (../index; the jump row it had above them is gone, owner 2026-12-28).
//
// It reads the Backend's four views (active, history, week, blockers); while the migration is
// not applied every one answers not_deployed and the tab says so calmly. This file is a chunk of
// its own (LiveShell loads it when the tab opens), never part of /dashboard's first load.

import type { Execution } from '@continuum/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, EyeOff } from '@/components/icons';
import { scrollIntoScroller } from '@/lib/live/scrollInto';
import { useInboxCount } from '../inbox/api';
import { ArrivalMark } from '../index/ArrivalMark';
import { useIndexCopy } from '../index/copy';
import type { ExecuteIndexInput } from '../index/model';
import { publishTabIndex, tabIndexKey } from '../index/store';
import { LIVE_OPEN_INBOX_EVENT } from '../organic/api';
import { LiveShimmer } from '../states/LiveStates';
import { isNotDeployed, useExecutions } from './api';
import { useExecuteCopy, useExecuteLocale } from './copy';
import { ExecuteBlockers } from './ExecuteBlockers';
import { ExecuteBoard } from './ExecuteBoard';
import { ExecuteLaunches } from './ExecuteLaunches';
import { ExecutePlan } from './ExecutePlan';
import { ExecuteWorked } from './ExecuteWorked';
import { ExecutionSheet } from './ExecutionSheet';
import { weekRange } from './format';
import {
  type Audience,
  BOARD_COLUMNS,
  blockersOf,
  boardOf,
  hiddenForClient,
  launchesOf,
  measuredOf,
  summaryOf,
  uniqueById,
  weekOf,
  weekTasks,
} from './model';
import { useExecuteRunner } from './parts';
import {
  EX_BANNER,
  EX_BANNER_ICON,
  EX_BIG,
  EX_BIG_EM,
  EX_EYEBROW,
  EX_HERO_SUB,
  EX_KPI,
  EX_KPI_LABEL,
  EX_KPI_NOTE,
  EX_KPI_VALUE,
  EX_KPIS,
  EX_ROOT,
  EX_SPAN,
  exButton,
  exCanvas,
} from './styles';

export type ExecuteViewProps = {
  brandId: string;
  audience: Audience;
  onAudienceChange: (audience: Audience) => void;
  /** An Execution to open on arrival ("Mandar a Ejecutar" from the chat card). */
  focusId?: string | null;
  onFocusConsumed?: () => void;
  /** When the views were last read, for bar 2's "Actualizado hace…". */
  onUpdatedAt?: (at: number | null) => void;
  /** The clock the sections read (the harness freezes it). */
  now?: Date;
};

function jumpTo(id: string) {
  const node = document.getElementById(id);
  if (node) scrollIntoScroller(node, { block: 'start' });
}

/** The hero's id: the index's first row goes to it. */
const EXECUTE_HERO_ID = 'execute-hero';

/** Publishes the page's sections as Ejecutar's index while it is on screen (no render of its own). */
function PublishExecuteIndex({ brandId, input }: { brandId: string; input: ExecuteIndexInput }) {
  const latest = useRef(input);
  latest.current = input;
  // A new value only when what the index shows changed: a refetch with the same counts is silent.
  const signature = JSON.stringify(input);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the signature stands for `input`
  useEffect(
    () => publishTabIndex(tabIndexKey(brandId, 'execute'), 'execute', latest.current),
    [brandId, signature],
  );
  return null;
}

/** A section's arrival glow when the index lands on it. */
function SectionMark({ id }: { id: string }) {
  return <ArrivalMark target={`element:${id}`} />;
}

function NotDeployed() {
  const copy = useExecuteCopy();
  return (
    <div
      className="grid min-w-0 flex-1 place-items-center content-start px-[22px] py-[48px]"
      data-testid="execute-not-deployed"
    >
      <div className="grid max-w-[460px] gap-[6px] rounded-[12px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[18px] text-center">
        <b className="text-[14px] font-semibold">{copy.notDeployedTitle}</b>
        <p className="m-0 text-[12.5px] text-[var(--live-chrome-ink-muted)]">
          {copy.notDeployedBody}
        </p>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div
      className="grid min-w-0 flex-1 content-start gap-[16px] px-[22px] pt-[20px]"
      data-testid="execute-loading"
    >
      <LiveShimmer className="h-[28px] w-[420px] max-w-full" />
      <div className="grid grid-cols-4 gap-[8px]">
        {[0, 1, 2, 3].map((n) => (
          <LiveShimmer key={n} className="h-[58px]" />
        ))}
      </div>
      <div className="grid grid-cols-4 gap-[10px]">
        {[0, 1, 2, 3].map((n) => (
          <LiveShimmer key={n} className="h-[220px]" />
        ))}
      </div>
    </div>
  );
}

export function ExecuteView({
  brandId,
  audience,
  onAudienceChange,
  focusId = null,
  onFocusConsumed,
  onUpdatedAt,
  now: frozenNow,
}: ExecuteViewProps) {
  const copy = useExecuteCopy();
  const indexCopy = useIndexCopy();
  const locale = useExecuteLocale();
  const active = useExecutions(brandId, 'active');
  const history = useExecutions(brandId, 'history');
  const week = useExecutions(brandId, 'week');
  const blockers = useExecutions(brandId, 'blockers');
  const inbox = useInboxCount(brandId);
  const runner = useExecuteRunner(brandId);
  const [openId, setOpenId] = useState<string | null>(null);
  const now = frozenNow ?? new Date(active.dataUpdatedAt || Date.now());

  useEffect(() => {
    if (!focusId) return;
    setOpenId(focusId);
    onFocusConsumed?.();
  }, [focusId, onFocusConsumed]);

  const updatedAt = active.dataUpdatedAt || null;
  useEffect(() => {
    onUpdatedAt?.(updatedAt);
  }, [onUpdatedAt, updatedAt]);

  const reads = [active, history, week, blockers];
  const all = useMemo(
    () =>
      uniqueById(
        active.data?.executions,
        history.data?.executions,
        week.data?.executions,
        blockers.data?.executions,
      ),
    [active.data, history.data, week.data, blockers.data],
  );

  if (reads.some((read) => isNotDeployed(read.error))) return <NotDeployed />;
  if (active.isPending) return <Loading />;
  if (active.isError || !active.data) {
    return (
      <div
        className="grid min-w-0 flex-1 place-items-center content-start gap-[8px] py-[48px]"
        data-testid="execute-failed"
      >
        <p className="m-0 text-[12.5px] text-[var(--live-chrome-ink-muted)]">{copy.loadFailed}</p>
        <button type="button" className={exButton('plain')} onClick={() => void active.refetch()}>
          {copy.tryAgain}
        </button>
      </div>
    );
  }

  const access = active.data.access;
  const board = uniqueById(active.data.executions, history.data?.executions);
  const weekList = week.data?.executions ?? [];
  const blockerList = blockers.data?.executions ?? [];
  const historyList = history.data?.executions ?? [];
  const client = audience === 'client';
  const summary = summaryOf(
    { active: active.data.executions, history: historyList, blockers: blockerList },
    audience,
    now,
  );
  const { from, to } = weekOf(now);
  const boardCounts = boardOf(board, audience, now);
  const counts = {
    acciones: BOARD_COLUMNS.reduce((sum, column) => sum + boardCounts[column].length, 0),
    plan: weekTasks(weekList, audience).length,
    lanzamientos: launchesOf(active.data.executions, audience).length,
    falta: blockersOf(blockerList, audience).length,
    funciono: measuredOf(historyList, audience).length,
  };
  const unavailable = [
    ...(active.data.unavailable ?? []),
    ...(history.data?.unavailable ?? []),
  ].map((gap) => copy.origin[gap.source]);
  const selected: Execution | null = all.find((execution) => execution.id === openId) ?? null;
  const hero = client
    ? copy.heroClient(summary.open)
    : copy.heroAgency(summary.open, summary.waiting);
  const toDecide = inbox.data?.pending ?? 0;

  // The index lists the sections in the order the page draws them, each with its count.
  const indexSections = {
    acciones: {
      id: 'execute-acciones',
      icon: 'execute-acciones',
      label: copy.actions,
      count: counts.acciones,
      emptyNote: indexCopy.executeEmpty.acciones,
    },
    plan: {
      id: 'execute-plan',
      icon: 'execute-plan',
      label: copy.plan,
      count: counts.plan,
      emptyNote: indexCopy.executeEmpty.plan,
    },
    falta: {
      id: 'execute-falta',
      icon: 'execute-falta',
      label: client ? copy.blockersClient : copy.blockers,
      count: counts.falta,
      hot: counts.falta > 0,
      emptyNote: indexCopy.executeEmpty.falta,
    },
    lanzamientos: {
      id: 'execute-lanzamientos',
      icon: 'execute-lanzamientos',
      label: copy.launches,
      count: counts.lanzamientos,
      emptyNote: indexCopy.executeEmpty.lanzamientos,
    },
    funciono: {
      id: 'execute-funciono',
      icon: 'execute-funciono',
      label: copy.worked,
      count: counts.funciono,
      emptyNote: indexCopy.executeEmpty.funciono,
    },
  } satisfies Record<string, ExecuteIndexInput['sections'][number]>;
  const indexInput: ExecuteIndexInput = {
    hero: { id: EXECUTE_HERO_ID, label: indexCopy.executeHero },
    sectionsLabel: copy.sections,
    sections: [
      ...(client
        ? [indexSections.falta, indexSections.plan, indexSections.acciones]
        : [indexSections.acciones, indexSections.plan, indexSections.falta]),
      indexSections.lanzamientos,
      indexSections.funciono,
    ],
  };

  const boardSection = (
    <div className={`${EX_SPAN} relative`} key="acc">
      <SectionMark id="execute-acciones" />
      <ExecuteBoard
        executions={board}
        audience={audience}
        canApprove={access.canApprove}
        toDecide={client ? 0 : toDecide}
        unavailable={unavailable}
        now={now}
        runner={runner}
        onOpen={setOpenId}
        onOpenInbox={() => window.dispatchEvent(new Event(LIVE_OPEN_INBOX_EVENT))}
      />
    </div>
  );
  const plan = (
    <div className="relative min-w-0" key="plan">
      <SectionMark id="execute-plan" />
      <ExecutePlan
        brandId={brandId}
        executions={weekList}
        audience={audience}
        canPropose={access.canPropose}
        now={now}
        onOpen={setOpenId}
        onJump={jumpTo}
      />
    </div>
  );
  const falta = (
    <div className="relative min-w-0" key="falta">
      <SectionMark id="execute-falta" />
      <ExecuteBlockers
        executions={blockerList}
        audience={audience}
        canApprove={access.canApprove}
        now={now}
        runner={runner}
        onOpen={setOpenId}
      />
    </div>
  );

  return (
    <div className={EX_ROOT} data-testid="execute-view" data-audience={audience}>
      <PublishExecuteIndex brandId={brandId} input={indexInput} />
      <div className={exCanvas(client)}>
        <div
          id={EXECUTE_HERO_ID}
          className={`${EX_SPAN} relative grid gap-[12px]`}
          data-testid="execute-hero"
        >
          <SectionMark id={EXECUTE_HERO_ID} />
          <div>
            <div className={EX_EYEBROW}>{copy.eyebrow(copy.week(weekRange(from, to, locale)))}</div>
            <div className={EX_BIG} data-testid="execute-hero-line">
              {hero.map((part, index) =>
                part.em ? (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed sentence
                  <em key={index} className={EX_BIG_EM}>
                    {part.text}
                  </em>
                ) : (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed sentence
                  <span key={index}>{part.text}</span>
                ),
              )}
            </div>
            <div className={EX_HERO_SUB}>{client ? copy.heroSubClient : copy.heroSubAgency}</div>
          </div>
          <div className={EX_KPIS}>
            <div className={EX_KPI}>
              <small className={EX_KPI_LABEL}>{copy.kpiTodo}</small>
              <b className={EX_KPI_VALUE}>{summary.todo}</b>
              <span className={EX_KPI_NOTE}>{copy.kpiTodoNote}</span>
            </div>
            <div className={EX_KPI}>
              <small className={EX_KPI_LABEL}>{copy.kpiDone}</small>
              <b className={EX_KPI_VALUE}>{summary.doneThisWeek}</b>
              <span className={EX_KPI_NOTE}>{copy.kpiDoneNote(summary.undoableThisWeek)}</span>
            </div>
            <div className={EX_KPI}>
              <small className={EX_KPI_LABEL}>{copy.kpiWaiting}</small>
              <b
                className={`${EX_KPI_VALUE} ${summary.waiting > 0 ? 'text-[var(--live-chrome-bad)]' : ''}`}
              >
                {summary.waiting}
              </b>
              <span className={EX_KPI_NOTE}>{copy.kpiWaitingNote(summary.oldestWaitingDays)}</span>
            </div>
            <div className={EX_KPI}>
              <small className={EX_KPI_LABEL}>{copy.kpiWorked}</small>
              <b className={EX_KPI_VALUE}>
                {copy.kpiWorkedValue(summary.worked, summary.measured14)}
              </b>
              <span className={EX_KPI_NOTE}>{copy.kpiWorkedNote}</span>
            </div>
          </div>
        </div>

        {client ? (
          <div
            className={`${EX_SPAN} ${EX_BANNER}`}
            role="note"
            data-testid="execute-client-banner"
          >
            <span className={EX_BANNER_ICON}>
              <EyeOff aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <b className="text-[var(--live-chrome-ink)]">{copy.clientBanner}</b>
              <small className="block text-[11.5px] text-[var(--live-chrome-ink-muted)]">
                {copy.clientBannerNote(hiddenForClient(all))}
              </small>
            </div>
            <button
              type="button"
              className={exButton('plain', '@max-[600px]/execute:hidden')}
              onClick={() => onAudienceChange('agency')}
            >
              <ArrowLeft aria-hidden="true" />
              {copy.backToAgency}
            </button>
          </div>
        ) : null}

        {client ? [falta, plan, boardSection] : [boardSection, plan, falta]}

        <div className={`${EX_SPAN} relative`}>
          <SectionMark id="execute-lanzamientos" />
          <ExecuteLaunches
            executions={active.data.executions}
            audience={audience}
            canApprove={access.canApprove}
            runner={runner}
            onOpen={setOpenId}
          />
        </div>
        <div className={`${EX_SPAN} relative`}>
          <SectionMark id="execute-funciono" />
          <ExecuteWorked executions={historyList} audience={audience} runner={runner} />
        </div>
      </div>
      <ExecutionSheet
        brandId={brandId}
        executionId={selected ? openId : null}
        fallback={selected}
        canApprove={access.canApprove}
        canPropose={access.canPropose}
        runner={runner}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
