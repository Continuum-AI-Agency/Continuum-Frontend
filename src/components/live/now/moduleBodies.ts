// The lane bodies only some module types have (LiveModuleBody draws them), as chunks of their own:
// the week board brings drag and drop, the creative wall a virtualiser, the campaign board the
// inbox's proposals, Recommended actions the approval queue's cards and previews. A canvas without them never loads them; one with them waits for them before
// its first draw (NowPanel, through LiveCanvasView's canvasPartsToLoad), and they load when idle
// so a module placed later draws at once.

import { LIVE_RECOMMENDED_ACTIONS_TYPE, type LiveModule } from '@continuum/contracts';
import { LIVE_BOARD_TYPE } from '@/components/live/board/contracts';
import { hasCreativesBody } from '@/components/live/creatives/creativesBodyFor';
import { LIVE_ORGANIC_WEEK_BOARD_TYPE } from '@/components/live/organic/contracts';
import { briefDataOf } from './BriefHeadline';
import { lazyPart, type Preloadable, preloadWhenIdle } from './lazyPart';

export const WeekCalendarPart = lazyPart('WeekCalendar', () =>
  import('@/components/live/organic/WeekCalendar').then((loaded) => loaded.WeekCalendar),
);
export const CampaignBoardPart = lazyPart('CampaignBoard', () =>
  import('@/components/live/board/CampaignBoard').then((loaded) => loaded.CampaignBoard),
);
export const CreativesBodyPart = lazyPart('LiveCreativesBody', () =>
  import('@/components/live/creatives/LiveCreativesBody').then(
    (loaded) => loaded.LiveCreativesBody,
  ),
);
export const RecommendedActionsPart = lazyPart('RecommendedActions', () =>
  import('@/components/live/inbox/RecommendedActions').then((loaded) => loaded.RecommendedActions),
);
preloadWhenIdle([WeekCalendarPart, CampaignBoardPart, CreativesBodyPart, RecommendedActionsPart]);

/** The lazy body a module draws with, if it has one of its own. */
function bodyPartOf(module: LiveModule): Preloadable | null {
  if (module.type === LIVE_ORGANIC_WEEK_BOARD_TYPE) return WeekCalendarPart;
  if (briefDataOf(module)) return null;
  if (module.type === LIVE_RECOMMENDED_ACTIONS_TYPE) return RecommendedActionsPart;
  if (module.type === LIVE_BOARD_TYPE) return CampaignBoardPart;
  if (hasCreativesBody(module)) return CreativesBodyPart;
  return null;
}

/** The lazy bodies these modules draw with that have not loaded yet (the canvas waits for them). */
export function moduleBodyPartsToLoad(modules: readonly LiveModule[]): Preloadable[] {
  const parts = new Set<Preloadable>();
  for (const module of modules) {
    const part = bodyPartOf(module);
    if (part && !part.loaded()) parts.add(part);
  }
  return [...parts];
}
