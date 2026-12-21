'use client';

// F43 — "Una regla dicha en el chat se muestra como un diagrama de flujo editable que corre como
// automatización. Antes de activarla se muestra cuántas veces se habría disparado en los últimos 30
// días. Sus acciones pasan por la bandeja salvo autonomía automática."
//
// The sentence is parsed by the Backend (its grammar first, a model only to structure what was
// said), drawn as an editable RuleDiagram, replayed over 30 days of real data, then sent to the
// inbox as Watchman rules — or approved there in the same step by someone who may approve.

import type { SpokenRule, TimeseriesData } from '@continuum/contracts';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { liveErrorText } from '../errorCopy';
import { type RuleBacktest, useArmRule, useBacktestRule, useParseRule } from './api';
import { type AgencyCopy, useAgencyCopy, useAgencyLocale } from './copy';
import { RuleDiagram } from './RuleDiagram';

function cellTone(value: number | null): string {
  if (value === null)
    return 'bg-[repeating-linear-gradient(45deg,var(--muted)_0_3px,transparent_3px_6px)]';
  return value === 1 ? 'bg-destructive' : 'bg-muted';
}

function Strip({
  label,
  points,
  copy,
}: {
  label: string;
  points: TimeseriesData['series'][number]['points'];
  copy: AgencyCopy;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <ol className="grid grid-cols-[repeat(30,minmax(0,1fr))] gap-0.5" aria-label={label}>
        {points.map((point) => (
          <li
            key={point.t}
            title={`${point.t}: ${point.value === null ? copy.rulesNotMeasured : point.value === 1 ? copy.rulesFired : copy.rulesNotFired}`}
            className={cn('h-4 rounded-[2px]', cellTone(point.value))}
          />
        ))}
      </ol>
    </div>
  );
}

export function BacktestResult({ backtest }: { backtest: RuleBacktest }) {
  const copy = useAgencyCopy();
  if (backtest.status !== 'ready' || !backtest.data)
    return (
      <p className="text-sm text-muted-foreground" data-testid="backtest-unavailable">
        {backtest.reason ?? copy.failed}
      </p>
    );
  const data = backtest.data;
  const fired = data.series.find((series) => series.key === 'fired');
  const conditions = data.series.filter((series) => series.key !== 'fired');
  const fires = data.summary?.value ?? 0;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3" data-testid="backtest-result">
      <p className="text-base font-semibold">{copy.rulesFires(fires, fired?.points.length ?? 0)}</p>
      {fired ? <Strip label={copy.rulesFired} points={fired.points} copy={copy} /> : null}
      {conditions.map((series) => (
        <Strip key={series.key} label={series.label} points={series.points} copy={copy} />
      ))}
      {data.summary?.note ? (
        <p className="text-xs text-muted-foreground">{data.summary.note}</p>
      ) : null}
      {data.eventMarks && data.eventMarks.events.length > 0 ? (
        <ul className="flex flex-col gap-0.5 text-xs">
          {data.eventMarks.events.map((event) => (
            <li key={event.date} className="tabular-nums">
              <span className="text-muted-foreground">{event.date}</span> · {event.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export type SpokenRuleBuilderProps = { brandId: string; initialText?: string; className?: string };

export function SpokenRuleBuilder({
  brandId,
  initialText = '',
  className,
}: SpokenRuleBuilderProps) {
  const copy = useAgencyCopy();
  const locale = useAgencyLocale();
  const [text, setText] = useState(initialText);
  const [rule, setRule] = useState<SpokenRule | null>(null);
  const parse = useParseRule();
  const backtest = useBacktestRule();
  const arm = useArmRule(brandId);

  const read = () =>
    parse.mutate(
      { brandId, text: text.trim(), locale },
      {
        onSuccess: (answer) => {
          setRule(answer.rule);
          backtest.reset();
          arm.reset();
        },
      },
    );
  const edit = (next: SpokenRule) => {
    setRule(next);
    backtest.reset();
    arm.reset();
  };
  const writes =
    rule?.actions.some((a) => a.kind === 'pause' || a.kind === 'budget_change') ?? false;
  const gated = rule ? rule.match === 'all' && rule.conditions.length > 1 : false;

  return (
    <section className={cn('flex flex-col gap-3', className)} aria-labelledby="spoken-rule-title">
      <header>
        <h2 id="spoken-rule-title" className="text-lg font-semibold">
          {copy.rulesTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{copy.rulesDescription}</p>
      </header>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="spoken-rule-text" className="sr-only">
          {copy.rulesTitle}
        </Label>
        <Textarea
          id="spoken-rule-text"
          rows={2}
          maxLength={1000}
          placeholder={copy.rulesPlaceholder}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div>
        <Button onClick={read} disabled={!text.trim() || parse.isPending}>
          {parse.isPending ? copy.rulesParsing : copy.rulesParse}
        </Button>
      </div>
      {parse.isError ? (
        <p className="text-sm text-destructive">
          {liveErrorText(parse.error, locale, copy.failed)}
        </p>
      ) : null}
      {rule ? (
        <>
          <RuleDiagram rule={rule} onChange={edit} disabled={arm.isPending} />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={backtest.isPending}
              onClick={() => backtest.mutate({ brandId, rule, locale })}
            >
              {backtest.isPending ? copy.rulesBacktesting : copy.rulesBacktest}
            </Button>
          </div>
          {backtest.isError ? <p className="text-sm text-destructive">{copy.failed}</p> : null}
          {backtest.data ? <BacktestResult backtest={backtest.data} /> : null}
          {backtest.data?.status === 'ready' ? (
            <div className="flex flex-col gap-2">
              {gated ? <p className="text-xs text-muted-foreground">{copy.rulesGateNote}</p> : null}
              {writes ? (
                <p className="text-xs text-muted-foreground">{copy.rulesWritesNote}</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={arm.isPending || arm.isSuccess}
                  onClick={() => arm.mutate({ brandId, rule, approve: false, locale })}
                >
                  {arm.isPending ? copy.rulesArming : copy.rulesArm}
                </Button>
                <Button
                  variant="outline"
                  disabled={arm.isPending || arm.isSuccess}
                  onClick={() => arm.mutate({ brandId, rule, approve: true, locale })}
                >
                  {copy.rulesArmApprove}
                </Button>
              </div>
              {arm.isError ? (
                <p className="text-sm text-destructive">
                  {liveErrorText(arm.error, locale, copy.failed)}
                </p>
              ) : null}
              {arm.data ? (
                <div className="text-sm" data-testid="rule-armed">
                  <p className="font-medium">{copy.rulesArmed(arm.data.actions.length)}</p>
                  <ul className="text-muted-foreground">
                    {arm.data.actions.map((action) => (
                      <li key={action.id}>
                        {action.title} · {action.status}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
