'use client';

// The «Armar portafolio» card (cq 2026-W53 portfolio-card; mockups PC1 a, autopilot PC11 a): the
// plan card's layout for a plan whose one step is an Optimizer portfolio (ExecutionPlanCard sends
// it here; every other plan keeps its own card). Creating the portfolio groups the ad sets in
// Continuum and does not touch Meta; the server says «Aplicado» only once the Optimizer is read
// again and holds it (executionCardStateOf), and the card never claims it otherwise.
//
//   Por aprobar      objective, mode and daily total; the ad sets with their 7-day spend and cost
//                    per result; «Quedan fuera»; the mode's note (contracts); «Por qué»; autopilot's
//                    limits. «Crear portafolio» → approve {execute: true}.
//   Ajustar          name, mode (the three of them; a member's autopilot waits for an admin) and the
//                    ad sets, the total following them; saved with PATCH /:id (its step replaced),
//                    then created when the reader may approve.
//   Espera a un administrador   the brand's rule or autopilot's; who approved or asked; «Descartar»
//                    when the server lets this reader withdraw it; an admin approves it as admin.
//   Aplicado         created and read back: how many ad sets it holds, when the Optimizer runs its
//                    first pass on it, when, who; «Deshacer».
//   No se aplicó     the Optimizer's reason and how many ad sets stayed in on the re-read;
//                    «Reintentar»; «Ajustar» files a new card with the same data (PC2) and opens it
//                    to adjust; «Descartar» sets the failed card aside (nothing of it stays applied).
//
// Money inside the card is written as the approved mockups do, «$9,800» with no ISO code: Jaina's
// lead above the card names the currency.

import {
  type Execution,
  type ExecutionCardState,
  type ExecutionDiffRow,
  type ExecutionProposal,
  type ExecutionStep,
  executionCardLabel,
  executionCardStateOf,
  executionHasRed,
  executionLanguageOf,
  type LiveExecutionPlanFrame,
  liveJoinMoney,
  liveNumberFormat,
  liveNumberLocale,
  type OptimizerPortfolioParams,
  optimizerPortfolioAutopilotRules,
  optimizerPortfolioDailyTotalOf,
  optimizerPortfolioModeNote,
  optimizerPortfolioParamsSchema,
} from '@continuum/contracts';
import { type ReactNode, useEffect, useId, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CircleCheck,
  Coins,
  Gauge,
  type IconComponent,
  Info,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  Shield,
  Spinner,
  TriangleAlert,
  UserRound,
} from '@/components/icons';
import { useHydrated } from '@/hooks/useHydrated';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useLiveContext } from '../shell/LiveContext';
import { useExecution } from './api';
import { cardCopyFor, cardTimeOf } from './cardCopy';
import { executeCopyFor } from './copy';
import { openExecute } from './events';
import { diffRowWords } from './format';
import { InternalChip, OriginChip, useExecuteRunner } from './parts';
import { type PortfolioCopy, portfolioCopyFor } from './portfolioCopy';
import { EX_LINK, exButton, exStatus, type StatusTone } from './styles';

type Mode = OptimizerPortfolioParams['applyMode'];
type PortfolioStep = ExecutionStep & { params: OptimizerPortfolioParams };

/** The Optimizer's own page, where its portfolios live. */
const OPTIMIZER_HREF = '/scale?tab=performance';
/** Autopilot's limits when a card without them is switched to it: 30% a cycle, today's total. */
const DEFAULT_MAX_CHANGE_PCT = 0.3;

