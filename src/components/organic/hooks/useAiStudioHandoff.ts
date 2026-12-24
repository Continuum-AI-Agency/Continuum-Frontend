'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import * as React from 'react';

import { useToast } from '@/components/ui/ToastProvider';
import {
  AI_STUDIO_CONTEXT_STORAGE_PREFIX,
  aiStudioHandoffIssue,
  brandStorageKeyAiStudioLastDraft,
  buildAiStudioHandoffStorageCandidates,
  buildAiStudioStorageKey,
  buildPendingApplyStorageKey,
  buildSessionHistoryStorageKey,
  deriveCarouselSlideSeeds,
  normalizeDraftPostType,
  type PlannerAiStudioHandoff,
  type PlannerAiStudioRevision,
  plannerAiStudioApplyResponseSchema,
  plannerAiStudioHandoffSchema,
  resolveWorkflowConcept,
} from '@/lib/organic/ai-studio-bridge';
import { resolveCarouselSlideCount } from '@/lib/organic/carousel';
import { getLocalStorageJSON, removeLocalStorage, setLocalStorageJSON } from '@/lib/storage';
import * as storeRegistry from '@/lib/storage/storeRegistry';
import { brandStorageKeyAiStudioKeyIndex, migrateLegacyAiStudioKeyIndex } from '@/lib/storage-keys';
import type { OrganicCalendarDraft } from '../primitives/types';

function readDraftKeyIndex(brandId: string): string[] {
  if (!brandId) return [];
  migrateLegacyAiStudioKeyIndex(brandId);
  return getLocalStorageJSON<string[]>(brandStorageKeyAiStudioKeyIndex(brandId), []);
}

function registerDraftKey(brandId: string, storageKey: string): void {
  if (!brandId) return;
  const index = readDraftKeyIndex(brandId);
  if (!index.includes(storageKey)) {
    setLocalStorageJSON(brandStorageKeyAiStudioKeyIndex(brandId), [...index, storageKey]);
  }
}

