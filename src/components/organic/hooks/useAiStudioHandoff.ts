'use client';

// The Planner's one road into creative work. A creative action on a draft (create media,
// revise it, sketch it, open it in the studio) never generates anything itself: it writes
// a brief naming the draft, its brand and the account it posts from, and hands that brief
// to the Organic chat composer through the creative workspace. The person reads the brief,
// edits it if they like, and sends it; the agent answers with a Canvas proposal that shows
// its steps and cost before anything runs. Outside the workspace provider the same brief
// travels as a deep link, /organic?brief=<encoded>, which the provider reads on mount.
//
// The second half drains edits that AI Studio applies back to a draft. New handoffs no
// longer open AI Studio, but a studio tab opened before this change still writes its
// pending-apply payload and returns to /organic?draftId=, so the Planner keeps consuming it.

import type { PublishPlatform } from '@continuum/contracts';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import * as React from 'react';

import { useCreativeWorkspace } from '@/components/organic/CreativeWorkspaceContext';
import { useToast } from '@/components/ui/ToastProvider';
import {
  AI_STUDIO_CONTEXT_STORAGE_PREFIX,
  brandStorageKeyAiStudioLastDraft,
  buildAiStudioStorageKey,
  buildPendingApplyStorageKey,
  buildSessionHistoryStorageKey,
  type PlannerAiStudioHandoff,
  type PlannerAiStudioRevision,
  plannerAiStudioApplyResponseSchema,
  plannerAiStudioHandoffSchema,
} from '@/lib/organic/ai-studio-bridge';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import { getLocalStorageJSON, removeLocalStorage } from '@/lib/storage';
import * as storeRegistry from '@/lib/storage/storeRegistry';
import { brandStorageKeyAiStudioKeyIndex, migrateLegacyAiStudioKeyIndex } from '@/lib/storage-keys';
import type { OrganicCalendarDraft } from '../primitives/types';

/** The workspace provider reads at most this much of a `?brief=` deep link. */
export const CREATIVE_BRIEF_MAX_CHARS = 4000;
/**
 * One proposal places at most this many outputs (the creative script's placement budget). A
 * selection past it is refused with the fix, never cut: every selected post or none.
 */
export const CREATIVE_BRIEF_MAX_DESTINATIONS = 28;
const BRIEF_FIELD_MAX_CHARS = 240;
/** A batch names each post on one line; its title is kept shorter so 28 lines stay readable. */
const BRIEF_LINE_TITLE_MAX_CHARS = 80;
const UNASSIGNED_ACCOUNT_ID = 'unassigned';

export type CreativeSurface = 'chat' | 'canvas' | 'planner';

/**
 * A Planner post the proposal must cover, kept by the workspace (never written into the brief):
 * its id is compared with the proposal's draft targets, its label names it to a person. A post
 * that does not exist yet carries its `slot` instead, and its id is only a key.
 */
export type CreativeHandoffTarget = {
  draftId: string;
  label: string;
  slot?: { platform: PublishPlatform; scheduledAt: string };
};

/** The two workspace operations a handoff needs; the provider's value satisfies it. */
export type CreativeWorkspaceHandle = {
  requestCreative: (brief: string, targets?: readonly CreativeHandoffTarget[]) => void;
  focus: (surface: CreativeSurface) => void;
};

/** Brief copy lookup, relative to `organic.creativeHandoff`. */
export type CreativeBriefText = (
  key: keyof typeof import('../../../../messages/organic/en.json').creativeHandoff,
  values?: Record<string, string | number>,
) => string;

export type CreativeBriefContext = {
  brandName?: string;
};

function clampText(value: string, max: number): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return collapsed.length > max ? `${collapsed.slice(0, max - 1).trimEnd()}…` : collapsed;
}

/**
 * A draft still being written has nothing stable to brief. An empty slot does: its network, day
 * and time are exactly what the media is made for.
 */
export function isDraftReadyForCreative(draft: Pick<OrganicCalendarDraft, 'status'>): boolean {
  return draft.status !== 'streaming';
}

function draftPlatforms(draft: OrganicCalendarDraft): string[] {
  return draft.platforms.length > 0 ? draft.platforms : ['instagram'];
}

/** How many Planner rows (one per network) a selection asks the proposal to fill. */
export function creativeDestinationCount(drafts: readonly OrganicCalendarDraft[]): number {
  return drafts.reduce((total, draft) => total + draftPlatforms(draft).length, 0);
}

