import { describe, expect, it } from 'bun:test';
import { PLANNER_FAILURE_KINDS, PLANNER_FAILURE_WORDS } from '@continuum/contracts';
import en from '../../../messages/organic/en.json';
import es from '../../../messages/organic/es.json';
import { PLANNER_FAILURE_ACTION_LABEL, plannerFailureCopy } from './plannerFailure';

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
