'use client';

// The body of a module in the interactive Live shell. V2 lanes draw some modules themselves:
//   the organic week board (lane O)        → WeekCalendar: drag to reschedule, plan the week
//   the campaign board (lane B, V3)         → CampaignBoard: approve a document, launch, both as inbox proposals
//   the creative wall / life bars, and any module missing for want of a plan (lane C)
//                                          → LiveCreativesBody: the whole wall, the life bars, the upsell
//   a ready scenario or a timeseries with a Watchman threshold (lane M)
//                                          → MoneyModuleBody: apply the scenario, drag the threshold
//   Recommended actions (the approval queue) → RecommendedActions: approve one, several or all, Undo
//   the paid channels at a glance, ready    → ChannelsGlance: a card per connected channel
//   Jaina's brief, ready                    → BriefHeadline: the canvas's title line and key figures,
//                                             and its three prompts (questions or approve-first actions)
//                                             in a column at its right when the card is wide enough
// Everything else is the archetype body (MoneyModuleBody falls back to it). Read-only surfaces (a
// shared snapshot, the presentation, the gallery) keep ArchetypeBody, so they never offer a write.

import { LIVE_RECOMMENDED_ACTIONS_TYPE, type LiveModule } from '@continuum/contracts';
import { Suspense } from 'react';
import { LIVE_BOARD_TYPE } from '@/components/live/board/contracts';
import { HomeBriefPrompts } from '@/components/live/brief/HomeBriefModule';
import { hasCreativesBody } from '@/components/live/creatives/creativesBodyFor';
import { MoneyModuleBody } from '@/components/live/money/MoneyModuleBody';
import { LIVE_ORGANIC_WEEK_BOARD_TYPE } from '@/components/live/organic/contracts';
import { useInAhora } from '../ahora/AhoraParts';
import { AhoraBrief } from '../ahora/places/Brief';
import { LiveShimmer } from '../states/LiveStates';
import { BriefHeadline, briefDataOf } from './BriefHeadline';
import { ChannelsGlance, channelsGlanceDataOf, LIVE_CHANNELS_GLANCE_TYPE } from './ChannelsGlance';
import {
  CampaignBoardPart,
  CreativesBodyPart,
  RecommendedActionsPart,
  WeekCalendarPart,
} from './moduleBodies';

/** Holds the body's place while its chunk loads (the same placeholder an archetype draws). */
function BodyPlaceholder() {
  return (
    <div aria-hidden="true" data-testid="live-archetype-loading">
      <LiveShimmer className="h-full min-h-36 w-full" />
    </div>
  );
}

export function LiveModuleBody({ module, brandId }: { module: LiveModule; brandId: string }) {
  const inAhora = useInAhora();
  if (module.type === LIVE_ORGANIC_WEEK_BOARD_TYPE)
    return (
      <Suspense fallback={<BodyPlaceholder />}>
        <WeekCalendarPart.Component module={module} />
      </Suspense>
    );
  const brief = briefDataOf(module);
  // On Ahora the brief takes the page's width (approved S1/S2); its questions live in the chat.
  if (brief && inAhora) return <AhoraBrief brandId={brandId} data={brief} />;
  if (brief)
    return (
      <div className="@container min-w-0" data-testid="home-brief-module">
        <div className="flex min-w-0 flex-col gap-3 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] @3xl:gap-6">
          <BriefHeadline brandId={brandId} data={brief} />
          <HomeBriefPrompts
            module={module}
            data={module.envelope.data}
            size={module.size}
            layout="column"
          />
        </div>
      </div>
    );
  if (module.type === LIVE_CHANNELS_GLANCE_TYPE && module.envelope.status === 'ready') {
    const channels = channelsGlanceDataOf(module.envelope.data);
    if (channels) return <ChannelsGlance data={channels} />;
  }
  // The approval queue reads and decides live through the inbox routes, not its stored read.
  if (module.type === LIVE_RECOMMENDED_ACTIONS_TYPE)
    return (
      <Suspense fallback={<BodyPlaceholder />}>
        <RecommendedActionsPart.Component brandId={brandId} />
      </Suspense>
    );
  if (module.type === LIVE_BOARD_TYPE)
    return (
      <Suspense fallback={<BodyPlaceholder />}>
        <CampaignBoardPart.Component module={module} />
      </Suspense>
    );
  if (hasCreativesBody(module))
    return (
      <Suspense fallback={<BodyPlaceholder />}>
        <CreativesBodyPart.Component module={module} brandId={brandId} />
      </Suspense>
    );
  return <MoneyModuleBody module={module} />;
}
