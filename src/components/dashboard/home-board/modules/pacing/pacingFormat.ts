// The words the pacing tile and its module share: a day as the Optimizer names it ("Nov 2",
// «2 nov») and the gap against what the plan expected, in words — never a bare minus sign. Both in
// the brand's language (the reading's), like every sentence on the Home.
import type { HomeBoardLanguage } from '@continuum/contracts';
import type { FlightPacingStatus } from '@/components/paid-media/optimizer/charts/flightPacingModel';
import { formatMoney } from '@/lib/home/format';

const DAY: Record<HomeBoardLanguage, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
  es: new Intl.DateTimeFormat('es-MX', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
};

const GAP_WORDS: Record<
  HomeBoardLanguage,
  { nothingExpected: string; onPlan: string; ahead: string; behind: string }
> = {
  en: {
    nothingExpected: 'Nothing expected yet',
    onPlan: 'Exactly on plan',
    ahead: 'ahead',
    behind: 'behind',
  },
  es: {
    nothingExpected: 'Todavía no se esperaba gasto',
    onPlan: 'Justo en el plan',
    ahead: 'por encima',
    behind: 'por debajo',
  },
};

export function dayLabel(day: string, language: HomeBoardLanguage): string {
  return DAY[language].format(new Date(`${day}T00:00:00Z`));
}

/** "$4,459 MXN behind (74%)", "$5 USD ahead (3%)"; "Nothing expected yet" on day one. */
export function gapLabel(
  gap: number,
  gapPct: number | null,
  currency: string | null,
  language: HomeBoardLanguage,
): string {
  const words = GAP_WORDS[language];
  if (gapPct === null) return words.nothingExpected;
  if (gap === 0) return words.onPlan;
  const side = gap > 0 ? words.ahead : words.behind;
  return `${formatMoney(Math.abs(gap), currency)} ${side} (${Math.abs(gapPct)}%)`;
}

export const PACE_TONE: Record<FlightPacingStatus, string> = {
  on_track: 'text-emerald-600 dark:text-emerald-400',
  underpacing: 'text-amber-600 dark:text-amber-400',
  overpacing: 'text-amber-600 dark:text-amber-400',
};