/** Every saved Planner row behind a selection, one per network of a grouped piece. */
export function creativeHandoffTargets(
  drafts: readonly OrganicCalendarDraft[],
): CreativeHandoffTarget[] {
  return drafts.flatMap((draft) => {
    const when = [draft.dateLabel.trim(), draft.timeLabel.trim()].filter(Boolean).join(' ');
    const label = (platform: string) =>
      [organicPlatformLabel(platform), when, clampText(draft.title, BRIEF_LINE_TITLE_MAX_CHARS)]
        .filter(Boolean)
        .join(' · ');
    const members = draft.groupMembers?.length
      ? draft.groupMembers.map((member) => ({
          id: member.backendDraftId,
          platform: member.platform,
        }))
      : draftPlatforms(draft).map((platform) => ({ id: draft.backendDraftId, platform }));
    return members.flatMap(({ id, platform }) =>
      id ? [{ draftId: id, label: label(platform) }] : [],
    );
  });
}

function attachedMediaCount(draft: OrganicCalendarDraft): number {
  const published = draft.publishingAssets?.length ?? 0;
  if (published > 0) return published;
  const suggestion = draft.mediaSuggestion;
  return suggestion?.assetUrl || suggestion?.assetBase64 ? 1 : 0;
}

function accountIdFor(draft: OrganicCalendarDraft, platform: string): string | null {
  const member = draft.groupMembers?.find((entry) => entry.platform === platform);
  const accountId = member ? member.accountId : draft.targetAccountId;
  return accountId && accountId !== UNASSIGNED_ACCOUNT_ID ? accountId : null;
}

function directionOf(draft: OrganicCalendarDraft): string {
  return (
    draft.creativeDirectionPrompt?.trim() ||
    draft.creativeIdea?.trim() ||
    draft.brief?.trim() ||
    draft.summary?.trim() ||
    ''
  );
}

function draftBriefLines(
  draft: OrganicCalendarDraft,
  position: number | null,
  text: CreativeBriefText,
): string[] {
  const lines = [
    text('briefPost', {
      hasPosition: position === null ? 'no' : 'yes',
      position: position ?? 0,
      format: draft.format || 'Post',
      scheduled: draft.dateLabel.trim() ? 'yes' : 'no',
      date: draft.dateLabel.trim(),
      time: draft.timeLabel.trim(),
    }),
  ];
  // Networks by name only: account and draft ids are bound by the server, never by prose.
  for (const platform of draftPlatforms(draft)) {
    lines.push(
      accountIdFor(draft, platform)
        ? text('briefNetwork', { platform: organicPlatformLabel(platform) })
        : text('briefAccountMissing', { platform: organicPlatformLabel(platform) }),
    );
  }
  if (draft.title.trim()) {
    lines.push(text('briefTitle', { value: clampText(draft.title, BRIEF_FIELD_MAX_CHARS) }));
  }
  const direction = directionOf(draft);
  if (direction) {
    lines.push(text('briefDirection', { value: clampText(direction, BRIEF_FIELD_MAX_CHARS) }));
  }
  if (draft.captionPreview?.trim()) {
    lines.push(
      text('briefCaption', { value: clampText(draft.captionPreview, BRIEF_FIELD_MAX_CHARS) }),
    );
  }
  const mediaCount = attachedMediaCount(draft);
  lines.push(
    mediaCount > 0 ? text('briefMediaAttached', { count: mediaCount }) : text('briefMediaNone'),
  );
  return lines;
}

/** One post of a batch on one line: position, networks, format, local time and title. */
function draftBriefLine(draft: OrganicCalendarDraft, position: number, text: CreativeBriefText) {
  return text('briefLine', {
    position,
    networks: draftPlatforms(draft).map(organicPlatformLabel).join(', '),
    format: draft.format || 'Post',
    scheduled: draft.dateLabel.trim() ? 'yes' : 'no',
    date: draft.dateLabel.trim(),
    time: draft.timeLabel.trim(),
    title: clampText(draft.title || draft.captionPreview || '', BRIEF_LINE_TITLE_MAX_CHARS),
    media: attachedMediaCount(draft) > 0 ? 'yes' : 'no',
  });
}

/**
 * The brief one or more Planner drafts hand to the Organic chat: every selected post, named the
 * way a person reads the calendar (network, day, time, title), so the agent proposes for THESE
 * posts and puts the result on them. A single post carries its full context; a batch one line per
 * post. Ids never appear in it: the agent takes them from its calendar read and the server binds
 * and checks each one. The caller refuses a selection past CREATIVE_BRIEF_MAX_DESTINATIONS.
 */
export function buildCreativeBrief(
  drafts: readonly OrganicCalendarDraft[],
  context: CreativeBriefContext,
  text: CreativeBriefText,
): string {
  const sections = [text('briefIntro', { count: drafts.length })];
  const brandName = context.brandName?.trim();
  if (brandName) sections.push(text('briefBrand', { name: brandName }));
  if (drafts.some((draft) => draft.backendDraftId)) sections.push(text('briefExisting'));
  if (drafts.length === 1 && drafts[0]) {
    sections.push(draftBriefLines(drafts[0], null, text).join('\n'));
  } else {
    sections.push(drafts.map((draft, index) => draftBriefLine(draft, index + 1, text)).join('\n'));
  }
  return sections.join('\n\n');
}

