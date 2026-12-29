import { describe, expect, it } from 'bun:test';
import {
  PLANNER_FAILURE_KINDS,
  PLANNER_FAILURE_WORDS,
  plannerFailureActionLabel,
  plannerFailureSentence,
  readStoredPlannerFailure,
} from '@continuum/contracts';
import en from '../../../messages/organic/en.json';
import es from '../../../messages/organic/es.json';
import {
  PLANNER_FAILURE_ACTION_LABEL,
  plannerFailureCopy,
  plannerFailureReason,
  readPlannerFailure,
} from './plannerFailure';

// Live's failed-posts rows say the planner's sentences server-side, from the contracts table. The
// planner says them from this catalog. Both must stay the same words.
const CATALOGS = { es, en } as const;

describe('the planner failure words', () => {
  for (const locale of ['es', 'en'] as const) {
    const catalog = CATALOGS[locale] as Record<string, string>;
    const words = PLANNER_FAILURE_WORDS[locale];

    it(`match the ${locale} catalog for every cause`, () => {
      for (const kind of PLANNER_FAILURE_KINDS) {
        const [reasonKey, nextKey] = plannerFailureCopy(kind);
        expect(catalog[reasonKey]).toBe(words.reason[kind]);
        expect(catalog[nextKey]).toBe(words.next[kind]);
      }
    });

    it(`match the ${locale} catalog for every button`, () => {
      for (const [action, key] of Object.entries(PLANNER_FAILURE_ACTION_LABEL)) {
        expect(catalog[key]).toBe(words.action[action as keyof typeof words.action]);
      }
    });
  }
});

// The same failed row, read the way the planner card says it (useFailureReason) and the way Live's
// failed-posts row says it (the Backend's failedPostsAlert: readStoredPlannerFailure, then
// plannerFailureSentence). The TikTok 24-hour limit is the case the owner's l1 and o1 share.
const TIKTOK_24H = {
  es: 'TikTok limita cuántas publicaciones hace una cuenta desde apps en 24 horas, y esta llegó al límite: vuelve a programarla para mañana.',
  en: 'TikTok limits how many posts an account makes from apps in 24 hours, and this one hit the limit: schedule it again for tomorrow.',
} as const;

// Without the Backend's sentence, the words agree with the one button, «Reprogramar».
const RATE_LIMITED_GENERIC = {
  es: 'La plataforma está limitando las publicaciones de esta cuenta. Vuelve a programarla para más tarde.',
  en: "The platform is limiting this account's posts. Reschedule it for later.",
} as const;

const tiktokRow = (locale: 'es' | 'en', withNotice: boolean) => ({
  status: 'failed',
  platform: 'tiktok',
  publishError: 'Rate limit reached for this account',
  publishErrorCode: 'rate_limited',
  publishFailure: withNotice
    ? {
        kind: 'rate_limited' as const,
        action: 'reschedule' as const,
        platform: 'tiktok' as const,
        locale,
        reason: TIKTOK_24H[locale],
      }
    : undefined,
});

describe('the same failure, in the planner and in Live', () => {
  for (const locale of ['es', 'en'] as const) {
    const catalog = CATALOGS[locale] as Record<string, string>;
    const uiText = (key: string) => catalog[key] ?? key;

    it(`says the TikTok 24-hour limit with the same ${locale} words and button`, () => {
      const row = tiktokRow(locale, true);
      const planner = readPlannerFailure({ ...row, platforms: ['tiktok'] });
      const live = readStoredPlannerFailure(row);
      if (!planner || !live) throw new Error('the row did not read as a failure');

      expect(plannerFailureReason(planner, locale, uiText)).toBe(TIKTOK_24H[locale]);
      expect(plannerFailureSentence(live, locale)).toBe(TIKTOK_24H[locale]);
      expect(planner.action).toBe('reschedule');
      expect(uiText(PLANNER_FAILURE_ACTION_LABEL.reschedule)).toBe(
        plannerFailureActionLabel(live.action ?? 'edit', live.platform, locale),
      );
    });

    it(`says the same ${locale} words when the Backend wrote no sentence`, () => {
      const row = tiktokRow(locale, false);
      const planner = readPlannerFailure({ ...row, platforms: ['tiktok'] });
      const live = readStoredPlannerFailure(row);
      if (!planner || !live) throw new Error('the row did not read as a failure');

      expect(plannerFailureReason(planner, locale, uiText)).toBe(RATE_LIMITED_GENERIC[locale]);
      expect(plannerFailureSentence(live, locale)).toBe(RATE_LIMITED_GENERIC[locale]);
      expect(planner.action).toBe('reschedule');
    });
  }

  it("keeps the Backend's sentence out of the other language", () => {
    const row = tiktokRow('es', true);
    const planner = readPlannerFailure({ ...row, platforms: ['tiktok'] });
    const live = readStoredPlannerFailure(row);
    if (!planner || !live) throw new Error('the row did not read as a failure');
    const uiText = (key: string) => (CATALOGS.en as Record<string, string>)[key] ?? key;

    expect(plannerFailureReason(planner, 'en', uiText)).toBe(RATE_LIMITED_GENERIC.en);
    expect(plannerFailureSentence(live, 'en')).toBe(RATE_LIMITED_GENERIC.en);
  });
});
