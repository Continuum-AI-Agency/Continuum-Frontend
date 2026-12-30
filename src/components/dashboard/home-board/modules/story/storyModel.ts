// The weekly story (H15): the brand's week told in a few slides, composed only from what the Home
// already read — how Continuum works the brand, the goal, what blocks results, what waits for a
// decision, and Jaina's latest stored read. A part with nothing behind it is left out; no slide
// is ever filled with a figure the inputs do not hold.
//
// Pure, so every sentence on a slide can be checked against its inputs.

import type { HomeBoardLanguage, HomeBrandReading } from '@continuum/contracts';
import { type BriefEntry, readOnLabel, staleLabel } from '../brief/briefModel';

export type StorySlide = {
  key: 'mode' | 'issues' | 'goal' | 'opportunity' | 'waiting' | 'brief';
  /** Product chrome: what the slide is about. */
  kicker: string;
  title?: string;
  body?: string;
  list?: string[];
};

// The slides speak the brand's language, as the reading they quote does.
const KICKERS = {
  es: {
    mode: 'Cómo trabaja Continuum la marca',
    issues: 'Corregir primero',
    goal: 'Meta',
    opportunity: 'Mayor oportunidad',
    nextStep: 'Siguiente paso',
    waiting: 'También esperan',
    brief: 'La lectura más reciente de Jaina',
  },
  en: {
    mode: 'How Continuum works the brand',
    issues: 'Fix first',
    goal: 'Goal',
    opportunity: 'Biggest opportunity',
    nextStep: 'Next step',
    waiting: 'Also waiting',
    brief: "Jaina's latest read",
  },
} satisfies Record<HomeBoardLanguage, Record<string, string>>;

/** "Read on Oct 30 · 4 days old", in the brand's language. */
function briefTitle(brief: BriefEntry, today: Date, language: HomeBoardLanguage): string {
  if (language === 'en') {
    const age = staleLabel(brief);
    return age ? `${readOnLabel(brief, today)} · ${age}` : readOnLabel(brief, today);
  }
  const date = new Date(`${brief.day}T00:00:00Z`);
  const sameYear = date.getUTCFullYear() === today.getUTCFullYear();
  const day = date
    .toLocaleDateString('es-MX', {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
      timeZone: 'UTC',
    })
    .replace('.', '');
  const read = `Leída el ${day}`;
  if (!brief.stale) return read;
  return `${read} · hace ${brief.daysOld} ${brief.daysOld === 1 ? 'día' : 'días'}`;
}

const MAX_LIST = 3;

export function weeklyStory(input: {
  reading: HomeBrandReading;
  brief: BriefEntry | null;
  today: Date;
}): StorySlide[] {
  const { reading, brief, today } = input;
  const kickers = KICKERS[reading.language];
  const slides: StorySlide[] = [
    {
      key: 'mode',
      kicker: kickers.mode,
      title: reading.modeLabel,
      body: reading.modeReason,
    },
  ];

  const issues = reading.issues.slice(0, MAX_LIST).map((issue) => issue.title);
  if (issues.length > 0) slides.push({ key: 'issues', kicker: kickers.issues, list: issues });

  if (reading.goal.source !== 'none') {
    slides.push({
      key: 'goal',
      kicker: kickers.goal,
      title: reading.goal.label,
      body: reading.goal.detail,
    });
  }

  const waiting = reading.opportunities.filter((opportunity) => opportunity.count > 0);
  const [biggest, ...rest] = waiting;
  const nextStep = reading.opportunities.find((opportunity) => opportunity.portfolioId === null);
  if (biggest) {
    slides.push({ key: 'opportunity', kicker: kickers.opportunity, title: biggest.title });
  } else if (nextStep) {
    slides.push({ key: 'opportunity', kicker: kickers.nextStep, title: nextStep.title });
  }
  if (rest.length > 0) {
    slides.push({
      key: 'waiting',
      kicker: kickers.waiting,
      list: rest.slice(0, MAX_LIST).map((opportunity) => opportunity.title),
    });
  }

  if (brief) {
    slides.push({
      key: 'brief',
      kicker: kickers.brief,
      title: briefTitle(brief, today, reading.language),
      body: brief.narrative,
    });
  }

  return slides;
}
