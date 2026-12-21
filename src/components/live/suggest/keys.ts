// The suggest reads' query keys and freshness, on their own so a surface outside Live (Settings'
// connections board) shares Live's cache without loading the Live contracts with its page.

import type { SuggestLocale } from './copy';

export const suggestQueryKeys = {
  all: (brandId: string) => ['live', brandId, 'suggest'] as const,
  summary: (brandId: string, locale: SuggestLocale) =>
    ['live', brandId, 'suggest', 'summary', locale] as const,
  questions: (brandId: string) => ['live', brandId, 'suggest', 'questions'] as const,
  modules: (brandId: string) => ['live', brandId, 'suggest', 'modules'] as const,
  health: (brandId: string) => ['live', brandId, 'suggest', 'health'] as const,
};

export const SUGGEST_READ_STALE_MS = 60_000;
