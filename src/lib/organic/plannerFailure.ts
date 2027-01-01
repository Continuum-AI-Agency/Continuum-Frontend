import {
  instagramAspectIssue,
  PLANNER_FAILURE_ACTION_BY_KIND,
  type PlannerFailure,
  type PlannerFailureAction,
  type PlannerFailureKind,
  type PlannerFailureTone,
  type PublishFailureNotice,
  readStoredPlannerFailure,
  resolvePublishPlan,
  type PlannerFailureSource as StoredFailureSource,
} from '@continuum/contracts';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { addDays } from './planSlots';
import { isPostPlatform } from './postPlatforms';
import { PUBLISH_FAILURE_COPY } from './publishFailure';
import { publishPlanDraftFromCalendarDraft } from './publishPlan';

/**
 * What the planner says about a post that did not go out: what happened, how loud to say it,
 * and the one action that fixes it. The cause → button table lives in contracts
 * (`planner-failure.ts`), so Live's `publish-failed-alert` names the same cause and button.
 * Each action calls something the Backend already serves: the integrations page, the unschedule
 * + field edit + approve chain, the format choice, or the delivery check for a send that may
 * have landed.
 */
export type { PlannerFailure, PlannerFailureAction, PlannerFailureKind, PlannerFailureTone };

export type PlannerFailureSource = {
  status: string;
  platforms: readonly string[];
  publishError?: string;
  publishErrorCode?: string;
  publishFailure?: PublishFailureNotice;
  generationError?: string;
};

/** A publish failure on a `failed` row; a generation failure is not one. */
export function readPlannerFailure(draft: PlannerFailureSource): PlannerFailure | null {
  const source: StoredFailureSource = {
    status: draft.status,
    platform: draft.platforms[0] ?? null,
    publishError: draft.publishError,
    publishErrorCode: draft.publishErrorCode,
    publishFailure: draft.publishFailure,
    generationError: draft.generationError,
  };
  return readStoredPlannerFailure(source);
}

/**
 * A post that cannot go out until the person decides (owner decisions 1 and 2, 28 Dec): its only
 * media is a video, or an Instagram image is outside 4:5 to 1.91:1. Read from the same pure plan
 * the preview gates on and the Backend publishes with, so the card says it while the post is
 * still a draft instead of failing at the hour. Nothing is sent and nothing converts on its own.
 */
export function readPrepublishFailure(card: OrganicCalendarDraft): PlannerFailure | null {
  if (card.status !== 'draft' && card.status !== 'scheduled') return null;
  const rows = card.groupMembers?.length
    ? card.groupMembers.map((member) => ({
        platform: member.platform,
        draft: member.draft ?? card,
      }))
    : [{ platform: card.platforms[0], draft: card }];
  for (const { platform, draft } of rows) {
    if (!isPostPlatform(platform)) continue;
    const plan = resolvePublishPlan({
      draft: publishPlanDraftFromCalendarDraft(draft),
      platform,
      account: { boundAccountId: draft.targetAccountId ?? null, accounts: null },
      publishOptions: null,
      mediaGenerated: null,
    });
    const kind: PlannerFailureKind | null = plan.formatChoice
      ? 'format_choice'
      : instagramAspectIssue(plan)
        ? 'aspect_ratio'
        : null;
    if (kind) {
      return {
        kind,
        action: PLANNER_FAILURE_ACTION_BY_KIND[kind],
        tone: 'prepublish',
        platform,
        storedReason: null,
      };
    }
  }
  return null;
}

/** What the card, the hover and the week summary show: a failure, else a missing decision. */
export function readCardFailure(card: OrganicCalendarDraft): PlannerFailure | null {
  return readPlannerFailure(card) ?? readPrepublishFailure(card);
}

/** The `organic` catalog keys for the kinds the shared reading does not name. */
const PLANNER_COPY = {
  unconfirmed: ['plannerFailureUnconfirmedReason', 'plannerFailureUnconfirmedNext'],
  format_choice: ['plannerFailureFormatChoiceReason', 'plannerFailureFormatChoiceNext'],
  aspect_ratio: ['plannerFailureAspectReason', 'plannerFailureAspectNext'],
  // Only the Backend's notice names it: a temporary failure that outlasted its retries, or a
  // refusal the platform did not explain. The button reschedules.
  platform_error: ['plannerFailurePlatformErrorReason', 'plannerFailurePlatformErrorNext'],
} as const;

type FailureCopy =
  | (typeof PLANNER_COPY)[keyof typeof PLANNER_COPY]
  | (typeof PUBLISH_FAILURE_COPY)[keyof typeof PUBLISH_FAILURE_COPY];

export function plannerFailureCopy(kind: PlannerFailureKind): FailureCopy {
  return kind === 'unconfirmed' ||
    kind === 'format_choice' ||
    kind === 'aspect_ratio' ||
    kind === 'platform_error'
    ? PLANNER_COPY[kind]
    : PUBLISH_FAILURE_COPY[kind];
}

