'use client';

// The body of a module in the interactive Live shell. V2 lanes draw some modules themselves:
//   the organic week board (lane O)        → WeekCalendar: drag to reschedule, plan the week
//   the campaign board (lane B, V3)         → CampaignBoard: approve a document, launch, both as inbox proposals
//   the creative wall / life bars, and any module missing for want of a plan (lane C)
//                                          → LiveCreativesBody: the whole wall, the life bars, the upsell
//   a ready scenario or a timeseries with a Watchman threshold (lane M)
//                                          → MoneyModuleBody: apply the scenario, drag the threshold
//   Jaina's brief, ready                    → BriefHeadline: the canvas's title line and key figures,
//                                             then its three prompts (questions or approve-first actions)
// Everything else is the archetype body (MoneyModuleBody falls back to it). Read-only surfaces (a
// shared snapshot, the presentation, the gallery) keep ArchetypeBody, so they never offer a write.

import type { LiveModule } from '@continuum/contracts';
import { CampaignBoard, LIVE_BOARD_TYPE } from '@/components/live/board';
import { HomeBriefPrompts } from '@/components/live/brief/HomeBriefModule';
import { hasCreativesBody, LiveCreativesBody } from '@/components/live/creatives';
import { MoneyModuleBody } from '@/components/live/money';
import { LIVE_ORGANIC_WEEK_BOARD_TYPE, WeekCalendar } from '@/components/live/organic';
import { BriefHeadline, briefDataOf } from './BriefHeadline';

export function LiveModuleBody({ module, brandId }: { module: LiveModule; brandId: string }) {
  if (module.type === LIVE_ORGANIC_WEEK_BOARD_TYPE) return <WeekCalendar module={module} />;
  const brief = briefDataOf(module);
  if (brief)
    return (
      <div className="flex min-w-0 flex-col gap-3" data-testid="home-brief-module">
        <BriefHeadline brandId={brandId} data={brief} />
        <HomeBriefPrompts module={module} data={module.envelope.data} size={module.size} />
      </div>
    );
  if (module.type === LIVE_BOARD_TYPE) return <CampaignBoard module={module} />;
  if (hasCreativesBody(module)) return <LiveCreativesBody module={module} brandId={brandId} />;
  return <MoneyModuleBody module={module} />;
}