/** The deep link a brief travels as when no workspace provider is mounted. */
export function creativeBriefHref(brief: string): string {
  const params = new URLSearchParams({ brief: brief.slice(0, CREATIVE_BRIEF_MAX_CHARS) });
  return `/organic?${params.toString()}`;
}

/**
 * Put the brief in front of the person: in the workspace's editable chat composer when a
 * provider is mounted, otherwise on the Organic page that mounts one.
 */
export function handOffCreativeBrief(
  brief: string,
  workspace: CreativeWorkspaceHandle | null,
  navigate: (href: string) => void,
  targets: readonly CreativeHandoffTarget[] = [],
): void {
  if (workspace) {
    workspace.requestCreative(brief, targets);
    workspace.focus('chat');
    return;
  }
  navigate(creativeBriefHref(brief));
}

type UseCreativeHandoffOptions = {
  brandName?: string;
};

export function useCreativeHandoff({ brandName }: UseCreativeHandoffOptions) {
  const uiText = useTranslations('organic');
  const router = useRouter();
  const { show } = useToast();
  const workspace = useCreativeWorkspace();

  const requestCreativeFor = React.useCallback(
    (drafts: readonly OrganicCalendarDraft[]) => {
      if (drafts.length === 0) return;
      // Every selected post or none: a post still being written is waited for, not dropped.
      if (!drafts.every(isDraftReadyForCreative)) {
        show({ title: uiText('creativeHandoff.waitForDraft'), variant: 'warning' });
        return;
      }
      const destinations = creativeDestinationCount(drafts);
      if (destinations > CREATIVE_BRIEF_MAX_DESTINATIONS) {
        show({
          title: uiText('creativeHandoff.tooManyTargets', {
            count: destinations,
            max: CREATIVE_BRIEF_MAX_DESTINATIONS,
          }),
          variant: 'warning',
        });
        return;
      }
      const brief = buildCreativeBrief(drafts, { brandName }, (key, values) =>
        uiText(`creativeHandoff.${key}`, values),
      );
      handOffCreativeBrief(
        brief,
        workspace,
        (href) => router.push(href),
        creativeHandoffTargets(drafts),
      );
    },
    [brandName, router, show, uiText, workspace],
  );

  return { requestCreativeFor };
}

function readDraftKeyIndex(brandId: string): string[] {
  if (!brandId) return [];
  migrateLegacyAiStudioKeyIndex(brandId);
  return getLocalStorageJSON<string[]>(brandStorageKeyAiStudioKeyIndex(brandId), []);
}

function purgeAllAiStudioHandoffEntries(brandId: string): void {
  if (!brandId) return;
  const contextKeyPrefix = `${AI_STUDIO_CONTEXT_STORAGE_PREFIX}:`;
  for (const key of readDraftKeyIndex(brandId)) {
    removeLocalStorage(key);
    if (key.startsWith(contextKeyPrefix)) {
      const draftId = key.slice(contextKeyPrefix.length);
      if (draftId) {
        removeLocalStorage(buildPendingApplyStorageKey(draftId));
        removeLocalStorage(buildSessionHistoryStorageKey(draftId));
      }
    }
  }
  removeLocalStorage(brandStorageKeyAiStudioLastDraft(brandId));
}

if (typeof window !== 'undefined') {
  storeRegistry.register({
    name: 'ai-studio-handoff',
    teardown: (prevBrandId) => {
      try {
        purgeAllAiStudioHandoffEntries(prevBrandId);
      } catch (error) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('[ai-studio-handoff] teardown failed', error);
        }
      }
    },
  });
}

type UseAiStudioApplyOnReturnOptions = {
  brandProfileId: string | undefined;
  updateDraftById: (
    draftId: string,
    updater: (draft: OrganicCalendarDraft) => OrganicCalendarDraft,
  ) => void;
  setSelectedDraftId: (id: string | null) => void;
  // True once the calendar's initial fetch-all has completed. The apply-on-return
  // patch must wait for this, or the hydration refetch clobbers it (and the
  // pending-apply blob is already consumed, so it can't recover).
  isCalendarHydrated: boolean;
};

