// What the Organic week read (R4) adds to H11: each published post's measured reach, and the top
// post against its account's usual. The tile's counts stay the calendar's. A post the read has not
// measured says so, and a read of any other week is not used.

import type {
  HomeBoardLanguage,
  HomeOrganicPublishedPost,
  HomeOrganicWeekData,
} from '@continuum/contracts';
import { formatDayId } from '@/components/organic/primitives/calendar-utils';
import { formatCount } from '@/lib/home/format';
import { organicWeekStart } from './organicWeekModel';

// The brand's language (the reading's): every figure's words, its digits and its dates follow it.
const WORDS = {
  es: {
    locale: 'es-MX',
    topPost: (reach: string) => `Mejor publicación: ${reach} de alcance`,
    accountUsual: (lift: string) => `${lift} lo habitual de su cuenta`,
    reach: (reach: string) => `${reach} de alcance`,
    notMeasured: 'Aún sin medir',
    usual: (lift: string) => `${lift} lo habitual`,
    trial: 'Reel de prueba',
    readOn: (day: string) => `leído el ${day}`,
  },
  en: {
    locale: 'en-US',
    topPost: (reach: string) => `Top post: ${reach} reach`,
    accountUsual: (lift: string) => `${lift} its account’s usual`,
    reach: (reach: string) => `${reach} reach`,
    notMeasured: 'Not measured yet',
    usual: (lift: string) => `${lift} usual`,
    trial: 'Trial reel',
    readOn: (day: string) => `read ${day}`,
  },
} satisfies Record<HomeBoardLanguage, unknown>;

const lift = (value: number, language: HomeBoardLanguage) =>
  `${new Intl.NumberFormat(WORDS[language].locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value)}×`;

/** "Nov 4" / "4 nov": the calendar day a reach was read on. */
function dayLabel(day: string, language: HomeBoardLanguage): string {
  return new Intl.DateTimeFormat(WORDS[language].locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(`${day}T00:00:00Z`))
    .replace('.', '');
}

/** "Top post: 12.3K reach · 2.1× its account's usual"; null with no measured post. */
export function topPostLine(
  data: Pick<HomeOrganicWeekData, 'topPost'>,
  language: HomeBoardLanguage = 'en',
): string | null {
  const { topPost } = data;
  if (!topPost) return null;
  const words = WORDS[language];
  const reach = words.topPost(formatCount(topPost.reach, words.locale));
  return topPost.reachLift === null
    ? reach
    : `${reach} · ${words.accountUsual(lift(topPost.reachLift, language))}`;
}

export type OrganicReachRow = {
  post: HomeOrganicPublishedPost;
  reach: string;
  lift: string | null;
  note: string | null;
};

function noteOf(post: HomeOrganicPublishedPost, language: HomeBoardLanguage): string | null {
  const words = WORDS[language];
  const parts = [
    post.isTrial ? words.trial : null,
    post.reachCapturedOn ? words.readOn(dayLabel(post.reachCapturedOn, language)) : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Every post the read returned, highest reach first, the ones not measured yet last. */
export function reachRowsOf(
  data: Pick<HomeOrganicWeekData, 'days'>,
  language: HomeBoardLanguage = 'en',
): OrganicReachRow[] {
  const words = WORDS[language];
  return data.days
    .flatMap((day) => day.published)
    .sort((a, b) => (b.reach ?? -1) - (a.reach ?? -1))
    .map((post) => ({
      post,
      reach:
        post.reach === null
          ? words.notMeasured
          : words.reach(formatCount(post.reach, words.locale)),
      lift: post.reachLift === null ? null : words.usual(lift(post.reachLift, language)),
      note: noteOf(post, language),
    }));
}

/** The read answers with the week it actually read, so it is only used for the one asked for. */
export function organicWeekReadFor(
  data: HomeOrganicWeekData | null,
  weekStart: string,
): HomeOrganicWeekData | null {
  return data?.week.since === weekStart ? data : null;
}

export function organicWeekQuery(
  now: Date,
  timeZone: string,
): { weekStart: string; timeZone: string } {
  return { weekStart: formatDayId(organicWeekStart(now)), timeZone };
}
