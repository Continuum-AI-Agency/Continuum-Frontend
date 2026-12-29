// Where a project's campaign plan stands, as a person may be told it. The plan lives in Ejecutar and
// the ads on the platform, so this only ever repeats what was read: an ad is "paused" or "on" when the
// plan ended (done, or failed part way) and the platform said so. While the plan is still open
// nothing is claimed about its ads.

import type { LiveProjectAd, LiveProjectCampaign } from '@continuum/contracts';

export type CampaignPlanPhase =
  /** Nothing ran: an admin has to approve it in Ejecutar. */
  | 'admin'
  /** A check came back red: a person has to approve it with a note in Ejecutar. */
  | 'approval'
  | 'scheduled'
  | 'running'
  | 'done'
  | 'failed'
  | 'undone'
  /** The plan could not be read. */
  | 'unread';

type Plan = Pick<LiveProjectCampaign, 'status' | 'waitingFor'>;

export function campaignPlanPhase({ status, waitingFor }: Plan): CampaignPlanPhase {
  if (waitingFor === 'admin') return 'admin';
  switch (status) {
    case 'draft':
    case 'pending_approval':
      return 'approval';
    case 'scheduled':
    case 'running':
    case 'done':
    case 'failed':
    case 'undone':
      return status;
    default:
      return 'unread';
  }
}

export type CampaignState = {
  phase: CampaignPlanPhase;
  ads: LiveProjectAd[];
  counts: Record<LiveProjectAd['state'], number>;
  /** The plan that turns the ads on; null when nobody asked for it, or it was undone. */
  turnOn: CampaignPlanPhase | null;
  canTurnOn: boolean;
  /** The plan to open in Ejecutar: the newest one that still stands. */
  executionId: string | null;
};

/** Phases in which the plan may already have made an ad. */
const MAY_HAVE_ADS: ReadonlySet<CampaignPlanPhase> = new Set([
  'approval',
  'running',
  'done',
  'failed',
]);

/** `null`: the pieces were sent, but the read carries no plan. */
export function campaignStateOf(campaign: LiveProjectCampaign | null): CampaignState {
  const phase = campaign ? campaignPlanPhase(campaign) : 'unread';
  const ads = (campaign && MAY_HAVE_ADS.has(phase) ? campaign.ads : []).map((ad) =>
    phase === 'done' || phase === 'failed' ? ad : { ...ad, state: 'unverified' as const },
  );
  const counts = { paused: 0, on: 0, unverified: 0 };
  for (const ad of ads) counts[ad.state] += 1;
  const asked = campaign?.turnOn ?? null;
  const asking = asked ? campaignPlanPhase(asked) : null;
  const turnOn = asking === 'undone' ? null : asking;
  return {
    phase,
    ads,
    counts,
    turnOn,
    canTurnOn: phase === 'done' && counts.paused > 0 && turnOn === null,
    executionId: (turnOn ? asked?.executionId : campaign?.executionId) ?? null,
  };
}

/** A plan is running now, so its state moves without anyone deciding. */
export const campaignIsMoving = (campaign: LiveProjectCampaign | null | undefined): boolean =>
  Boolean(
    campaign &&
      (campaignPlanPhase(campaign) === 'running' ||
        (campaign.turnOn && campaignPlanPhase(campaign.turnOn) === 'running')),
  );