/** Money as the mockups write it inside the card: «$9,800», no ISO code (digit rule of the rest). */
const cardMoney = (value: number, currency: string | null, language: 'es' | 'en') => {
  const magnitude = Math.abs(value);
  const digits = magnitude >= 100 ? 0 : 2;
  const body = liveNumberFormat(liveNumberLocale(language, currency), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(magnitude);
  return liveJoinMoney(value < 0, body, currency, false);
};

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

const portfolioStepOf = (execution: Pick<Execution, 'steps'>): PortfolioStep | null => {
  const [only, ...rest] = execution.steps;
  return only && rest.length === 0 && only.params.kind === 'optimizer_portfolio'
    ? (only as PortfolioStep)
    : null;
};

/** A plan whose one step is an Optimizer portfolio: the card draws it with this layout. */
export const isPortfolioPlan = (execution: Pick<Execution, 'steps'>): boolean =>
  portfolioStepOf(execution) !== null;

type Draft = { name: string; mode: Mode; chosen: string[] };
const draftOf = (params: OptimizerPortfolioParams): Draft => ({
  name: params.name,
  mode: params.applyMode,
  chosen: params.adsets.map((adset) => adset.id),
});

/**
 * The step «Ajustar» saves: the ad sets kept, the daily total they add up to, and autopilot's
 * limits. The limits a card carries stay with it in every mode (only autopilot arms them); a card
 * without them takes 30% (the default, said so) and today's total when switched to autopilot. A
 * daily cap that was today's total follows the ad sets kept.
 */
export function adjustedParams(params: OptimizerPortfolioParams, draft: Draft): OptimizerPortfolioParams {
  const { autopilot, ...rest } = params;
  const adsets = params.adsets.filter((adset) => draft.chosen.includes(adset.id));
  const kept = { ...rest, name: draft.name.trim(), applyMode: draft.mode, adsets };
  const dailyTotal = optimizerPortfolioDailyTotalOf(kept);
  const next = { ...kept, dailyTotal };
  if (!autopilot && draft.mode !== 'autopilot') return next;
  const limits = autopilot ?? {
    maxChangePct: DEFAULT_MAX_CHANGE_PCT,
    maxDailyApply: dailyTotal,
    maxChangeSource: 'default' as const,
  };
  const followsTotal =
    !autopilot || autopilot.maxDailyApply === optimizerPortfolioDailyTotalOf(params);
  return {
    ...next,
    autopilot: { ...limits, maxDailyApply: followsTotal ? dailyTotal : limits.maxDailyApply },
  };
}

/** A title that names the portfolio follows its new name; any other title stays as it is. */
const renamed = (title: string, from: string, to: string) =>
  from !== to && title.includes(from) ? title.replace(from, to) : title;

export function PortfolioPlanCard({ frame }: { frame: LiveExecutionPlanFrame }) {
  const { brandId } = useLiveContext();
  const runner = useExecuteRunner(brandId);
  const [answer, setAnswer] = useState<Execution | null>(null);
  const execution = answer ?? frame.execution;
  const [sending, setSending] = useState(false);
  const planState = executionCardStateOf(execution);
  const state = sending && planState === 'to_approve' ? 'applying' : planState;
  // While it runs, the card follows the plan (the read polls while something runs).
  const live = useExecution(brandId, planState === 'applying' ? execution.id : null);
  useEffect(() => {
    if (live.data?.execution) setAnswer(live.data.execution);
  }, [live.data]);

  const step = portfolioStepOf(execution) ?? portfolioStepOf(frame.execution);
  const language = executionLanguageOf(execution);
  const words = portfolioCopyFor(language);
  const card = cardCopyFor(language);
  const copy = executeCopyFor(language);
  const hydrated = useHydrated();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showSets, setShowSets] = useState(false);
  const [note, setNote] = useState('');
  const [askNote, setAskNote] = useState(false);
  if (!step) return null;

  const params = step.params;
  const target = step.diff.target;
  const money = (value: number) => cardMoney(value, target?.currency ?? null, language);
  const said = (field: string, after: ExecutionDiffRow['after']) =>
    diffRowWords({ field, label: field, before: null, after }, target, language);
  const unit = words.unit(params.objective);
  const total = optimizerPortfolioDailyTotalOf(params);

  const access = frame.access;
  const isAdmin = access.canApproveAdmin === true;
  const canApply =
    frame.actions.includes('approve_and_execute') &&
    access.canApprove &&
    execution.status === 'pending_approval';
  const canAdjust =
    frame.actions.includes('edit') &&
    access.canPropose &&
    (execution.status === 'pending_approval' || execution.status === 'draft');
  const canWithdraw =
    planState === 'waiting_admin' &&
    frame.actions.includes('discard') &&
    execution.approval.withdrawable === true &&
    runner.refused !== 'already_started' &&
    runner.refused !== 'cannot_withdraw';
  // «No se aplicó» (mockup 5): a failed card is set aside while nothing of it stays applied.
  const canSetAside =
    state === 'not_applied' &&
    execution.status === 'failed' &&
    frame.actions.includes('discard') &&
    access.canApprove &&
    execution.steps.every((one) => one.status !== 'done' && one.status !== 'running');
  const canDiscard =
    (frame.actions.includes('discard') && access.canApprove && canAdjust) ||
    canWithdraw ||
    canSetAside;
  const failed = step.status === 'failed' ? step : null;
  const undoable =
    step.status === 'done' && step.undo.available && access.canApprove;
  const canRefile =
    state === 'not_applied' && frame.actions.includes('edit') && access.canPropose;
  const reds = execution.checks.filter((check) => check.status === 'red');
  const red = reds.length > 0;
  const asksNote = askNote || runner.refused === 'needs_exception';
  const credits = execution.credits;
  const free = credits.unmetered || credits.total === 0;
  const reversible = step.undo.available && step.changeClass !== 'irreversible';
  const verified = step.result?.verified ?? null;
  // The re-read that confirmed it, or the one that failed it (kept on the error).
  const reread = verified ?? step.error?.verified ?? null;
  const heldRow = reread?.rows.find((row) => row.field === 'portfolio_adsets');
  const nextCycleAt = step.result?.nextCycleAt ?? null;
  const held = typeof heldRow?.actual === 'number' ? heldRow.actual : null;
  const approver = execution.approval.approvedByName?.trim() || null;
  const approverRole = execution.approval.approvedByRole ?? null;
  // Clock times are the reader's, drawn once hydrated: the server draws in its own time zone, and a
  // time that differs from the browser's makes React throw the server's tree away (readerClock.ts).
  const clockOf = (iso: string) => (hydrated ? cardTimeOf(iso, language) : null);
  const approvedAt = execution.approval.approvedAt ? clockOf(execution.approval.approvedAt) : null;
  const autopilot = params.applyMode === 'autopilot';

  const settle = (next: Execution | null) => {
    if (next) setAnswer(next);
    return next;
  };
  const approve = async (plan: Execution) => {
    if ((executionHasRed(plan) || asksNote) && note.trim().length < 10) {
      // The server would answer 409 needs_exception: ask for the note first.
      setAskNote(true);
      return;
    }
    setSending(true);
    try {
      settle(
        await runner.run({
          kind: 'approve',
          id: plan.id,
          execute: true,
          ...(note.trim() ? { exceptionNote: note.trim() } : {}),
        }),
      );
    } finally {
      setSending(false);
    }
  };
  const openEditor = (plan: Execution) => {
    const planned = portfolioStepOf(plan);
    if (!planned) return;
    setDraft(draftOf(planned.params));
    setEditing(true);
  };
  const edited = draft ? adjustedParams(params, draft) : null;
  const valid =
    edited !== null &&
    edited.adsets.length > 0 &&
    optimizerPortfolioParamsSchema.safeParse(edited).success;
  const save = async () => {
    if (!edited || !valid) return;
    const saved = settle(
      await runner.run({
        kind: 'edit',
        id: execution.id,
        patch: {
          title: renamed(execution.title, params.name, edited.name),
          steps: [{ title: renamed(step.title, params.name, edited.name), params: edited }],
        },
      }),
    );
    if (!saved) return;
    setEditing(false);
    // The reds of the saved plan are drawn on it: the person reads them before creating it.
    if (canApply && !executionHasRed(saved)) await approve(saved);
  };
  // PC2: the same data as a new card, filed as the original was; the same click files it once.
  const refile = async () => {
    const proposal: ExecutionProposal = {
      title: execution.title,
      ...(execution.summary ? { summary: execution.summary } : {}),
      source: execution.source,
      category: execution.category,
      ...(execution.why ? { why: execution.why } : {}),
      ...(execution.sessionRef ? { sessionRef: execution.sessionRef } : {}),
      steps: [{ title: step.title, params }],
      idempotencyKey: `portfolio-adjust-${execution.id}`,
    };
    const filed = settle(await runner.run({ kind: 'create', proposal }));
    if (filed) openEditor(filed);
  };

  const label = executionCardLabel(state, { language, platform: null, owner: null });
  const title = state === 'applied' ? words.titleCreated(params.name, params.applyMode) : execution.title;
  const shown = editing && canAdjust && draft && edited;
  const limitsOf = (of: OptimizerPortfolioParams) =>
    of.applyMode === 'autopilot' && of.autopilot ? (
      <Limits
        params={of}
        words={words}
        language={language}
        said={said}
        money={money}
        total={optimizerPortfolioDailyTotalOf(of)}
      />
    ) : null;
  const modeRow = (small: boolean) => (
    <KvRow field="portfolio_mode" label={said('portfolio_mode', params.applyMode).label}>
      {said('portfolio_mode', params.applyMode).after}
      {small ? <Small>{words.modeNote[params.applyMode]}</Small> : null}
    </KvRow>
  );
  const totalRow = (
    <KvRow field="portfolio_daily_total" label={said('portfolio_daily_total', total).label} big>
      {money(total)}
      <Small>{words.todaySum}</Small>
    </KvRow>
  );
  const adsetsLabel = said('portfolio_adsets', params.adsets.length).label;
  const creditsFact = (
    <Fact icon={Coins}>{free ? words.free : copy.creditsEstimate(credits.total)}</Fact>
  );

  return (
    <div
      className="grid gap-[8px] rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[10px] text-[12.5px] text-[var(--live-chrome-ink)]"
      data-testid="execution-plan-card"
      data-kind="optimizer_portfolio"
      data-execution-id={execution.id}
      data-status={execution.status}
      data-card-state={state}
      lang={language}
    >
      <div className="flex flex-wrap items-center gap-[6px]">
        <span
          className="text-[10px] tracking-[0.07em] text-[var(--live-chrome-ink-muted)] uppercase"
          data-testid="portfolio-eyebrow"
        >
          {words.eyebrow}
        </span>
        <span className="flex-1" />
        <span className={exStatus(STATE_TONE[state])} data-testid="execution-plan-state">
          {label}
        </span>
      </div>
      <b className="text-[13.5px] leading-[1.35] font-semibold" data-testid="portfolio-title">
        {title}
      </b>
      <div
        className="flex flex-wrap items-center gap-[5px] text-[11px] text-[var(--live-chrome-ink-muted)]"
        data-testid="portfolio-where"
      >
        <span className="inline-flex h-[18px] items-center gap-[4px] whitespace-nowrap rounded-full bg-[var(--live-chrome-accent-soft)] px-[7px] text-[10.5px] font-semibold text-[var(--live-chrome-accent-ink)] [&_svg]:size-[11px]">
          <Gauge aria-hidden="true" />
          {words.optimizer}
        </span>
        <span className="inline-flex h-[18px] items-center gap-[4px] whitespace-nowrap rounded-full bg-[var(--live-platform-meta-soft)] px-[6px] text-[10.5px] font-semibold text-[var(--live-platform-meta-ink)]">
          <span aria-hidden="true" className="size-[6px] rounded-full bg-[var(--live-platform-meta)]" />
          Meta
        </span>
        {target?.accountName ? (
          <>
            <span className="min-w-0 truncate">{target.accountName}</span>
            <span aria-hidden="true">·</span>
          </>
        ) : null}
        <OriginChip source={execution.source} />
        <InternalChip execution={execution} />
      </div>

      {shown ? (
        <>
          <label className="flex items-center gap-[10px] text-[11.5px] text-[var(--live-chrome-ink-muted)] max-sm:gap-[8px]">
            <span className="w-[52px] flex-none max-sm:w-[44px]">{words.name}</span>
            <span className="flex h-[28px] min-w-0 flex-1 items-center gap-[6px] rounded-[7px] border border-[var(--live-chrome-accent)] bg-[var(--live-chrome-app)] px-[9px] shadow-[0_0_0_3px_var(--live-chrome-accent-soft)]">
              <input
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[12.5px] text-[var(--live-chrome-ink)] outline-none"
                value={draft.name}
                maxLength={120}
                onChange={(event) => {
                  const name = event.target.value;
                  setDraft((current) => current && { ...current, name });
                }}
                data-testid="portfolio-edit-name"
              />
              <Pencil aria-hidden="true" className="size-[13px] flex-none" />
            </span>
          </label>
          <ModePicker
            draft={draft}
            onMode={(mode) => setDraft((current) => current && { ...current, mode })}
            words={words}
            // The three modes for every reader (mockups 2-ajustar and 6-modo, owner PC11 a): a
            // member picks autopilot too, is told an admin turns it on, and the server holds the
            // request for one («Espera a un administrador»).
            modes={['recommend', 'observe', 'autopilot']}
            said={said}
          />
          {draft.mode === 'autopilot' ? (
            <>
              <ModeNote mode="autopilot" language={language} />
              {limitsOf(edited)}
            </>
          ) : (
            <p
              className="m-0 text-[11px] text-[var(--live-chrome-ink-muted)]"
              data-testid="portfolio-mode-hint"
            >
              {[
                words.hintObserve,
                isAdmin ? words.hintAutopilotAdmin : words.hintAutopilotMember,
              ].join(' ')}
            </p>
          )}
          {draft.mode === 'autopilot' ? (
            // Mockup 6-modo: on autopilot the ad sets read as on the card (no boxes, the best cost
            // in green) and the limits box carries the daily cap. The boxes and «Total diario» are
            // the other modes' (mockup 2-ajustar).
            <SetList params={edited} words={words} money={money} unit={unit} />
          ) : (
            <>
              <SetList
                params={params}
                words={words}
                money={money}
                unit={unit}
                chosen={draft.chosen}
                onToggle={(id) =>
                  setDraft(
                    (current) =>
                      current && {
                        ...current,
                        chosen: current.chosen.includes(id)
                          ? current.chosen.filter((one) => one !== id)
                          : [...current.chosen, id],
                      },
                  )
                }
              />
              <p
                className="m-0 flex flex-wrap items-baseline gap-[6px] rounded-[8px] bg-[var(--live-chrome-side)] px-[9px] py-[7px] text-[11.5px] text-[var(--live-chrome-ink-muted)]"
                data-testid="portfolio-total"
              >
                <span>{said('portfolio_daily_total', edited.dailyTotal).label}</span>
                <b className="text-[14px] font-bold tabular-nums text-[var(--live-chrome-ink)]">
                  {money(edited.dailyTotal)}
                </b>
                <span>{words.totalOf(edited.adsets.length)}</span>
              </p>
              {edited.adsets.length === 0 ? (
                <p
                  className="m-0 text-[11.5px] font-medium text-[var(--live-chrome-bad)]"
                  role="alert"
                >
                  {words.pickOne}
                </p>
              ) : null}
            </>
          )}
          <Facts>
            {draft.mode === 'autopilot' && !isAdmin ? (
              <Fact icon={Shield}>{words.adminTurnsOn}</Fact>
            ) : null}
            {creditsFact}
            {reversible ? <Fact icon={RotateCcw}>{words.reversible}</Fact> : null}
          </Facts>
        </>
      ) : null}

      {!shown && state === 'to_approve' ? (
        <>
          <Kv>
            <KvRow field="portfolio_objective" label={said('portfolio_objective', params.objective).label}>
              {said('portfolio_objective', params.objective).after}
              <Small>{words.objectiveNote(unit)}</Small>
            </KvRow>
            {modeRow(true)}
            {totalRow}
          </Kv>
          <SetList params={params} words={words} money={money} unit={unit} />
          <LeftOut params={params} words={words} />
          {red ? (
            <Note tone="bad" icon={TriangleAlert} testId="portfolio-reds">
              {reds.map((check) => check.reason[language].trim()).join(' ')}
            </Note>
          ) : null}
          <ModeNote mode={params.applyMode} language={language} />
          {limitsOf(params)}
          {execution.why ? (
            <p
              className="m-0 text-[11.5px] text-[var(--live-chrome-ink-muted)]"
              data-testid="execution-plan-why"
            >
              <b className="font-medium text-[var(--live-chrome-ink)]">{copy.card.why}</b>{' '}
              {execution.why}
            </p>
          ) : null}
          <Facts>
            {autopilot && !isAdmin ? <Fact icon={Shield}>{words.adminTurnsOn}</Fact> : null}
            {creditsFact}
            {reversible ? <Fact icon={RotateCcw}>{words.reversible}</Fact> : null}
          </Facts>
        </>
      ) : null}

      {state === 'applying' ? (
        <>
          <Kv>
            {modeRow(false)}
            {totalRow}
          </Kv>
          <p
            className="m-0 flex items-center gap-[6px] text-[11.5px] font-medium text-[var(--live-chrome-accent-ink)]"
            role="status"
            data-testid="portfolio-applying"
          >
            <Spinner
              aria-hidden="true"
              className="size-[13px] shrink-0 animate-spin motion-reduce:animate-none"
            />
            {words.applying}
          </p>
        </>
      ) : null}

      {state === 'waiting_admin' ? (
        <>
          <Kv>
            {modeRow(false)}
            {totalRow}
            <KvRow field="portfolio_adsets" label={adsetsLabel}>
              {words.adsetsCount(params.adsets.length)} ·{' '}
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 font-medium text-[var(--live-chrome-accent-ink)] hover:underline"
                onClick={() => setShowSets((open) => !open)}
                aria-expanded={showSets}
                data-testid="portfolio-see-sets"
              >
                {showSets ? words.hide : words.see}
              </button>
            </KvRow>
          </Kv>
          {showSets ? <SetList params={params} words={words} money={money} unit={unit} /> : null}
          {limitsOf(params)}
          <Note tone="warn" icon={Shield} testId="portfolio-waiting" role="status">
            {autopilot ? words.waitingAutopilot : words.waitingBrand}
          </Note>
          <Facts>
            {approver ? (
              <Fact icon={UserRound} testId="execution-plan-approved-by">
                {autopilot
                  ? words.requestedBy(approver, approverRole, approvedAt)
                  : words.approvedBy(approver, approverRole, approvedAt)}
              </Fact>
            ) : null}
            {creditsFact}
          </Facts>
        </>
      ) : null}

      {state === 'applied' ? (
        <>
          <Kv>
            {modeRow(false)}
            <KvRow field="portfolio_adsets" label={adsetsLabel} good>
              {words.heldOf(held ?? params.adsets.length, params.adsets.length)}
            </KvRow>
            {nextCycleAt ? (
              <KvRow field="portfolio_next_cycle" label={words.firstRun[params.applyMode]}>
                {hydrated ? words.when(nextCycleAt) : null}
              </KvRow>
            ) : null}
          </Kv>
          {limitsOf(params)}
          <Facts>
            <Fact icon={CircleCheck} good testId="portfolio-confirmed">
              {words.created(clockOf(verified?.at ?? execution.updatedAt))}
            </Fact>
            {approver ? (
              <Fact icon={UserRound} testId="execution-plan-approved-by">
                {autopilot
                  ? words.turnedOnBy(approver, approverRole, null)
                  : words.approvedBy(approver, approverRole, null)}
              </Fact>
            ) : null}
          </Facts>
          <Note tone="info" icon={Info} testId="portfolio-applied-note">
            {words.appliedNote[params.applyMode]}
          </Note>
        </>
      ) : null}

      {state === 'sent_unconfirmed' || state === 'undone' || state === 'undo_unconfirmed' ? (
        <>
          <Kv>
            {modeRow(false)}
            <KvRow field="portfolio_adsets" label={adsetsLabel}>
              {words.adsetsCount(params.adsets.length)}
            </KvRow>
          </Kv>
          <p
            className="m-0 text-[11.5px] text-[var(--live-chrome-ink-muted)]"
            role={state === 'undone' ? undefined : 'status'}
            data-testid={
              state === 'sent_unconfirmed'
                ? 'portfolio-unconfirmed'
                : state === 'undone'
                  ? 'portfolio-undone'
                  : 'portfolio-undo-unconfirmed'
            }
          >
            {state === 'sent_unconfirmed'
              ? words.sentUnconfirmed
              : state === 'undone'
                ? words.undone
                : words.undoUnconfirmed}
          </p>
        </>
      ) : null}

      {state === 'not_applied' && !shown ? (
        <>
          <Kv>
            {modeRow(false)}
            <KvRow field="portfolio_adsets" label={adsetsLabel}>
              {held === null
                ? words.asked(params.adsets.length)
                : words.askedHeld(params.adsets.length, held)}
            </KvRow>
          </Kv>
          <Note tone="bad" icon={TriangleAlert} testId="execution-plan-reason" role="alert">
            {failed?.error?.reason?.[language] ??
              (step.status === 'done' ? words.readDiffers : words.notAppliedFallback)}
          </Note>
          <Facts>
            {approver ? (
              <Fact icon={UserRound} testId="execution-plan-approved-by">
                {words.approvedBy(approver, approverRole, approvedAt)}
              </Fact>
            ) : null}
            {creditsFact}
          </Facts>
        </>
      ) : null}

      {state === 'discarded' ? (
        <>
          <Kv>
            {modeRow(false)}
            {totalRow}
          </Kv>
          <p className="m-0 text-[11.5px] text-[var(--live-chrome-ink-muted)]">{card.discarded}</p>
        </>
      ) : null}

      {asksNote && canApply ? (
        <label className="grid gap-[4px] text-[11.5px]">
          <span className="font-semibold text-[var(--live-chrome-bad)]">{copy.exceptionLabel}</span>
          <textarea
            className="min-h-[56px] w-full rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[9px] py-[5px] text-[12.5px] text-[var(--live-chrome-ink)] outline-none focus-visible:border-[var(--live-chrome-accent)]"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={copy.exceptionPlaceholder}
            maxLength={1000}
            data-testid="execution-plan-exception"
          />
          <span className="text-[var(--live-chrome-ink-muted)]">{copy.exceptionHint}</span>
        </label>
      ) : null}

      <div className="flex flex-wrap items-center gap-[6px] border-t border-[var(--live-chrome-line)] pt-[8px] empty:hidden">
        {shown ? (
          <>
            <button
              type="button"
              className={exButton('pri')}
              onClick={() => void save()}
              disabled={runner.pending || sending || !valid}
              data-testid="portfolio-save"
            >
              {canApply ? <Play aria-hidden="true" /> : null}
              {!canApply
                ? words.saveAdjustments
                : draft.mode === 'autopilot'
                  ? words.createAutopilot
                  : words.createWith(edited.adsets.length)}
            </button>
            <button
              type="button"
              className={exButton('plain')}
              onClick={() => setEditing(false)}
              data-testid="portfolio-cancel"
            >
              {words.cancelAdjustments}
            </button>
          </>
        ) : (
          <>
            {canApply && state === 'to_approve' ? (
              <button
                type="button"
                className={exButton('pri')}
                onClick={() => void approve(execution)}
                disabled={runner.pending || (asksNote && note.trim().length < 10)}
                data-testid="portfolio-create"
              >
                <Play aria-hidden="true" />
                {autopilot ? words.createAutopilot : words.create}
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
                {card.approveAsAdmin}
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
                <RotateCw aria-hidden="true" />
                {card.retry}
              </button>
            ) : null}
            {(state === 'applied' || state === 'sent_unconfirmed' || state === 'not_applied') &&
            undoable ? (
              <button
                type="button"
                className={exButton('plain')}
                onClick={() => void runner.run({ kind: 'undo', id: execution.id }).then(settle)}
                disabled={runner.pending}
                data-testid="execution-plan-undo"
              >
                <RotateCcw aria-hidden="true" />
                {card.undo}
              </button>
            ) : null}
            {(canAdjust && state === 'to_approve' && !sending) || canRefile ? (
              <button
                type="button"
                className={exButton('plain')}
                onClick={() => (canRefile ? void refile() : openEditor(execution))}
                disabled={runner.pending}
                data-testid="execution-plan-edit"
              >
                <Pencil aria-hidden="true" />
                {card.adjust}
              </button>
            ) : null}
            {canDiscard && !sending ? (
              <button
                type="button"
                className={exButton('quiet')}
                onClick={() =>
                  void runner.run({ kind: 'discard', id: execution.id }).then(settle)
                }
                disabled={runner.pending}
                data-testid="execution-plan-discard"
              >
                {card.discard}
              </button>
            ) : null}
            {state === 'applied' ? (
              <Link
                href={OPTIMIZER_HREF}
                className={`${EX_LINK} ml-auto`}
                data-testid="portfolio-open-optimizer"
              >
                {words.openOptimizer}
                <ArrowUpRight aria-hidden="true" />
              </Link>
            ) : state === 'waiting_admin' ||
              state === 'sent_unconfirmed' ||
              state === 'undone' ||
              state === 'undo_unconfirmed' ? (
              <button
                type="button"
                className={`${EX_LINK} ml-auto`}
                onClick={() => openExecute(execution.id)}
                data-testid="execution-plan-see-execute"
              >
                {card.seeInExecute}
                <ArrowUpRight aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

// ── Pieces (approve-card vocabulary: kv box, set list, notes, facts) ─────────────────────────

function Kv({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-[4px] rounded-[8px] bg-[var(--live-chrome-side)] px-[9px] py-[7px] tabular-nums">
      {children}
    </div>
  );
}

function KvRow({
  field,
  label,
  big = false,
  good = false,
  children,
}: {
  field: string;
  label: string;
  big?: boolean;
  good?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-[8px]" data-testid="portfolio-kv-row" data-field={field}>
      <span className="w-[92px] flex-none text-[11.5px] text-[var(--live-chrome-ink-muted)] max-sm:w-[84px]">
        {label}
      </span>
      <span
        className={cn(
          'min-w-0',
          big ? 'text-[14px] font-bold' : 'text-[12.5px] font-semibold',
          good && 'text-[var(--live-chrome-good)]',
        )}
      >
        {children}
      </span>
    </div>
  );
}

function Small({ children }: { children: ReactNode }) {
  return (
    <small className="ml-[5px] text-[11.5px] font-normal text-[var(--live-chrome-ink-muted)]">
      {children}
    </small>
  );
}

function SetList({
  params,
  words,
  money,
  unit,
  chosen,
  onToggle,
}: {
  params: OptimizerPortfolioParams;
  words: PortfolioCopy;
  money: (value: number) => string;
  unit: string;
  /** Editing («Ajustar»): the ids kept, and the toggle. */
  chosen?: readonly string[];
  onToggle?: (id: string) => void;
}) {
  const edit = chosen !== undefined && onToggle !== undefined;
  const costs = params.adsets
    .map((adset) => adset.costPerResult7d)
    .filter((cost): cost is number => typeof cost === 'number');
  const best = !edit && costs.length > 1 ? Math.min(...costs) : null;
  // One grid for the list, each row a subgrid: the spend and cost columns line up across rows.
  const row = edit
    ? 'col-span-full grid grid-cols-subgrid items-center'
    : 'col-span-full grid grid-cols-subgrid items-baseline';
  return (
    <div
      className={cn(
        'grid gap-x-[10px] max-sm:gap-x-[8px]',
        edit
          ? 'grid-cols-[16px_minmax(0,1fr)_auto_auto]'
          : 'grid-cols-[minmax(0,1fr)_auto_auto]',
      )}
      data-testid="portfolio-sets"
    >
      <p
        className="col-span-full m-0 mb-[2px] text-[11px] text-[var(--live-chrome-ink-muted)]"
        data-testid="portfolio-sets-head"
      >
        {words.setsHead(params.adsets.length, unit)}
      </p>
      {params.adsets.map((adset, index) => {
        const on = !edit || chosen.includes(adset.id);
        const isBest = best !== null && adset.costPerResult7d === best;
        const cells = (
          <>
            <span className="min-w-0">{adset.name}</span>
            <span className="text-right font-medium tabular-nums">
              {typeof adset.spend7d === 'number' ? money(adset.spend7d) : '—'}
            </span>
            <span
              className={cn(
                'text-right whitespace-nowrap tabular-nums',
                isBest
                  ? 'font-semibold text-[var(--live-chrome-good)]'
                  : 'text-[var(--live-chrome-ink-muted)]',
              )}
            >
              {typeof adset.costPerResult7d === 'number'
                ? words.perUnit(money(adset.costPerResult7d), unit)
                : words.noResults}
            </span>
          </>
        );
        const line = cn(
          row,
          'py-[3px] text-[12px]',
          index > 0 && 'border-t border-[var(--live-chrome-line)]',
          !on && 'text-[var(--live-chrome-ink-faint)] [&_span]:text-[var(--live-chrome-ink-faint)]',
        );
        if (!edit)
          return (
            <div key={adset.id} className={line} data-testid="portfolio-set" data-best={isBest}>
              {cells}
            </div>
          );
        return (
          <label key={adset.id} className={cn(line, 'cursor-pointer')} data-testid="portfolio-set">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={on}
              onChange={() => onToggle(adset.id)}
              data-testid="portfolio-set-check"
            />
            <span
              aria-hidden="true"
              className={cn(
                'grid size-[15px] place-items-center rounded-[4px] border-[1.5px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--live-chrome-accent)] [&_svg]:size-[11px] [&_svg]:stroke-[2.5]',
                on
                  ? 'border-[var(--live-chrome-accent)] bg-[var(--live-chrome-accent)] text-[var(--live-chrome-on-accent)]'
                  : 'border-[var(--live-chrome-ink-faint)] bg-[var(--live-chrome-app)]',
              )}
            >
              {on ? <Check /> : null}
            </span>
            {cells}
          </label>
        );
      })}
    </div>
  );
}

function LeftOut({ params, words }: { params: OptimizerPortfolioParams; words: PortfolioCopy }) {
  const rows = params.leftOut ?? [];
  if (rows.length === 0) return null;
  return (
    <p
      className="m-0 text-[11px] leading-[1.45] text-[var(--live-chrome-ink-muted)]"
      data-testid="portfolio-left-out"
    >
      <b className="font-semibold text-[var(--live-chrome-ink)]">{words.leftOut}</b>{' '}
      {rows.map(words.leftOutRow).join(' · ')}.
    </p>
  );
}

const NOTE_TONE = {
  info: 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  warn: 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-chrome-ink)] [&_svg]:text-[var(--live-chrome-warn)]',
  bad: 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]',
} as const;

function Note({
  tone,
  icon: Icon,
  testId,
  role,
  children,
}: {
  tone: keyof typeof NOTE_TONE;
  icon: IconComponent;
  testId: string;
  role?: 'status' | 'alert';
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-[7px] rounded-[8px] px-[9px] py-[7px] text-[11.5px] leading-[1.45]',
        NOTE_TONE[tone],
      )}
      role={role}
    >
      <Icon aria-hidden="true" className="mt-px size-[14px] flex-none" />
      <p className="m-0" data-testid={testId}>
        {children}
      </p>
    </div>
  );
}

function ModeNote({ mode, language }: { mode: Mode; language: 'es' | 'en' }) {
  return (
    <Note tone="info" icon={Info} testId="portfolio-mode-note">
      {optimizerPortfolioModeNote(mode)[language]}
    </Note>
  );
}

function Limits({
  params,
  words,
  language,
  said,
  money,
  total,
}: {
  params: OptimizerPortfolioParams;
  words: PortfolioCopy;
  language: 'es' | 'en';
  said: (field: string, after: number) => { label: string; after: string };
  money: (value: number) => string;
  total: number;
}) {
  if (!params.autopilot) return null;
  const change = said('portfolio_max_change_pct', params.autopilot.maxChangePct);
  const cap = said('portfolio_max_daily_apply', params.autopilot.maxDailyApply);
  const source = params.autopilot.maxChangeSource;
  const row = 'flex items-baseline gap-[8px] tabular-nums';
  return (
    <div
      className="grid gap-[4px] rounded-[8px] border border-[var(--live-chrome-line)] px-[9px] py-[7px]"
      data-testid="portfolio-limits"
    >
      <p className="m-0 flex items-center gap-[6px] text-[11.5px] font-semibold [&_svg]:size-[13px] [&_svg]:text-[var(--live-chrome-ink-muted)]">
        <Gauge aria-hidden="true" />
        {words.limits}
      </p>
      <div className={row} data-testid="portfolio-limit">
        <span className="w-[140px] flex-none text-[11.5px] text-[var(--live-chrome-ink-muted)]">
          {change.label}
        </span>
        <b className="text-[12.5px] font-semibold">
          {change.after}
          {source ? <Small>{words.limitSource[source]}</Small> : null}
        </b>
      </div>
      <div className={row} data-testid="portfolio-limit">
        <span className="w-[140px] flex-none text-[11.5px] text-[var(--live-chrome-ink-muted)]">
          {cap.label}
        </span>
        <b className="text-[12.5px] font-semibold">
          {money(params.autopilot.maxDailyApply)}
          {params.autopilot.maxDailyApply === total ? <Small>{words.todayTotal}</Small> : null}
        </b>
      </div>
      <p className="m-0 text-[11px] text-[var(--live-chrome-ink-muted)]">
        {optimizerPortfolioAutopilotRules(language)}
      </p>
    </div>
  );
}

function ModePicker({
  draft,
  onMode,
  words,
  modes,
  said,
}: {
  draft: Draft;
  onMode: (mode: Mode) => void;
  words: PortfolioCopy;
  modes: readonly Mode[];
  said: (field: string, after: string) => { after: string };
}) {
  const group = useId();
  // Inline beside its label, as the mockups draw it; on a phone the segments are tighter so the
  // three fit on the label's line, and a screen too narrow for them takes them to the next line.
  return (
    <div className="flex flex-wrap items-center gap-x-[10px] gap-y-[4px] text-[11.5px] text-[var(--live-chrome-ink-muted)] max-sm:gap-x-[8px]">
      <span className="w-[52px] flex-none max-sm:w-[44px]">{words.mode}</span>
      <div
        className="inline-flex max-w-full flex-nowrap rounded-[8px] bg-[var(--live-chrome-neutral-soft)] p-[2px]"
        role="radiogroup"
        aria-label={words.mode}
      >
        {modes.map((mode) => {
          const on = draft.mode === mode;
          return (
            <label
              key={mode}
              className={cn(
                'inline-flex h-[24px] cursor-pointer items-center justify-center whitespace-nowrap rounded-[6px] px-[10px] text-[11.5px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--live-chrome-accent)] max-sm:h-auto max-sm:min-h-[36px] max-sm:px-[7px] max-sm:text-[11px]',
                on
                  ? 'bg-[var(--live-chrome-app)] font-semibold text-[var(--live-chrome-ink)] shadow-[0_1px_2px_rgba(20,10,60,0.1)]'
                  : 'font-medium text-[var(--live-chrome-ink-muted)]',
              )}
            >
              <input
                type="radio"
                className="sr-only"
                name={`portfolio-mode-${group}`}
                value={mode}
                checked={on}
                onChange={() => onMode(mode)}
              />
              {said('portfolio_mode', mode).after}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function Facts({ children }: { children: ReactNode }) {
  return (
    <p
      className="m-0 flex flex-wrap gap-x-[10px] gap-y-[4px] text-[11px] text-[var(--live-chrome-ink-muted)]"
      data-testid="portfolio-facts"
    >
      {children}
    </p>
  );
}

function Fact({
  icon: Icon,
  good = false,
  testId,
  children,
}: {
  icon: IconComponent;
  good?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-start gap-[4px]" data-testid={testId}>
      <Icon
        aria-hidden="true"
        className={cn('mt-[2px] size-[12px] flex-none', good && 'text-[var(--live-chrome-good)]')}
      />
      {children}
    </span>
  );
}