function pruneStaleAiStudioContextEntries(brandId: string, activeDraftId: string): void {
  if (!brandId) return;
  const activeKey = buildAiStudioStorageKey(activeDraftId);
  const staleKeys = readDraftKeyIndex(brandId).filter((k) => k !== activeKey);
  staleKeys.forEach((k) => removeLocalStorage(k));
  setLocalStorageJSON(brandStorageKeyAiStudioKeyIndex(brandId), [activeKey]);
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

type UseAiStudioHandoffOptions = {
  brandProfileId: string | undefined;
  weekStartId: string;
  selectedDraft: OrganicCalendarDraft | null | undefined;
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

/**
 * Stamps the planner identity onto whichever route we hand the canvas.
 *
 * Relative on purpose: `openHref` is an in-app path, and `URL` needs a base to parse
 * one, so the base is supplied and thrown away rather than string-concatenating a `?`
 * onto a href that may already carry a query.
 */
export function withPlannerHandoffParams(href: string | undefined, draftId: string): string {
  const base = href ?? '/ai-studio?mode=canvas';
  const url = new URL(base, 'https://local.invalid');
  url.searchParams.set('source', 'organic-planner');
  url.searchParams.set('draftId', draftId);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function useAiStudioHandoff({
  brandProfileId,
  weekStartId,
  selectedDraft,
  updateDraftById,
  setSelectedDraftId,
  isCalendarHydrated,
}: UseAiStudioHandoffOptions) {
  const uiText = useTranslations('organic');
  const router = useRouter();
  const { show } = useToast();
  // Guards the one-shot apply-on-return so it consumes the pending-apply blob
  // exactly once, after hydration, rather than on every render.
  const appliedRef = React.useRef(false);

  const deriveAiStudioPrompts = React.useCallback((draft: OrganicCalendarDraft) => {
    const creativeDirectionPrompt =
      draft.creativeDirectionPrompt?.trim() ||
      draft.creativeIdea?.trim() ||
      draft.summary?.trim() ||
      draft.title.trim();

    const thumbnailPrompt =
      draft.thumbnailPrompt?.trim() ||
      draft.mediaSuggestion?.prompt?.trim() ||
      draft.assetHints?.[0]?.suggestion?.trim() ||
      '';

    return { creativeDirectionPrompt, thumbnailPrompt };
  }, []);

  const buildAiStudioContext = React.useCallback(
    (draft: OrganicCalendarDraft): PlannerAiStudioHandoff => {
      const prompts = deriveAiStudioPrompts(draft);
      const postType = normalizeDraftPostType(draft.format);
      const platform =
        draft.platforms[0] === 'facebook' ||
        draft.platforms[0] === 'linkedin' ||
        draft.platforms[0] === 'tiktok'
          ? draft.platforms[0]
          : 'instagram';
      const workflowConcept = resolveWorkflowConcept({ platform, postType });
      const slides =
        postType === 'carousel'
          ? deriveCarouselSlideSeeds({
              assets: draft.mediaSuggestion?.assets,
              assetHints: draft.assetHints,
              // The headless realize writes every slide into publishingAssets and
              // mirrors only the PRIMARY onto mediaSuggestion.assetUrl, so reading
              // that alone carried slide 1 across and left slides 2..N blank (#307).
              realized: draft.publishingAssets,
            })
          : [];

      return {
        schemaVersion: 'planner_ai_handoff_v1',
        draftId: draft.id,
        backendDraftId: draft.backendDraftId,
        brandProfileId: brandProfileId ?? '',
        sourceUpdatedAt: draft.updatedAt ?? '',
        weekStartId,
        platform,
        postType,
        workflowConcept,
        format: draft.format,
        // A carousel's slide count is evidenced, not declared: `slideCount` is only
        // ever restored from a persisted snapshot, so an agent-generated draft has
        // none and `mediaCount` defaults to 1. Reading those alone collapsed every
        // agent carousel to a single slide in AI Studio.
        authoritativeCount:
          postType === 'carousel'
            ? Math.max(
                1,
                resolveCarouselSlideCount({
                  slideCount: draft.slideCount,
                  realizedMediaCount: Math.max(
                    draft.publishingAssets?.length ?? 0,
                    draft.mediaSuggestion?.assets?.length ?? 0,
                    draft.mediaCount ?? 0,
                  ),
                }),
                slides.length,
              )
            : 1,
        title: draft.title,
        summary: draft.summary,
        captionPreview: draft.captionPreview,
        seedTrendId: draft.seedTrendId,
        creativeDirectionPrompt: prompts.creativeDirectionPrompt,
        thumbnailPrompt: prompts.thumbnailPrompt,
        mediaSuggestion: draft.mediaSuggestion
          ? {
              assetUrl:
                typeof draft.mediaSuggestion.assetUrl === 'string'
                  ? draft.mediaSuggestion.assetUrl
                  : undefined,
              assetBase64:
                typeof draft.mediaSuggestion.assetBase64 === 'string'
                  ? draft.mediaSuggestion.assetBase64
                  : undefined,
              generationContext: draft.mediaSuggestion.generationContext,
            }
          : undefined,
        assetHints: draft.assetHints,
        slides: slides.length > 0 ? slides : undefined,
        updatedAt: new Date().toISOString(),
      };
    },
    [brandProfileId, deriveAiStudioPrompts, weekStartId],
  );

  const persistAiStudioContext = React.useCallback(
    (payload: PlannerAiStudioHandoff): boolean => {
      if (typeof window === 'undefined') return false;
      if (!brandProfileId) return false;
      const storageKey = buildAiStudioStorageKey(payload.draftId);
      const candidates = buildAiStudioHandoffStorageCandidates(payload);
      let didPruneStaleEntries = false;

      for (const candidate of candidates) {
        setLocalStorageJSON(storageKey, candidate);
        const written = getLocalStorageJSON<unknown>(storageKey, null);
        if (written !== null) {
          registerDraftKey(brandProfileId, storageKey);
          setLocalStorageJSON(brandStorageKeyAiStudioLastDraft(brandProfileId), payload.draftId);
          return true;
        }
        if (!didPruneStaleEntries) {
          pruneStaleAiStudioContextEntries(brandProfileId, payload.draftId);
          didPruneStaleEntries = true;
        }
      }

      return false;
    },
    [brandProfileId],
  );

  // Debounced persist of handoff context when selected draft changes
  React.useEffect(() => {
    if (typeof window === 'undefined' || !selectedDraft) return;
    const timer = setTimeout(() => {
      const parsed = plannerAiStudioHandoffSchema.safeParse(buildAiStudioContext(selectedDraft));
      if (!parsed.success) return;
      persistAiStudioContext(parsed.data);
    }, 300);
    return () => clearTimeout(timer);
  }, [buildAiStudioContext, persistAiStudioContext, selectedDraft]);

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

  const openDraft = React.useCallback(
    (draft: OrganicCalendarDraft) => {
      const issue = aiStudioHandoffIssue(draft);
      if (issue) {
        show({
          title: uiText('ai_studio_unavailable_318fb47'),
          description: issue,
          variant: 'warning',
        });
        return;
      }
      const parsed = plannerAiStudioHandoffSchema.safeParse(buildAiStudioContext(draft));
      if (!parsed.success) return;
      const persisted = persistAiStudioContext(parsed.data);
      if (!persisted) {
        show({
          title: uiText('handoff_preparation_failed_fca96f3'),
          description: uiText('unable_to_prepare_handoff_data_try_closing_ot_c53d815'),
          variant: 'error',
        });
        return;
      }
      // The composition link is minted as a bare timeline focus (`?roomId=&focusNodeId=`)
      // and carries no handoff identity. Pushing it as-is dropped `source`/`draftId`,
      // which is what AIStudioClient needs to build the planner seed — and without the
      // seed the canvas header renders no Apply Back to Planner block at all, so the
      // control the user came to press is not disabled, it is absent. Every reel with
      // generated clips took this branch, which is why "the replace button does nothing".
      const compositionHref = draft.mediaSuggestion?.reel?.composition?.openHref;
      router.push(withPlannerHandoffParams(compositionHref, draft.id));
    },
    [buildAiStudioContext, persistAiStudioContext, router, show, uiText],
  );

  const handleOpenInAiStudio = React.useCallback(() => {
    if (!selectedDraft || !brandProfileId) return;
    openDraft(selectedDraft);
  }, [brandProfileId, openDraft, selectedDraft]);

  const handleOpenDraftInAiStudio = React.useCallback(
    (draft: OrganicCalendarDraft) => {
      if (!brandProfileId) return;
      openDraft(draft);
    },
    [brandProfileId, openDraft],
  );

  return { handleOpenInAiStudio, handleOpenDraftInAiStudio };
}
