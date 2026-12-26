'use client';

// The scenario module with its two V2 additions (F18): the brand's economics recalculated live
// (ROAS and gross profit per day at the sliders' budget, ticket and margin) and "Aplicar este
// escenario", which files one budget proposal per moved portfolio in the inbox (never a direct
// write). The chart, the sliders and the projected results and cost per result are the scenario
// archetype's own view (archetypes/renderers/Scenario.tsx); this wrapper reads the sliders it
// draws instead of drawing a second set.

import {
  type LiveFigure,
  type LiveLinearResponse,
  projectLinearScenario,
  type ScenarioData,
} from '@continuum/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Send } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useArchetypeLocale } from '../archetypes/copy';
import { FigureValue } from '../archetypes/primitives';
import { ScenarioView, spendBySlider } from '../archetypes/renderers/Scenario';
import type { ArchetypeViewProps } from '../archetypes/types';
import { useApplyScenario } from './api';
import { useMoneyCopy } from './copy';

type Values = Record<string, number>;

const initialValues = (data: ScenarioData): Values =>
  Object.fromEntries(data.sliders.map((slider) => [slider.key, slider.current]));

/** The slider values the scenario view shows right now, keyed by `data-slider`. */
export function readSliderValues(root: HTMLElement): Values {
  const values: Values = {};
  for (const row of root.querySelectorAll<HTMLElement>('[data-slider]')) {
    const input = row.querySelector<HTMLInputElement>('input[type="range"]');
    const key = row.dataset.slider;
    if (key && input && input.value !== '') values[key] = Number(input.value);
  }
  return values;
}

const sameValues = (a: Values, b: Values) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([key, value]) => b[key] === value);

/** The budget moves the sliders hold, as the apply request's settings (moved portfolios only). */
export function scenarioSettings(
  data: ScenarioData,
  values: Readonly<Values>,
): Array<{ entityKey: string; dailySpend: number }> {
  const spend = spendBySlider(data, values);
  const models = new Map(data.models.map((model) => [model.entityKey, model]));
  return Object.entries(spend).flatMap(([entityKey, dailySpend]) => {
    const model = models.get(entityKey) as LiveLinearResponse | undefined;
    if (!model || Math.abs(dailySpend - model.currentSpend) < 0.005 * model.currentSpend) return [];
    return [{ entityKey, dailySpend }];
  });
}

export type ScenarioEconomicsReading = {
  roas: number | null;
  profitPerDay: number | null;
  currency: string | undefined;
};

/**
 * ROAS and gross profit per day at the sliders' settings. What a result is worth comes from the
 * payload: today's ROAS figure, today's projection and today's ticket fix the share of results
 * that become a sale; the ticket and margin sliders then move it. Null when the payload carries no
 * ROAS (the brand's economics are not known) or the model cannot project.
 */
export function scenarioEconomics(
  data: ScenarioData,
  values: Readonly<Values>,
): ScenarioEconomicsReading {
  const currency = data.currency ?? data.models[0]?.currency;
  const none = { roas: null, profitPerDay: null, currency };
  const roasToday = data.outcomes?.find((figure) => figure.unit === 'multiplier')?.value ?? null;
  const ticketSlider = data.sliders.find((slider) => slider.key === 'ticket');
  const marginSlider = data.sliders.find((slider) => slider.key === 'margin');
  const today = projectLinearScenario(data.models);
  if (roasToday == null || !ticketSlider || ticketSlider.current <= 0) return none;
  if (today.results == null || today.results <= 0 || today.spend <= 0) return none;
  const closeRate = (roasToday * today.spend) / (today.results * ticketSlider.current);
  const moved = projectLinearScenario(data.models, spendBySlider(data, values));
  if (moved.results == null || moved.spend <= 0) return none;
  const ticket = values.ticket ?? ticketSlider.current;
  const revenue = moved.results * closeRate * ticket;
  const margin = marginSlider ? (values.margin ?? marginSlider.current) / 100 : null;
  return {
    roas: revenue / moved.spend,
    profitPerDay: margin === null ? null : revenue * margin - moved.spend,
    currency,
  };
}

export function ScenarioWithApply({ module, data, size }: ArchetypeViewProps<'scenario'>) {
  const copy = useMoneyCopy();
  const locale = useArchetypeLocale();
  const root = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<Values>(() => initialValues(data));
  const [filed, setFiled] = useState<number | null>(null);
  const apply = useApplyScenario(module.brandId);

  // The scenario view owns its sliders; after any change or click (a slider, Reset) its inputs
  // hold the new values once React has rendered them.
  const reread = useCallback(() => {
    setTimeout(() => {
      if (!root.current) return;
      const next = readSliderValues(root.current);
      setValues((held) => (sameValues(held, next) ? held : next));
    }, 0);
  }, []);

  // A refreshed payload starts a new reading: what was filed belonged to the old one.
  useEffect(() => {
    setFiled(null);
    reread();
  }, [data, reread]);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const events = ['input', 'change', 'click'] as const;
    for (const name of events) node.addEventListener(name, reread);
    return () => {
      for (const name of events) node.removeEventListener(name, reread);
    };
  }, [reread]);

  const settings = useMemo(() => scenarioSettings(data, values), [data, values]);
  const economics = useMemo(() => scenarioEconomics(data, values), [data, values]);
  const moved = data.sliders.some(
    (slider) => (values[slider.key] ?? slider.current) !== slider.current,
  );

  const send = () => {
    setFiled(null);
    apply.mutate(
      { level: 'portfolio', settings, locale },
      { onSuccess: (answer) => setFiled(answer.actions.length) },
    );
  };

  const money = (label: string, value: number): LiveFigure =>
    economics.currency
      ? { label, value, unit: 'currency', currency: economics.currency }
      : { label, value, unit: 'count' };

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="live-scenario-with-apply" ref={root}>
      <ScenarioView data={data} module={module} size={size} />
      {moved && economics.roas !== null ? (
        <div
          aria-live="polite"
          className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 rounded-md bg-muted/50 px-2 py-1.5 text-xs"
          data-testid="live-scenario-economics"
        >
          <span className="text-muted-foreground">{copy.economicsBasis}</span>
          <FigureValue
            compact
            figure={{ label: copy.roas, value: economics.roas, unit: 'multiplier' }}
          />
          {economics.profitPerDay !== null ? (
            <FigureValue compact figure={money(copy.profit, economics.profitPerDay)} />
          ) : null}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-1.5" data-testid="live-scenario-apply">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={settings.length === 0 || apply.isPending}
            onClick={send}
            size="sm"
            type="button"
          >
            <Send aria-hidden="true" />
            {apply.isPending ? copy.applying : copy.apply}
          </Button>
          {filed !== null ? (
            <span className="text-xs" data-testid="live-scenario-applied" role="status">
              {copy.applied(filed)}
            </span>
          ) : null}
          {apply.isError ? (
            <span className="text-destructive text-xs" role="alert">
              {copy.applyFailed}
            </span>
          ) : null}
        </div>
        <p className="text-muted-foreground text-xs leading-snug">{copy.applyHint}</p>
      </div>
    </div>
  );
}