export function useAiStudioApplyOnReturn({
  brandProfileId,
  updateDraftById,
  setSelectedDraftId,
  isCalendarHydrated,
}: UseAiStudioApplyOnReturnOptions): void {
  const uiText = useTranslations('organic');
  const { show } = useToast();
  // Guards the one-shot apply-on-return so it consumes the pending-apply blob
  // exactly once, after hydration, rather than on every render.
  const appliedRef = React.useRef(false);

  // Sync pending apply response from AI Studio on return. The apply route has already
  // saved the creative through the backend's field funnel; this mirrors it into the store.
  // Gated on hydration so it runs AFTER the calendar's fetch-all populates the store,
  // instead of racing the refetch that would otherwise clobber the mirror.
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isCalendarHydrated) return;
    if (appliedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const draftId = params.get('draftId');
    if (!draftId) return;

    const key = buildPendingApplyStorageKey(draftId);
    const raw = getLocalStorageJSON<unknown>(key, null);
    if (raw === null) return;

    // We have a payload to consume — claim it now so a later hydration re-render
    // can't reprocess it.
    appliedRef.current = true;

    const parsed = plannerAiStudioApplyResponseSchema.safeParse(raw);
    if (!parsed.success) {
      show({
        title: uiText('could_not_apply_ai_studio_edits_9fc489f'),
        description: uiText('the_response_format_was_unexpected_try_editin_e2d34eb'),
        variant: 'error',
      });
      removeLocalStorage(key);
      return;
    }
    const applyPayload = parsed.data;

    if (applyPayload.draftId !== draftId || applyPayload.brandProfileId !== brandProfileId) {
      show({
        title: uiText('could_not_apply_ai_studio_edits_9fc489f'),
        description: uiText('the_draft_or_brand_changed_during_the_handoff_6dd4c80'),
        variant: 'error',
      });
      removeLocalStorage(key);
      return;
    }

    updateDraftById(applyPayload.draftId, (draft) => ({
      ...draft,
      title: applyPayload.contentPatch.title ?? draft.title,
      summary: applyPayload.contentPatch.summary ?? draft.summary,
      captionPreview: applyPayload.contentPatch.captionPreview ?? draft.captionPreview,
      creativeDirectionPrompt:
        applyPayload.contentPatch.creativeDirectionPrompt ?? draft.creativeDirectionPrompt,
      thumbnailPrompt: applyPayload.contentPatch.thumbnailPrompt ?? draft.thumbnailPrompt,
      creativeIdea: applyPayload.contentPatch.creativeIdea ?? draft.creativeIdea,
      publishingAssets: applyPayload.assets.map((asset) => ({
        role: asset.role,
        kind: asset.kind,
        slideIndex: asset.slideIndex,
        storagePath: asset.storagePath,
        storageUrl: asset.storageUrl,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        generationContext: asset.generationContext,
      })),
      mediaSuggestion:
        applyPayload.assets[0]?.kind === 'image'
          ? {
              ...(draft.mediaSuggestion ?? {}),
              assetUrl: applyPayload.assets[0].storageUrl,
              assetBase64: null,
              generationContext: applyPayload.assets[0].generationContext as
                | NonNullable<
                    NonNullable<OrganicCalendarDraft['mediaSuggestion']>['generationContext']
                  >
                | null
                | undefined,
            }
          : draft.mediaSuggestion,
      mediaCount: Math.max(
        1,
        applyPayload.assets.filter((asset) => asset.kind === 'image').length || draft.mediaCount,
      ),
      status: 'draft',
      generationError: undefined,
    }));

    setSelectedDraftId(applyPayload.draftId);
    show({
      title: uiText('ai_studio_edits_applied_1ecdf6e'),
      description: uiText('updatesAppliedTo', {
        title: applyPayload.contentPatch.title ?? 'draft',
      }),
      variant: 'success',
    });
    removeLocalStorage(key);

    // Track revision history in sessionStorage
    const historyKey = buildSessionHistoryStorageKey(applyPayload.draftId);
    const historyRaw = window.sessionStorage.getItem(historyKey);
    let history: PlannerAiStudioRevision[] = [];
    if (historyRaw) {
      try {
        history = JSON.parse(historyRaw) as PlannerAiStudioRevision[];
      } catch {
        history = [];
      }
    }

    const seedRaw = getLocalStorageJSON<unknown>(
      buildAiStudioStorageKey(applyPayload.draftId),
      null,
    );
    let before: PlannerAiStudioHandoff | null = null;
    if (seedRaw !== null) {
      const parsedSeed = plannerAiStudioHandoffSchema.safeParse(seedRaw);
      if (parsedSeed.success) {
        before = parsedSeed.data;
      }
    }

    if (before) {
      const revision: PlannerAiStudioRevision = {
        revisionId:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `revision-${Date.now()}`,
        draftId: applyPayload.draftId,
        createdAt: new Date().toISOString(),
        before,
        applied: applyPayload,
      };
      history.push(revision);
      window.sessionStorage.setItem(historyKey, JSON.stringify(history.slice(-10)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCalendarHydrated, uiText]);
}