/** The button's catalog key; `reconnect` takes `{platform}`. */
export const PLANNER_FAILURE_ACTION_LABEL = {
  reconnect: 'plannerFailureActionReconnect',
  reconnect_facebook: 'plannerFailureActionReconnectFacebook',
  integrations: 'plannerFailureActionIntegrations',
  reschedule: 'plannerFailureActionReschedule',
  edit: 'plannerFailureActionEdit',
  check_account: 'plannerFailureActionCheckAccount',
  choose_format: 'plannerFailureActionChooseFormat',
  replace_media: 'plannerFailureActionReplaceMedia',
  support: 'plannerFailureActionSupport',
} as const satisfies Record<PlannerFailureAction, string>;

export const PLANNER_FAILURE_TONE_LABEL = {
  error: 'publish_failed_2fe0dac',
  unconfirmed: 'plannerFailureToneUnconfirmed',
  prepublish: 'plannerFailureTonePrepublish',
} as const satisfies Record<PlannerFailureTone, string>;

/** The Backend's sentence when it is in the reader's language; the catalog's otherwise. */
export function storedReasonFor(failure: PlannerFailure, uiLocale: string): string | null {
  const stored = failure.storedReason;
  if (!stored) return null;
  return uiLocale.toLowerCase().startsWith(stored.locale) ? stored.text : null;
}

/**
 * What happened, in one or two sentences: the Backend's own when it wrote one in the reader's
 * language, else the catalog's reason and next step. A missing decision says only its reason;
 * its button is the next step. Live's failed-posts row says the same through the contracts table.
 */
export function plannerFailureReason(
  failure: PlannerFailure,
  uiLocale: string,
  uiText: (key: FailureCopy[number]) => string,
): string {
  const stored = storedReasonFor(failure, uiLocale);
  if (stored) return stored;
  const [reason, next] = plannerFailureCopy(failure.kind);
  if (failure.tone === 'prepublish') return uiText(reason);
  return `${uiText(reason)}. ${uiText(next)}`;
}

export type PlannerFailureSummary = {
  /** Posts that did not go out (the platform refused them, or the send is unconfirmed). */
  failed: number;
  /** Posts waiting on a decision before they can go out (format, image). */
  decisions: number;
  /** The one platform every decision is on, when there is one. */
  decisionsPlatform: string | null;
  /** Platforms whose connection expired, with how many posts each holds. */
  reconnect: Array<{ platform: string; count: number; draftIds: string[] }>;
};

export function summarizePlannerFailures(
  drafts: ReadonlyArray<OrganicCalendarDraft>,
): PlannerFailureSummary {
  let failed = 0;
  let decisions = 0;
  const decisionPlatforms = new Set<string>();
  const reconnect = new Map<string, string[]>();
  for (const draft of drafts) {
    const failure = readCardFailure(draft);
    if (!failure) continue;
    if (failure.tone === 'prepublish') {
      decisions += 1;
      decisionPlatforms.add(failure.platform);
    } else {
      failed += 1;
    }
    if (failure.action === 'reconnect') {
      reconnect.set(failure.platform, [...(reconnect.get(failure.platform) ?? []), draft.id]);
    }
  }
  return {
    failed,
    decisions,
    decisionsPlatform: decisionPlatforms.size === 1 ? [...decisionPlatforms][0] : null,
    reconnect: [...reconnect].map(([platform, draftIds]) => ({
      platform,
      count: draftIds.length,
      draftIds,
    })),
  };
}

/**
 * The slot the reschedule popover suggests: tomorrow, at the post's own time. A platform's
 * posting limit lifts within a day, so the day after today is the first one sure to be past it.
 */
export function suggestRescheduleDay(todayDayId: string, postDayId: string | null): string {
  const tomorrow = addDays(todayDayId, 1);
  return postDayId && postDayId > tomorrow ? postDayId : tomorrow;
}

const PLATFORM_HOME: Record<string, string> = {
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/',
  tiktok: 'https://www.tiktok.com/',
  linkedin: 'https://www.linkedin.com/',
  youtube: 'https://www.youtube.com/',
  x: 'https://x.com/',
  twitter: 'https://x.com/',
};

/** Where «Ver la cuenta» opens: the account's own page when its handle is known. */
export function accountPageUrl(platform: string, handle: string | null | undefined): string | null {
  const name = handle?.trim().replace(/^@/, '');
  const home = PLATFORM_HOME[platform.toLowerCase()];
  if (!home) return null;
  if (!name || !/^[\w.-]+$/.test(name)) return home;
  switch (platform.toLowerCase()) {
    case 'instagram':
      return `https://www.instagram.com/${name}/`;
    case 'tiktok':
      return `https://www.tiktok.com/@${name}`;
    case 'x':
    case 'twitter':
      return `https://x.com/${name}`;
    case 'facebook':
      return `https://www.facebook.com/${name}`;
    case 'youtube':
      return `https://www.youtube.com/@${name}`;
    default:
      return home;
  }
}
