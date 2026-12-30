'use client';

// 5 · ¿Funcionó?: every done change, its metric before and at 7 and 14 days, and the verdict
// (worked, got worse, no change, still measuring). The trend draws the measured points with the
// day of the change marked. A change that got worse can be reverted where its steps allow it.

import { type Execution, executionMoneyCurrency } from '@continuum/contracts';
import { Activity, CircleCheck, CircleX, Minus, Undo2 } from '@/components/icons';
import { useExecuteCopy, useExecuteLocale } from './copy';
import { dayMonth, metricName, metricValue, signedPercent } from './format';
import { type Audience, canUndo, changePercent, type Measured, measuredOf } from './model';
import { InternalChip, OriginChip, type Runner } from './parts';
import {
  type DeltaTone,
  EX_EMPTY,
  EX_FUNC_GRID,
  EX_LINK,
  EX_MOD,
  EX_SEC,
  EX_SH,
  EX_SH_COUNT,
  EX_SH_SUB,
  EX_SH_TITLE,
  EX_TABLE_HEAD,
  exDelta,
  exSectionIcon,
  exVerdict,
} from './styles';

const W = 120;
const H = 34;
const P = 3;

/** Before, the day of the change, 7 and 14 days: the line stays flat until the change. */
function Trend({ points, tone, label }: { points: number[]; tone: DeltaTone; label: string }) {
  if (points.length < 2) return null;
  const series = [points[0] ?? 0, ...points];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const range = max - min || 1;
  const x = (i: number) => P + (i * (W - 2 * P)) / (series.length - 1);
  const y = (n: number) => P + ((max - n) * (H - 2 * P)) / range;
  const d = series.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join(' ');
  const mark = x(1);
  const last = series.length - 1;
  const end =
    tone === 'up'
      ? 'var(--live-chrome-good)'
      : tone === 'down'
        ? 'var(--live-chrome-bad)'
        : 'var(--live-chrome-ink-faint)';
  return (
    <svg
      className="block h-[34px] w-[120px] @max-[780px]/execute:h-[40px] @max-[780px]/execute:w-full"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <rect
        x={mark}
        y={0}
        width={W - mark}
        height={H}
        fill="var(--live-chrome-accent-soft)"
        opacity={0.55}
      />
      <line
        x1={mark}
        x2={mark}
        y1={0}
        y2={H}
        stroke="var(--live-chrome-ink-faint)"
        strokeWidth={1}
        strokeDasharray="2 2"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={d}
        fill="none"
        stroke="var(--live-chrome-accent)"
        strokeWidth={1.6}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={`M${x(last).toFixed(1)} ${y(series[last] ?? 0).toFixed(1)}h0`}
        stroke={end}
        strokeWidth={6}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Whether a move is good news for the metric (its `better` direction), as the delta's tone. */
function toneOf(change: number | null, better: 'up' | 'down' | null): DeltaTone {
  if (change === null || Math.abs(change) < 5 || better === null) return 'flat';
  const improved = better === 'up' ? change > 0 : change < 0;
  return improved ? 'up' : 'down';
}

function Figure({ label, value, note }: { label: string; value: string; note: React.ReactNode }) {
  return (
    <div className="grid justify-items-start gap-[2px] tabular-nums">
      <span className="hidden text-[10px] font-semibold tracking-[0.05em] text-[var(--live-chrome-ink-muted)] uppercase @max-[780px]/execute:block">
        {label}
      </span>
      <b className="text-[13px] font-semibold">{value}</b>
      {note}
    </div>
  );
}

function WorkedRow({
  measured,
  audience,
  runner,
}: {
  measured: Measured;
  audience: Audience;
  runner: Runner;
}) {
  const copy = useExecuteCopy();
  const locale = useExecuteLocale();
  const { execution, at7, at14, verdict, before } = measured;
  const metric = execution.expectedImpact?.metric ?? at14?.metric ?? at7?.metric ?? null;
  const currency = executionMoneyCurrency(execution);
  const better = execution.expectedImpact?.better ?? null;
  const after7 = at7?.measuredAt ? at7.after : null;
  const after14 = at14?.measuredAt ? at14.after : null;
  const change7 = changePercent(before, after7);
  const change14 = changePercent(before, after14);
  const tone = toneOf(change14 ?? change7, better);
  const points = [before, after7, after14].filter((n): n is number => n !== null);
  const verdictTone = verdict === 'worked' ? 'ok' : verdict === 'did_not_work' ? 'bad' : 'flat';
  const VerdictIcon =
    verdict === 'worked' ? CircleCheck : verdict === 'did_not_work' ? CircleX : Minus;
  const delta = (change: number | null) =>
    change === null ? (
      <small className="text-[10px] text-[var(--live-chrome-ink-faint)]">{copy.measuring}</small>
    ) : (
      <span className={exDelta(toneOf(change, better))}>{signedPercent(change)}</span>
    );
  return (
    <div
      className={`${EX_FUNC_GRID} border-t border-[var(--live-chrome-line)] px-[12px] py-[10px] first:border-t-0 @max-[780px]/execute:grid-cols-3 @max-[780px]/execute:gap-x-[12px] @max-[780px]/execute:gap-y-[8px] @max-[780px]/execute:p-[12px] @max-[780px]/execute:[grid-template-areas:"ch_ch_ch"_"met_met_met"_"a_s7_s14"_"spk_spk_spk"_"verd_verd_verd"]`}
      data-testid="execute-worked-row"
      data-verdict={verdict ?? 'pending'}
    >
      <div className="grid min-w-0 gap-[3px] @max-[780px]/execute:[grid-area:ch]">
        <b className="leading-[1.35] font-semibold">{execution.title}</b>
        <span className="flex flex-wrap items-center gap-[6px] text-[11px] text-[var(--live-chrome-ink-muted)]">
          <OriginChip source={execution.source} />
          <InternalChip execution={execution} />
          {execution.executedAt ? copy.doneOn(dayMonth(execution.executedAt, locale)) : null}
        </span>
      </div>
      <div className="grid gap-[2px] text-[11.5px] text-[var(--live-chrome-ink-muted)] @max-[780px]/execute:[grid-area:met]">
        <b className="font-medium text-[var(--live-chrome-ink)]">{metricName(metric, locale)}</b>
      </div>
      <div className="@max-[780px]/execute:[grid-area:a]">
        <Figure
          label={copy.workedHead.before}
          value={metricValue(before, metric, locale, currency)}
          note={
            <small className="text-[10px] text-[var(--live-chrome-ink-faint)]">
              {copy.beforeNote}
            </small>
          }
        />
      </div>
      <div className="@max-[780px]/execute:[grid-area:s7]">
        <Figure
          label={copy.workedHead.at7}
          value={metricValue(after7, metric, locale, currency)}
          note={delta(change7)}
        />
      </div>
      <div className="@max-[780px]/execute:[grid-area:s14]">
        <Figure
          label={copy.workedHead.at14}
          value={metricValue(after14, metric, locale, currency)}
          note={delta(change14)}
        />
      </div>
      <div className="@max-[1020px]/execute:hidden @max-[780px]/execute:block @max-[780px]/execute:[grid-area:spk]">
        <Trend
          points={points}
          tone={tone}
          label={copy.trendAria(
            metricValue(before, metric, locale, currency),
            metricValue(points.at(-1) ?? null, metric, locale, currency),
          )}
        />
      </div>
      <div className="grid justify-items-start gap-[4px] @max-[780px]/execute:grid-flow-col @max-[780px]/execute:items-center @max-[780px]/execute:justify-start @max-[780px]/execute:gap-[10px] @max-[780px]/execute:[grid-area:verd]">
        <span className={exVerdict(verdictTone)} data-testid="execute-verdict">
          <VerdictIcon aria-hidden="true" />
          {verdict ? copy.verdict[verdict] : copy.verdict.pending}
        </span>
        {verdict === 'did_not_work' && audience === 'agency' && canUndo(execution) ? (
          <button
            type="button"
            className={EX_LINK}
            onClick={() => void runner.run({ kind: 'undo', id: execution.id }, copy.done.undone)}
            disabled={runner.pending}
            data-testid="execute-revert"
          >
            <Undo2 aria-hidden="true" />
            {copy.revert}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ExecuteWorked({
  executions,
  audience,
  runner,
}: {
  executions: readonly Execution[];
  audience: Audience;
  runner: Runner;
}) {
  const copy = useExecuteCopy();
  const rows = measuredOf(executions, audience);
  return (
    <section className={EX_SEC} id="execute-funciono" data-testid="execute-worked">
      <div className={EX_SH}>
        <h3 className={EX_SH_TITLE}>
          <span className={exSectionIcon()}>
            <Activity aria-hidden="true" />
          </span>
          {copy.worked}
        </h3>
        <span className={EX_SH_COUNT}>{rows.length}</span>
        <span className={EX_SH_SUB}>{copy.workedSub}</span>
      </div>
      <div className={EX_MOD}>
        {rows.length === 0 ? (
          <p className={EX_EMPTY}>{copy.workedEmpty}</p>
        ) : (
          <>
            <div
              className={`${EX_FUNC_GRID} ${EX_TABLE_HEAD} px-[12px] py-[7px] @max-[780px]/execute:hidden`}
            >
              <span>{copy.workedHead.change}</span>
              <span>{copy.workedHead.metric}</span>
              <span>{copy.workedHead.before}</span>
              <span>{copy.workedHead.at7}</span>
              <span>{copy.workedHead.at14}</span>
              <span className="@max-[1020px]/execute:hidden">{copy.workedHead.trend}</span>
              <span>{copy.workedHead.verdict}</span>
            </div>
            {rows.map((measured) => (
              <WorkedRow
                key={measured.execution.id}
                measured={measured}
                audience={audience}
                runner={runner}
              />
            ))}
            <div className="flex flex-wrap items-center gap-[8px] border-t border-[var(--live-chrome-line)] bg-[var(--live-chrome-side)] px-[12px] py-[8px] text-[11px] text-[var(--live-chrome-ink-muted)]">
              <span className="inline-flex items-center gap-[5px]">
                <i className="inline-block h-[2px] w-[14px] bg-[var(--live-chrome-accent)]" />
                {copy.legendMetric}
              </span>
              <span className="inline-flex items-center gap-[5px]">
                <i className="inline-block h-[12px] w-0 border-l-[1.5px] border-dashed border-[var(--live-chrome-ink-faint)]" />
                {copy.legendChange}
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
