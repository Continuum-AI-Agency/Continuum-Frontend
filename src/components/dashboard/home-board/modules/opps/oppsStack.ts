// What the Opportunity read (R1) adds to H04: each opportunity's impact in the words the read
// priced it. A figure is in the goal's units only where the read says so, and otherwise in the
// account's own money with the read's reason; nothing here converts anything.

import {
  type HomeBoardLanguage,
  type HomeOpportunitiesData,
  type HomeOpportunityCard,
  type HomeOpportunityGoal,
  homeObjectiveLabel,
} from '@continuum/contracts';
import { formatMoney } from '@/lib/home/format';

// The brand's language (the reading's), as the rest of the Home board speaks it.
const WORDS = {
  es: {
    locale: 'es-MX',
    number: new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }),
    results: 'resultados',
    perDay: 'al día',
    notPriced: 'Aún sin precio por día',
    confidence: 'Confianza',
  },
  en: {
    locale: 'en',
    number: new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }),
    results: 'results',
    perDay: 'a day',
    notPriced: 'Not priced per day yet',
    confidence: 'Confidence',
  },
} satisfies Record<HomeBoardLanguage, unknown>;

function goalWordsFor(
  card: HomeOpportunityCard,
  goal: HomeOpportunityGoal | null,
  language: HomeBoardLanguage,
): string {
  const metric = card.impact.goalMetric;
  // The team's own name for its goal is theirs in any language; a goal read from the results is
  // named by its metric, in the brand's language.
  const words =
    goal && metric === goal.metric && (goal.from === 'team' || language === 'en')
      ? goal.label
      : metric
        ? homeObjectiveLabel(metric, language)
        : WORDS[language].results;
  return words.toLowerCase();
}

/** "+0.43 leads a day", "$9.16 MXN a day", or that nothing was priced. */
export function oppImpactLine(
  card: HomeOpportunityCard,
  goal: HomeOpportunityGoal | null,
  language: HomeBoardLanguage = 'en',
): string {
  const words = WORDS[language];
  const { impact } = card;
  if (impact.unit === 'goal' && impact.goalUnits !== null) {
    return `+${words.number.format(impact.goalUnits)} ${goalWordsFor(card, goal, language)} ${words.perDay}`;
  }
  if (!(impact.moneyPerDay > 0)) return words.notPriced;
  return `${formatMoney(impact.moneyPerDay, impact.currency, words.locale)} ${words.perDay}`;
}

/** The Optimizer's own reading of the sample; a source that states none says nothing. */
export function oppConfidenceLine(
  card: Pick<HomeOpportunityCard, 'confidence'>,
  language: HomeBoardLanguage = 'en',
): string | null {
  return card.confidence === null
    ? null
    : `${WORDS[language].confidence} ${Math.round(card.confidence * 100)}%`;
}

export function oppLeadOf(stack: HomeOpportunitiesData | null): HomeOpportunityCard | null {
  return stack?.opportunities[0] ?? null;
}
