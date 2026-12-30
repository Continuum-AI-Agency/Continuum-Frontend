'use client';

// «Ritmo del mes» on Ahora, as the approved S1/S2 draw it: what was spent of the month's plan, the
// bar with the close at this pace hatched after it and the plan's mark, and one sentence: how far
// off the plan and where the month closes. Read off the pacing table's head row (placeReads.ts).
// The chip says the month closes soon (the last three days). Money keeps its ISO code (rule M1).

import type { LiveLocale } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { Calendar } from '@/components/icons';
import { formatFigureValue } from '../../archetypes/format';
import { ahoraPlaceCopy } from './copy';
import { PlaceChip, PlaceHead } from './kit';
import { daysToMonthEnd, type PacingRead } from './placeReads';

/** «$174,600 MXN» → the amount and its code, the code drawn smaller. */
export function splitCode(text: string): [string, string | null] {
  const match = /^(.*\S)\s([A-Z]{3})$/.exec(text);
  return match ? [match[1] ?? text, match[2] ?? null] : [text, null];
}

const HATCH =
  'repeating-linear-gradient(135deg, color-mix(in srgb, var(--live-primary) 35%, transparent) 0 4px, transparent 4px 8px)';

export function AhoraPacing({
  title,
  pace,
  locale,
  today,
  tools,
}: {
  title: string;
  pace: PacingRead;
  locale: LiveLocale;
  today: string | null;
  tools?: ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale);
  const left = today ? daysToMonthEnd(today) : Number.NaN;
  const chip =
    left === 0
      ? copy.pacing.closesToday
      : left === 1
        ? copy.pacing.closesTomorrow
        : left <= 3
          ? copy.pacing.closesIn(left)
          : null;
  const month = today
    ? new Intl.DateTimeFormat(copy.waiting.dateLocale, { month: 'long', timeZone: 'UTC' }).format(
        new Date(`${today}T12:00:00Z`),
      )
    : null;
  const [amount, code] = splitCode(formatFigureValue(pace.spent, locale));
  const plan = pace.plan ? formatFigureValue(pace.plan, locale) : null;
  const close = pace.projected ? formatFigureValue(pace.projected, locale) : null;
  const pct = pace.off === null ? '' : `${Math.round(Math.abs(pace.off) * 100)}%`;
  const lead =
    pace.off === null
      ? copy.pacing.noPlan
      : Math.round(Math.abs(pace.off) * 100) === 0
        ? copy.pacing.onPlan
        : pace.off < 0
          ? copy.pacing.under(pct)
          : copy.pacing.over(pct);
  // The bar's scale: the plan, or the close past it.
  const top = Math.max(1, pace.spentShare ?? 0, pace.projectedShare ?? 0);
  const spentAt = ((pace.spentShare ?? 0) / top) * 100;
  const closeAt = ((pace.projectedShare ?? 0) / top) * 100;
  const planAt = 100 / top;
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-pacing">
      <PlaceHead
        className="items-center"
        end={chip ? <PlaceChip icon={<Calendar aria-hidden="true" />}>{chip}</PlaceChip> : null}
        title={title}
        tools={tools}
      />
      <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 font-bold text-[26px] text-[var(--live-ink)] tabular-nums leading-[1.15] tracking-[-0.02em]">
        <span data-testid="live-ahora-pacing-spent">{amount}</span>
        <span className="font-normal text-[12px] text-[var(--live-ink-muted)] tracking-normal">
          {[code, plan && month ? copy.pacing.ofPlan(plan, month) : null].filter(Boolean).join(' ')}
        </span>
      </div>
      {pace.spentShare !== null ? (
        <div aria-hidden="true" className="relative mt-3.5 h-10">
          <div className="absolute inset-x-0 top-2.5 h-3 rounded-md bg-[var(--live-sunken)]" />
          <div
            className="absolute top-2.5 left-0 h-3 rounded-md bg-[var(--live-primary)]"
            style={{ width: `${spentAt}%` }}
          />
          {closeAt > spentAt ? (
            <div
              className="absolute top-2.5 h-3 rounded-r-md"
              style={{ left: `${spentAt}%`, width: `${closeAt - spentAt}%`, background: HATCH }}
            />
          ) : null}
          <div
            className="absolute top-[3px] h-[26px] w-[1.5px] bg-[var(--live-ink)]"
            style={{ left: `calc(${planAt}% - 1.5px)` }}
          />
          <div
            className="-translate-x-1/2 absolute top-[30px] whitespace-nowrap text-[10.5px] text-[var(--live-ink-muted)]"
            style={{ left: `calc(${planAt}% - 13px)` }}
          >
            {copy.pacing.plan}
          </div>
        </div>
      ) : null}
      {close ? (
        <p
          className="mt-2 text-[13.5px] text-[var(--live-ink)] leading-[1.45]"
          data-testid="live-ahora-pacing-say"
        >
          {lead}
          <b className="font-semibold">{close}</b>.
        </p>
      ) : null}
    </div>
  );
}
