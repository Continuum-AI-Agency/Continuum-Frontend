// The chat line a Recipe change, undo or hand-off leaves (the composer listens for it). Apart from
// RecipeBar so a module or chart that only announces one does not load the bar.

import type { LiveLocalized } from '@continuum/contracts';

export const LIVE_RECIPE_CHAT_EVENT = 'continuum:live-chat-note';

export type RecipeChatNote = {
  moduleId: string;
  brandId: string;
  kind: 'changed' | 'undone' | 'needs_agent';
  note: LiveLocalized;
};
