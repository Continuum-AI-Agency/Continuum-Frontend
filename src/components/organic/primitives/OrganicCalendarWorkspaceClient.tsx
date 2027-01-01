'use client';

import {
  matchPublishFormat,
  PUBLISH_PLATFORM_LABELS,
  PUBLISH_PLATFORM_ORDER,
  type PublishAccountCandidate,
  type PublishPlatform,
  plannerDayIdInZone,
  resolvePlannerTimeZone,
} from '@continuum/contracts';
import { motion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ChevronLeft, X } from '@/components/icons';
import { useGenerateDraftMedia } from '@/components/organic/hooks/useGenerateDraftMedia';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelCollapseButton,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { Link } from '@/i18n/navigation';
import { useBrandInsightsRefresh } from '@/lib/brand-insights/useBrandInsightsRefresh';
import { brandStorageKeyAiStudioLastDraft } from '@/lib/organic/ai-studio-bridge';
import {
  defaultDraftTitleKind,
  isBlankManualDraft,
} from '@/lib/organic/calendar-draft-persistence';
import type { CalendarPostAccountsByPlatform } from '@/lib/organic/calendar-posts';
import { calendarDestinations } from '@/lib/organic/calendarDestinations';
import { draftCopyGap, evaluateDraftReadiness } from '@/lib/organic/draftReadiness';
import { restoreDrafts } from '@/lib/organic/drafts-trash';
import { findDraftInDays } from '@/lib/organic/groupDraft';
import { summarizePlannerFailures } from '@/lib/organic/plannerFailure';
import { writePlannerUrlState } from '@/lib/organic/plannerUrlState';
import { nextPostingInstant, planAnchorDay, planPlaceholdersFrom } from '@/lib/organic/planSlots';
import { isOrganicPlatformKey, type OrganicPlatformKey } from '@/lib/organic/platforms';
import { isPostPlatform } from '@/lib/organic/postPlatforms';
import { defaultPublishAccount } from '@/lib/organic/publish-utils';
import { usePublishAccounts } from '@/lib/organic/publishTargets';
import { resolveDraftSelection } from '@/lib/organic/resolveDraftSelection';
import { type PlannerAccountOption, useCalendarStore } from '@/lib/organic/store';
import type { Trend } from '@/lib/organic/trends';
import { getLocalStorageJSON, removeLocalStorage, setLocalStorageJSON } from '@/lib/storage';
import { timezoneLabel } from '@/lib/time/timezoneLabel';
import { cn } from '@/lib/utils';
import { useCreativeWorkspace } from '../CreativeWorkspaceContext';
import { useAiStudioApplyOnReturn, useCreativeHandoff } from '../hooks/useAiStudioHandoff';
import { useApproveScheduleDraft } from '../hooks/useApproveScheduleDraft';
import { useAttachCreative } from '../hooks/useAttachCreative';
import { useCalendarDnD } from '../hooks/useCalendarDnD';
import { useCalendarDraftPersistence } from '../hooks/useCalendarDraftPersistence';
import {
  POSTED_CONTENT_LOAD_ERROR,
  useCalendarPostedContent,
} from '../hooks/useCalendarPostedContent';
import { useCalendarRealtimeSync } from '../hooks/useCalendarRealtimeSync';
import {
  findSelectionFocusTarget,
  isEditableTarget,
  isPlannerKeyEvent,
  openerShowsTarget,
  type SelectionFocusTarget,
  useCalendarSelection,
} from '../hooks/useCalendarSelection';
import { canDeletePublishedPost, useDeletePublishedPost } from '../hooks/useDeletePublishedPost';
import { useDraftGeneration } from '../hooks/useDraftGeneration';
import { useRescheduleDraft } from '../hooks/useRescheduleDraft';
import { useUnscheduleDraft } from '../hooks/useUnscheduleDraft';
import { AiPostComposer } from './AiPostComposer';
import { AiStudioHandoffProvider } from './AiStudioHandoffContext';
import { BulkActionToolbar } from './BulkActionToolbar';
import { CalendarDndContext } from './CalendarDndContext';
import { CalendarDraftCard } from './CalendarDraftCard';
import { CalendarToolbar } from './CalendarToolbar';
import {
  buildDayRange,
  buildWeekDays,
  formatDayId,
  formatWeekHeading,
  formatWeekRange,
  localizeCalendarDay,
  makeCalendarDay,
  placeholderTitler,
  postsNotOnCalendar,
  sliceWeekDays,
  startOfWeek,
  UNSCHEDULED_DAY_ID,
} from './calendar-utils';
import { DestructiveConfirmationProvider } from './DestructiveConfirmation';
import {
  DraftDeletionConfirmationProvider,
  useDraftDeletionConfirmation,
} from './DraftDeletionConfirmation';
import { DraftsTrashControls } from './DraftsTrashControls';
import { MissingDraftPanel } from './MissingDraftPanel';
import { PlannerAttentionDock } from './PlannerAttentionDock';
import { PlannerViewBoundary, waitsForFirstDrafts } from './PlannerDraftsGate';
import { PlannerFailureActionsProvider } from './PlannerFailureActions';
import { PlannerReconnectBanner } from './PlannerReconnectBanner';
import { ListViewSkeleton, MonthGridSkeleton } from './PlannerViewSkeletons';
import { PlannerWorkflowRail, resolvePlannerStage } from './PlannerWorkflowRail';
import { usePlannerDateAnchors } from './planner-date-anchor';
import {
  buildPlannerPlatforms,
  type CreatePostFormat,
  type CreatePostMode,
  type PlannerPlatformKey,
} from './planner-platforms';
import { derivePlannerDock } from './plannerIntelligence';
import { platformName } from './RescheduleFailedPanel';
import { TimeGridCanvas } from './TimeGridCanvas';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
  OrganicCalendarPostedContent,
  OrganicCreationStep,
  OrganicEditorSlide,
  OrganicTrendType,
} from './types';

// `loading` is not decoration: in the App Router, next/dynamic only creates a Suspense
// boundary when `loading` or `ssr: false` is passed. Without one, a lazy view suspends all
// the way to the ROUTE boundary and the whole planner is replaced by the page fallback —
// that is the reported 10-13s "blank grey screen", and the Trends drawer's "opens nothing".
const OrganicMonthlyCalendar = dynamic(
  () => import('./OrganicMonthlyCalendar').then((m) => m.OrganicMonthlyCalendar),
  { loading: () => <MonthGridSkeleton /> },
);
const OrganicListView = dynamic(() => import('./OrganicListView').then((m) => m.OrganicListView), {
  loading: () => <ListViewSkeleton />,
});
// Gesture-gated: nothing renders it until the user opens Trends, so there is no server
// pass worth having.
const OrganicTrendsDrawer = dynamic(
  () => import('./OrganicTrendsDrawer').then((m) => m.OrganicTrendsDrawer),
  { ssr: false },
);
// Gesture-gated: the week choice renders only after "Generate plan" is pressed.
const CalendarPlanDialog = dynamic(
  () => import('../calendar-plan/CalendarPlanDialog').then((m) => m.CalendarPlanDialog),
  { ssr: false },
);
// Gesture-gated too: a preview renders only once a post is selected. Warmed on idle below,
// so the first click does not wait on the chunk.
const OrganicDraftPreview = dynamic(
  () => import('./OrganicDraftPreview').then((m) => m.OrganicDraftPreview),
  { ssr: false },
);
const PostedContentPreview = dynamic(
  () => import('./PostedContentQuickLook').then((m) => m.PostedContentPreview),
  { ssr: false },
);

// Gesture-gated: the picker renders only inside an open dialog or the expanded "Browse all"
// grid, yet a static import put its library grid stack (~160 KiB) into the planner's first load.
const loadCreativesPicker = () => import('./OrganicCreativesPicker');
const OrganicCreativesPicker = dynamic(
  () => loadCreativesPicker().then((m) => m.OrganicCreativesPicker),
  { ssr: false },
);

/** Warm the lazy chunks so the SECOND view switch and the FIRST preview are instant. */
function warmPlannerViewChunks(): void {
  void import('./OrganicMonthlyCalendar');
  void import('./OrganicListView');
  void import('./OrganicDraftPreview');
  void import('./PostedContentQuickLook');
}

const PREVIEW_LAYOUT_KEY = 'continuum:organic-planner:preview-percent';

const WIDE_PLANNER_QUERY = '(min-width: 64rem)';

type OrganicCalendarWorkspaceClientProps = {
  days: OrganicCalendarDay[];
  steps: OrganicCreationStep[];
  editorSlides: OrganicEditorSlide[];
  trendTypes: OrganicTrendType[];
  trends?: Trend[];
  activePlatforms?: OrganicPlatformKey[];
  platformAccountIds?: Partial<Record<OrganicPlatformKey, string>>;
  platformAccountOptions?: Partial<Record<OrganicPlatformKey, PlannerAccountOption[]>>;
  maxTrendSelections?: number;
  brandProfileId?: string;
  brandName?: string;
  brandTimeZone?: string;
  userId?: string;
  initialWeekStart?: string | null;
  initialSelectedDraftId?: string | null;
  initialView?: 'week' | 'month' | 'list';
  initialComposeTrendId?: string | null;
  initialComposePlatform?: OrganicPlatformKey | null;
  postedContentAccountsByPlatform?: CalendarPostAccountsByPlatform;
  /** Why the server-side trend fetch failed, when it did — the Trends drawer says so. */
  insightsError?: string | null;
  /** The read succeeded but the brand has no completed generation: start the first one. */
  trendsReportMissing?: boolean;
};

const NOOP_STRING = (_id: string) => {};

/**
 * The loaded draft with this id, read when an action fires. The per-draft handlers reach every
 * memoised cell and chip; closing over `drafts` handed each of them a new one per keystroke.
 */
function findLoadedDraft(draftId: string): OrganicCalendarDraft | undefined {
  // A group member's own row (the preview's frame) is nested in its card, not a slot.
  return findDraftInDays(useCalendarStore.getState().days, draftId);
}

/** "Wed, Oct 14 · 11:00 AM" — a published post carries its day as an id, not a label. */
function formatPostedWhen(
  post: OrganicCalendarPostedContent,
  locale: import('@/i18n/config').UiLocale,
): string {
  const day = new Date(`${post.dayId}T12:00:00`).toLocaleDateString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return `${day} · ${post.timeLabel}`;
}

/** The first platform, in the contracts order, with an account that can take a post now. */
function firstConnectedPlatform(
  accounts: readonly PublishAccountCandidate[],
): PublishPlatform | undefined {
  return PUBLISH_PLATFORM_ORDER.find((platform) =>
    accounts.some((account) => account.platform === platform && !account.needsReauth),
  );
}

export function OrganicCalendarWorkspaceClient(props: OrganicCalendarWorkspaceClientProps) {
  return (
    <DraftDeletionConfirmationProvider>
      {/* Publish and copy-rewrite already await requestDestructiveConfirmation. Unmounted,
          the context default resolves true — so both fired on a single click, unasked. */}
      <DestructiveConfirmationProvider>
        <OrganicCalendarWorkspaceInner {...props} />
      </DestructiveConfirmationProvider>
    </DraftDeletionConfirmationProvider>
  );
}

function OrganicCalendarWorkspaceInner({
  days: initialDays,
  trendTypes,
  trends = [],
  activePlatforms = [],
  platformAccountIds = {},
  platformAccountOptions = {},
  maxTrendSelections,
  brandProfileId,
  brandName,
  brandTimeZone,
  initialWeekStart,
  initialSelectedDraftId,
  initialView,
  initialComposeTrendId,
  initialComposePlatform,
  postedContentAccountsByPlatform,
  insightsError,
  trendsReportMissing = false,
}: OrganicCalendarWorkspaceClientProps) {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const { requestDraftDeletion } = useDraftDeletionConfirmation();
  const {
    days: calendarDays,
    setDays: setCalendarDays,
    persistedWeekStartId,
    setPersistedWeekStartId,
    toggleTrend,
    bulkDeleteDrafts,
    isViewCleared,
    clearView,
    restoreView,
    setSelectedDraftId,
    setSelectedDraftIds,
    selectedTrendIds,
    gridProgress,
    viewMode,
    setViewMode,
    addDraft,
    updateDraft: updateDraftById,
    backlogDrafts,
    addBacklogDraft,
    deleteBacklogDraft,
    promoteBacklogDraft,
    setAccountContext,
    gridError,
    dateRange,
    setDateRange,
    focusedDayId,
    setFocusedDayId,
    editingDraftId,
    beginEditingDraft,
  } = useCalendarStore(
    useShallow((state) => ({
      days: state.days,
      setDays: state.setDays,
      persistedWeekStartId: state.persistedWeekStartId,
      setPersistedWeekStartId: state.setPersistedWeekStartId,
      toggleTrend: state.toggleTrend,
      bulkDeleteDrafts: state.bulkDeleteDrafts,
      isViewCleared: state.isViewCleared,
      clearView: state.clearView,
      restoreView: state.restoreView,
      setSelectedDraftId: state.setSelectedDraftId,
      setSelectedDraftIds: state.setSelectedDraftIds,
      selectedTrendIds: state.selectedTrendIds,
      gridProgress: state.gridProgress,
      viewMode: state.viewMode,
      setViewMode: state.setViewMode,
      addDraft: state.addDraft,
      updateDraft: state.updateDraft,
      backlogDrafts: state.backlogDrafts,
      addBacklogDraft: state.addBacklogDraft,
      deleteBacklogDraft: state.deleteBacklogDraft,
      promoteBacklogDraft: state.promoteBacklogDraft,
      setAccountContext: state.setAccountContext,
      gridError: state.gridError,
      dateRange: state.dateRange,
      setDateRange: state.setDateRange,
      focusedDayId: state.focusedDayId,
      setFocusedDayId: state.setFocusedDayId,
      editingDraftId: state.editingDraftId,
      beginEditingDraft: state.beginEditingDraft,
    })),
  );

  const publishAccounts = usePublishAccounts(brandProfileId ?? null);
  React.useEffect(() => {
    // One account id per platform — the account a new post on it goes to. It seeds from the
    // brand's server-side default (the switcher writes it), else the only usable account, else
    // what the page resolved. TikTok, YouTube and X used to get nothing, so their posts were
    // created with no account and refused at publish (A8).
    const accountIds: Partial<Record<PublishPlatform, string>> = {};
    for (const platform of PUBLISH_PLATFORM_ORDER) {
      const accountId =
        defaultPublishAccount(publishAccounts, platform)?.id ?? platformAccountIds[platform];
      if (accountId) accountIds[platform] = accountId;
    }

    setAccountContext({
      accountIds,
      accountOptions: platformAccountOptions as Partial<
        Record<PublishPlatform, PlannerAccountOption[]>
      >,
      brandId: brandProfileId ?? null,
      timeZone: brandTimeZone ?? null,
    });
  }, [
    platformAccountIds,
    platformAccountOptions,
    publishAccounts,
    brandProfileId,
    brandTimeZone,
    setAccountContext,
  ]);

  const { weekStart, setWeekStart, monthAnchorDate, setMonthAnchorDate } = usePlannerDateAnchors({
    focusedDayId,
    initialWeekStart: initialWeekStart ?? undefined,
    persistedWeekStartId,
    now: new Date(
      `${plannerDayIdInZone(new Date().toISOString(), brandTimeZone) ?? formatDayId(new Date())}T12:00:00`,
    ),
  });
  const postedContentAccounts = React.useMemo<CalendarPostAccountsByPlatform>(
    () => ({
      instagram: postedContentAccountsByPlatform?.instagram ?? [],
      facebook: postedContentAccountsByPlatform?.facebook ?? [],
      tiktok: postedContentAccountsByPlatform?.tiktok ?? [],
      youtube: postedContentAccountsByPlatform?.youtube ?? [],
      linkedin: postedContentAccountsByPlatform?.linkedin ?? [],
    }),
    [postedContentAccountsByPlatform],
  );

  const {
    posts: loadedPosts,
    isLoading: isLoadingPostedContent,
    isFetchingExternal: isFetchingPostedContent,
    error: postedContentError,
    retry: retryPostedContent,
    fetchExternalPosts,
  } = useCalendarPostedContent({
    brandProfileId,
    viewMode,
    listDays: calendarDays,
    dateRange,
    weekStart,
    monthAnchorDate,
    accountsByPlatform: postedContentAccounts,
  });

  const {
    days: destinationDays,
    postedContent,
    reconciledCards,
  } = React.useMemo(
    () =>
      calendarDestinations(
        calendarDays,
        loadedPosts,
        uiText('plannerNewPost'),
        uiText('plannerContentIdea'),
        postedContentAccounts,
        uiText('creativeUntitledPost'),
      ),
    [calendarDays, loadedPosts, postedContentAccounts, uiText],
  );
  // Dismissing the preview has to take `?draftId=` with it. While the param survived, the
  // deep-link watcher below re-selected the draft on the very next render — which is why
  // the panel could not be closed by the X, the chevron, or Escape.
  const forgetDeepLinkedDraft = React.useCallback(() => {
    writePlannerUrlState({ draftId: null, edit: null });
    // The last-draft restore reads this key on reload, which reopened a dismissed preview.
    if (brandProfileId) removeLocalStorage(brandStorageKeyAiStudioLastDraft(brandProfileId));
  }, [brandProfileId]);

  const {
    selectedId,
    selectedIds,
    handleSelect,
    clearAll,
    handleKeyDown,
    isPreviewCollapsed,
    collapsePreview,
    expandPreview,
    isAutoSelectSuppressed,
  } = useCalendarSelection(destinationDays, { onDismiss: forgetDeepLinkedDraft });
  const router = useRouter();
  const [selectedPost, setSelectedPost] = React.useState<{
    post: OrganicCalendarPostedContent;
    metricsHref: string | null;
  } | null>(null);
  // Dismissing the preview unmounts whatever held focus (the X, the collapse chevron, the
  // caption), which drops focus to <body>. Hand it back to the control that opened the
  // preview — a calendar chip, a dock row — after the commit, unless the user has already put
  // focus somewhere else. A control that is gone by then (a dock row that left its group), or
  // that arrow keys have since moved the selection away from, falls back to the selection's
  // chip, re-queried.
  const plannerRootRef = React.useRef<HTMLDivElement>(null);
  const openerRef = React.useRef<HTMLElement | null>(null);
  const rememberOpener = React.useCallback(() => {
    const root = plannerRootRef.current;
    const active = document.activeElement;
    openerRef.current =
      root && active instanceof HTMLElement && active !== root && root.contains(active)
        ? active
        : null;
  }, []);
  // The narrow sheet asks where focus goes only once it has closed, by which time the
  // selection is already cleared — so the target is kept from the moment of dismissal.
  const dismissedFocusRef = React.useRef<{
    opener: HTMLElement | null;
    target: SelectionFocusTarget | null;
  }>({ opener: null, target: null });
  const resolveDismissedFocus = React.useCallback((): HTMLElement | null => {
    const { opener, target } = dismissedFocusRef.current;
    if (target && opener?.isConnected && openerShowsTarget(opener, target)) return opener;
    const root = plannerRootRef.current;
    return root && target ? findSelectionFocusTarget(root, target) : null;
  }, []);

  const handleSelectPost = React.useCallback(
    (post: OrganicCalendarPostedContent, metricsHref: string | null) => {
      rememberOpener();
      clearAll();
      setSelectedPost({ post, metricsHref });
    },
    [clearAll, rememberOpener],
  );
  // Stable, because every memoised chip and cell receives them.
  const [frameRequest, setFrameRequest] = React.useState<{
    id: string;
    platform?: OrganicPlatformKey;
  } | null>(null);
  const handleSelectDraft = React.useCallback(
    (id: string, platform?: OrganicPlatformKey) => {
      setFrameRequest({ id, platform });
      rememberOpener();
      handleSelect(id, false);
    },
    [handleSelect, rememberOpener],
  );
  // A failure action opens the post on the platform row that failed.
  const handleSelectFailedDraft = React.useCallback(
    (id: string, platform?: string) =>
      handleSelectDraft(id, platform && isOrganicPlatformKey(platform) ? platform : undefined),
    [handleSelectDraft],
  );
  const handleToggleDraftSelection = React.useCallback(
    (id: string) => handleSelect(id, true),
    [handleSelect],
  );
  // The dock's "Add media": select the draft and open its editor in one store write, the
  // path the chips' "Open in editor" takes.
  const handleEditDraft = React.useCallback(
    (id: string) => {
      rememberOpener();
      beginEditingDraft(id);
    },
    [beginEditingDraft, rememberOpener],
  );

  const returnFocusToSelection = React.useCallback(() => {
    const root = plannerRootRef.current;
    const target: SelectionFocusTarget | null = selectedId
      ? {
          kind: 'draft',
          id: selectedId,
          dayId: calendarDays.find((day) => day.slots.some((slot) => slot.id === selectedId))?.id,
        }
      : selectedPost
        ? { kind: 'post', id: selectedPost.post.id, dayId: selectedPost.post.dayId }
        : null;
    dismissedFocusRef.current = { opener: openerRef.current, target };
    openerRef.current = null;
    if (!root || !target) return;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active !== root && active.isConnected) return;
      resolveDismissedFocus()?.focus();
    });
  }, [calendarDays, resolveDismissedFocus, selectedId, selectedPost]);

  // A selection that names a draft the hydrated Calendar does not hold (a chat card's "Open in
  // Calendar", a `?draftId=` link) is shown as MissingDraftPanel. It used to be dropped
  // silently, so the click did nothing.
  const [missingDraftId, setMissingDraftId] = React.useState<string | null>(null);
  const dismissedMissingIdsRef = React.useRef(new Set<string>());
  const closePreview = React.useCallback(() => {
    returnFocusToSelection();
    setSelectedPost(null);
    setMissingDraftId((current) => {
      if (current) dismissedMissingIdsRef.current.add(current);
      return null;
    });
    clearAll();
  }, [clearAll, returnFocusToSelection]);
  const handleCollapsePreview = React.useCallback(() => {
    returnFocusToSelection();
    collapsePreview();
  }, [collapsePreview, returnFocusToSelection]);
  const resolveSheetFinalFocus = React.useCallback(
    () => resolveDismissedFocus() ?? true,
    [resolveDismissedFocus],
  );
  const previewTitleRef = React.useRef<HTMLHeadingElement>(null);
  const handlePlannerKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape' && isPlannerKeyEvent(event)) {
        returnFocusToSelection();
        setSelectedPost(null);
      }
      // Tab from the open draft goes into its preview. Focus stays on the draft so the arrows
      // browse drafts, and without this the rest of the grid and the dock (75 stops in a busy
      // week) stood between a keyboard user and the panel. Escape still returns to the draft.
      const plainTab =
        event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
      // The draft element itself: a control nested in it (the list row's checkbox) keeps its turn.
      const fromDraft =
        event.target instanceof Element ? event.target.getAttribute('data-draft-id') : null;
      const title = previewTitleRef.current;
      if (
        plainTab &&
        selectedId &&
        fromDraft === selectedId &&
        title &&
        title.getClientRects().length > 0
      ) {
        event.preventDefault();
        title.focus();
        return;
      }
      handleKeyDown(event);
    },
    [handleKeyDown, returnFocusToSelection, selectedId],
  );

  const resolvedTrends = React.useMemo(() => {
    const merged = [
      ...trends,
      ...trendTypes.flatMap((trendType) => trendType.groups.flatMap((group) => group.trends)),
    ];

    const deduped = new Map<string, Trend>();
    merged.forEach((item) => {
      if (!deduped.has(item.id)) {
        deduped.set(item.id, item);
      }
    });

    return Array.from(deduped.values());
  }, [trendTypes, trends]);

  const [trendsDrawerOpen, setTrendsDrawerOpen] = React.useState(false);

  // The URL seeds the view mode once, on mount. Guarded by a ref rather than an empty
  // dependency array with a lint suppression, so the effect states its real dependencies.
  const hasSeededViewFromUrlRef = React.useRef(false);
  React.useEffect(() => {
    if (hasSeededViewFromUrlRef.current) return;
    hasSeededViewFromUrlRef.current = true;
    if (initialView) setViewMode(initialView);
  }, [initialView, setViewMode]);

  // …and from then on the store is the sole writer and the URL is a projection of it. The
  // first run is skipped because the store's value CAME from the URL; echoing it back would
  // overwrite a param the user may still be arriving with.
  const hasProjectedViewToUrlRef = React.useRef(false);
  React.useEffect(() => {
    if (!hasProjectedViewToUrlRef.current) {
      hasProjectedViewToUrlRef.current = true;
      return;
    }
    writePlannerUrlState({ view: viewMode });
  }, [viewMode]);

  // The two views the user is not looking at, fetched while the tab is idle: a view switch
  // then has no network cost at all.
  React.useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const idleHandle = window.requestIdleCallback(warmPlannerViewChunks);
      return () => window.cancelIdleCallback(idleHandle);
    }
    const timer = window.setTimeout(warmPlannerViewChunks, 2_000);
    return () => window.clearTimeout(timer);
  }, []);

  const weekStartId = formatDayId(weekStart);

  // The account the switcher settled on — not the brand's default. A draft the planner writes
  // must be stamped with the account it will actually publish to.
  const selectedAccountIds = useCalendarStore(
    useShallow((state) => state.accountContext.accountIds),
  );
  // Until the switcher seeds, the server's defaults — which name an account only where the brand
  // has exactly one that can take the post. Every draft this planner writes is stamped from here.
  const draftAccountIds =
    Object.keys(selectedAccountIds).length > 0 ? selectedAccountIds : platformAccountIds;

  const { show } = useToast();
  // Every delete lands in Trash: say so and offer the way back. Undo restores the rows exactly
  // and refetches, which puts their cards back where they were.
  const refetchAfterRestoreRef = React.useRef<() => Promise<void>>(async () => undefined);
  const announceTrashed = React.useCallback(
    (backendIds: string[]) => {
      if (!brandProfileId || backendIds.length === 0) return;
      show({
        title: uiText('draftsTrash.movedToTrash', { count: backendIds.length }),
        description: uiText('draftsTrash.movedToTrashDescription', { days: 30 }),
        variant: 'info',
        durationMs: 10_000,
        action: {
          label: uiText('draftsTrash.undo'),
          onClick: () => {
            void restoreDrafts(brandProfileId, backendIds)
              .then(() => refetchAfterRestoreRef.current())
              .catch(() => show({ title: uiText('draftsTrash.restoreError'), variant: 'error' }));
          },
        },
      });
    },
    [brandProfileId, show, uiText],
  );
  const {
    refetch: refetchCalendarDrafts,
    isHydrated: isCalendarHydrated,
    draftsLoadError,
  } = useCalendarDraftPersistence({
    onDraftsTrashed: announceTrashed,
    brandProfileId,
    calendarDays,
    setCalendarDays,
    updateDraftById,
    platformAccountIds: draftAccountIds,
    timeZone: brandTimeZone,
  });

  refetchAfterRestoreRef.current = refetchCalendarDrafts;

  // A failed drafts load is a banner with Retry, never a silently empty calendar. The drafts
  // already on screen stay; the hook clears the error on the next good load.
  const [isRetryingDrafts, setIsRetryingDrafts] = React.useState(false);
  const retryDraftsLoad = React.useCallback(async () => {
    setIsRetryingDrafts(true);
    try {
      await refetchCalendarDrafts();
    } catch {
      // The hook recorded and logged the failure; the banner stays up with Retry.
    } finally {
      setIsRetryingDrafts(false);
    }
  }, [refetchCalendarDrafts]);

  refetchAfterRestoreRef.current = refetchCalendarDrafts;

  // Server-authoritative freshness: subscribe to Realtime draft writes for this
  // brand so out-of-band agent drafts (chat tools, Stage-2 blueprint worker) hit
  // the planner instantly via the same nonce-refetch path below.
  useCalendarRealtimeSync({ brandProfileId });

  // Reconcile against the backend when agent-side work completes (bulk run done,
  // single draft ready) so en-masse generated drafts appear without a manual reload.
  const calendarRefetchNonce = useCalendarStore((state) => state.calendarRefetchNonce);
  React.useEffect(() => {
    if (calendarRefetchNonce === 0) return;
    // Debounce so a burst of completions (a bulk run's per-item signals) coalesces
    // into a single reconcile.
    //
    // Short on purpose. The loudest producer of this nonce is useCalendarRealtimeSync,
    // which ALREADY coalesces row events for 400ms before bumping it — so a full 600ms
    // here stacked on top and every realtime change waited a guaranteed second before a
    // request was even issued, which is most of "post details don't refresh quickly".
    // Same-tick bumps from the direct callers (bulk run, pipeline card) still collapse.
    const timer = setTimeout(() => {
      void refetchCalendarDrafts().catch(() => {
        // The hook recorded and logged the failure, which raises the banner; the drafts on
        // screen stay usable.
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [calendarRefetchNonce, refetchCalendarDrafts]);

  React.useEffect(() => {
    setPersistedWeekStartId(weekStartId);
  }, [setPersistedWeekStartId, weekStartId]);

  // Pre-fetch placeholder: seed a week scaffold so the grid paints before the
  // fetch-all refetch hydrates the full loaded-day set. Once drafts load (or for a
  // brand with none, the visible-month scaffold), this no longer fires.
  React.useEffect(() => {
    if (calendarDays.length > 0) return;
    setCalendarDays(initialDays.length > 0 ? initialDays : buildWeekDays(weekStart));
  }, [calendarDays.length, initialDays, setCalendarDays, weekStart]);

  // Week navigation is now a pure cursor move over already-loaded data — no per-week
  // fetch or cache swap. The week grid re-slices the loaded set for the new week.
  // Navigating away from a focused day drops the focus: a ring left on an off-screen
  // day would silently redirect the next toolbar "+" somewhere the user can't see.
  const handleWeekChange = React.useCallback(
    (date: Date) => {
      const nextWeekStart = startOfWeek(date);
      if (formatDayId(nextWeekStart) === weekStartId) return;
      clearAll();
      setFocusedDayId(null);
      setWeekStart(nextWeekStart);
    },
    [clearAll, setFocusedDayId, weekStartId],
  );

  const handleViewModeChange = React.useCallback(
    (mode: 'week' | 'month' | 'list') => {
      setFocusedDayId(null);
      setViewMode(mode);
    },
    [setFocusedDayId, setViewMode],
  );

  const handlePreviousWeek = React.useCallback(() => {
    const previous = new Date(weekStart);
    previous.setDate(weekStart.getDate() - 7);
    handleWeekChange(previous);
  }, [handleWeekChange, weekStart]);

  const handleNextWeek = React.useCallback(() => {
    const next = new Date(weekStart);
    next.setDate(weekStart.getDate() + 7);
    handleWeekChange(next);
  }, [handleWeekChange, weekStart]);

  const handleToday = React.useCallback(() => {
    const todayId =
      plannerDayIdInZone(new Date().toISOString(), brandTimeZone) ?? formatDayId(new Date());
    const today = new Date(`${todayId}T12:00:00`);
    clearAll();
    setWeekStart(startOfWeek(today));
    setFocusedDayId(todayId);
  }, [brandTimeZone, clearAll, setFocusedDayId, setWeekStart]);

  const handleMonthToday = React.useCallback(() => {
    const todayId =
      plannerDayIdInZone(new Date().toISOString(), brandTimeZone) ?? formatDayId(new Date());
    clearAll();
    setMonthAnchorDate(new Date(`${todayId}T12:00:00`));
    setFocusedDayId(todayId);
  }, [brandTimeZone, clearAll, setFocusedDayId, setMonthAnchorDate]);

  const handlePreviousMonth = React.useCallback(() => {
    const prev = new Date(monthAnchorDate);
    prev.setDate(1);
    prev.setMonth(prev.getMonth() - 1);
    setFocusedDayId(null);
    setMonthAnchorDate(prev);
  }, [monthAnchorDate, setFocusedDayId]);

  const handleNextMonth = React.useCallback(() => {
    const next = new Date(monthAnchorDate);
    next.setDate(1);
    next.setMonth(next.getMonth() + 1);
    setFocusedDayId(null);
    setMonthAnchorDate(next);
  }, [monthAnchorDate, setFocusedDayId]);

  const drafts = React.useMemo(() => calendarDays.flatMap((day) => day.slots), [calendarDays]);
  // Until the brand's first drafts read lands the grid holds only the week scaffold: the view's
  // skeleton stands in for an empty month (PlannerDraftsGate.tsx).
  const waitingForDrafts = waitsForFirstDrafts({
    brandProfileId,
    isHydrated: isCalendarHydrated,
    draftCount: drafts.length,
  });
  // The view's chunk loads alongside the drafts, not after them.
  React.useEffect(() => {
    if (!waitingForDrafts) return;
    if (viewMode === 'month') void import('./OrganicMonthlyCalendar');
    if (viewMode === 'list') void import('./OrganicListView');
  }, [waitingForDrafts, viewMode]);

  // Two calendar lenses, both applied on the way to the SCREEN and never to `days`:
  //   "Planned" — when off, hide bulk-plan drafts from the week/month grids (the list view
  //               still shows them, tagged). Default on.
  //   "Clear view" — hide everything. It used to empty `days[].slots`, which reset the
  //               workflow rail and the planning banner and read as total loss of work.
  // `drafts` below stays derived from the unfiltered set, which is what keeps the rail,
  // the banner and the toolbar's counts honest while a lens is on.
  const showPlanned = useCalendarStore((state) => state.showPlanned);
  const gridDays = React.useMemo(() => {
    const localTitle = placeholderTitler({
      newPost: uiText('newPost'),
      newPlatformPost: (platform) => uiText('newPlatformPost', { platform }),
    });
    // A default title reads in the viewer's language and for the post's platforms now, in
    // whatever language it was created; a title someone typed is shown as typed.
    const titleOf = (draft: OrganicCalendarDraft) => {
      const kind = defaultDraftTitleKind(draft.title);
      if (kind === 'idea') return uiText('contentIdea');
      if (kind === 'post') return localTitle({ ...draft, title: uiText('newPost') });
      return draft.title;
    };
    const localizedDays = destinationDays.map((day) =>
      localizeCalendarDay(day, uiLocale, uiText('unscheduled_42eee02'), titleOf),
    );
    if (isViewCleared) return localizedDays.map((day) => ({ ...day, slots: [] }));
    if (showPlanned) return localizedDays;
    return localizedDays.map((day) => ({
      ...day,
      slots: day.slots.filter((slot) => !slot.contentPlanId),
    }));
  }, [destinationDays, isViewCleared, showPlanned, uiLocale, uiText]);
  // A published draft and its platform post are one post on the grid, counted once.
  const gridPostedContent = React.useMemo(
    () => postsNotOnCalendar(postedContent, gridDays),
    [postedContent, gridDays],
  );

  // Week VIEW MODEL: exactly the 7 days of the current week, sliced from the full
  // loaded set (synthesizing any missing day) so the grid stays 7 columns wide.
  const visibleWeekDays = React.useMemo(
    () => sliceWeekDays(gridDays, weekStart, uiLocale),
    [gridDays, weekStart, uiLocale],
  );

  // "Generate plan" first asks which week and which connected accounts, then hands the agent
  // an editable chat brief. The week opens on what the user is looking at, never one already over.
  const [planDialogOpen, setPlanDialogOpen] = React.useState(false);
  const planAnchorDayId = planAnchorDay({
    focusedDayId,
    viewMode,
    weekStartId,
    monthFirstDayId: formatDayId(
      new Date(monthAnchorDate.getFullYear(), monthAnchorDate.getMonth(), 1),
    ),
  });
  const planPlaceholders = React.useMemo(() => planPlaceholdersFrom(calendarDays), [calendarDays]);
  const handleGeneratePlan = React.useCallback(() => setPlanDialogOpen(true), []);

  // List VIEW MODEL: the loaded set narrowed to the custom timeframe (null = all).
  // Undated drafts (the "unscheduled" sentinel) bypass the date filter so they are
  // always reachable — they are exactly the drafts that were previously invisible.
  const listDays = React.useMemo(() => {
    const scheduled = gridDays.filter((day) => day.id !== UNSCHEDULED_DAY_ID);
    const unscheduled = gridDays.filter((day) => day.id === UNSCHEDULED_DAY_ID);
    const filtered = dateRange
      ? scheduled.filter((day) => day.id >= dateRange.from && day.id <= dateRange.to)
      : scheduled;
    return [...filtered, ...unscheduled];
  }, [gridDays, dateRange]);

  // Every day id the user can currently see, per view. Used to decide whether
  // "today" is a sensible landing spot for a context-free create.
  const visibleDayIds = React.useMemo(() => {
    if (viewMode === 'week') return visibleWeekDays.map((day) => day.id);
    if (viewMode === 'list') {
      return listDays.filter((day) => day.id !== UNSCHEDULED_DAY_ID).map((day) => day.id);
    }
    const monthStart = new Date(monthAnchorDate.getFullYear(), monthAnchorDate.getMonth(), 1);
    const monthEnd = new Date(monthAnchorDate.getFullYear(), monthAnchorDate.getMonth() + 1, 0);
    return buildDayRange(monthStart, monthEnd).map((day) => day.id);
  }, [viewMode, visibleWeekDays, listDays, monthAnchorDate]);

  // Where a "+" with no day of its own lands (the toolbar button, the right-click
  // "New post"): the day the user last clicked, else today when it is on screen,
  // else the first visible day. Never `calendarDays[0]`, which is the top of the
  // loaded week regardless of what the user is looking at.
  // Resolved when the "+" is pressed, not closed over: the create handlers reach every
  // memoised cell as onCreatePost, so depending on the focused day re-rendered the whole
  // grid on each day click.
  const visibleDayIdsRef = React.useRef(visibleDayIds);
  React.useEffect(() => {
    visibleDayIdsRef.current = visibleDayIds;
  }, [visibleDayIds]);
  const resolveDefaultCreateDayId = React.useCallback(() => {
    const focusedDayId = useCalendarStore.getState().focusedDayId;
    if (focusedDayId) return focusedDayId;
    const todayId = formatDayId(new Date());
    const visible = visibleDayIdsRef.current;
    if (visible.includes(todayId)) return todayId;
    return visible[0] ?? todayId;
  }, []);

  const selectedDraft = React.useMemo(() => {
    if (!selectedId) return null;
    return (
      reconciledCards.get(selectedId) ?? drafts.find((draft) => draft.id === selectedId) ?? null
    );
  }, [drafts, selectedId, reconciledCards]);

  // The panel's mount is driven by selection INTENT, not by the resolved draft
  // object. `drafts` is rebuilt from scratch on every autosave/refetch/realtime
  // reconcile (useCalendarDraftPersistence.refetch → setCalendarDays), so
  // `selectedDraft` can transiently resolve to null for a still-valid selection
  // while ids are reconciled — gating the panel on it alone made the post-info
  // panel silently blank until a reload. Gate on `selectedId` and bridge the
  // transient gap with the last-resolved draft so the panel never blanks and
  // re-renders with fresh content the moment the draft resolves again.
  const previewPost = selectedId ? null : selectedPost;
  const selectedPostId = previewPost?.post.id ?? null;
  const selectedPostMetricsHref = previewPost?.metricsHref;
  // Stable for the memoised PostedContentPreview: an inline arrow re-rendered it every commit.
  const handleViewSelectedPostMetrics = React.useCallback(() => {
    if (selectedPostMetricsHref) router.push(selectedPostMetricsHref);
  }, [router, selectedPostMetricsHref]);
  const handlePublishedPostDeleted = React.useCallback(() => {
    closePreview();
    // The server sent the post's draft back to `draft`.
    void refetchCalendarDrafts();
  }, [closePreview, refetchCalendarDrafts]);
  const { deletePost: deletePublishedPost, deletingId: deletingPublishedPostId } =
    useDeletePublishedPost(handlePublishedPostDeleted);
  const deletablePost =
    previewPost && canDeletePublishedPost(previewPost.post) ? previewPost.post : null;
  const handleDeleteSelectedPost = React.useCallback(() => {
    if (deletablePost) void deletePublishedPost(deletablePost);
  }, [deletablePost, deletePublishedPost]);
  const hasSelection = Boolean(selectedId || previewPost || missingDraftId);
  // Selection keeps the workflow rail on the "review" stage; only an expanded
  // preview claims layout width.
  const isPreviewOpen = hasSelection && !isPreviewCollapsed;

  const lastResolvedDraftRef = React.useRef<OrganicCalendarDraft | null>(null);
  if (!selectedId) {
    lastResolvedDraftRef.current = null;
  } else if (selectedDraft) {
    lastResolvedDraftRef.current = selectedDraft;
  }
  const previewDraft =
    selectedDraft ??
    (selectedId && lastResolvedDraftRef.current?.id === selectedId
      ? lastResolvedDraftRef.current
      : null);

  React.useEffect(() => {
    if (selectedId) setSelectedPost(null);
  }, [selectedId]);

  const allDraftIds = React.useMemo(() => new Set(drafts.map((draft) => draft.id)), [drafts]);
  React.useEffect(() => {
    if (selectedPost || (selectedId && allDraftIds.has(selectedId))) setMissingDraftId(null);
  }, [allDraftIds, selectedId, selectedPost]);

  // Unified selection sync: prune stale selections and restore preferred
  // draft in a single pass to avoid cascading renders.
  React.useEffect(() => {
    // Prune multi-selection IDs that no longer exist
    const nextSelectedIds = selectedIds.filter((id) => allDraftIds.has(id));
    if (nextSelectedIds.length !== selectedIds.length) {
      setSelectedDraftIds(nextSelectedIds);
    }

    // Resolve the active single-selection draft
    const lastDraftKey = brandProfileId ? brandStorageKeyAiStudioLastDraft(brandProfileId) : null;

    if (selectedId && !allDraftIds.has(selectedId)) {
      // Before the fetch-all finishes, allDraftIds is incomplete — a draft we are
      // returning to from AI Studio (or about to restore) may simply not be loaded
      // yet. Don't prune the selection until hydration is authoritative, or the
      // back-nav transiently loses the draft being edited.
      if (!isCalendarHydrated) return;
      // The same post under a new id (removing the card's own platform hands the card to
      // another member row), or a chat card / link naming the row: follow the row. Gone:
      // say so instead of selecting nothing, or some other draft.
      const resolved = resolveDraftSelection({
        requestedId: selectedId,
        drafts,
        lastRowId: lastResolvedDraftRef.current?.backendDraftId,
      });
      if (resolved.kind === 'select') {
        if (editingDraftId === selectedId) beginEditingDraft(resolved.draftId);
        else setSelectedDraftId(resolved.draftId);
        return;
      }
      if (!dismissedMissingIdsRef.current.has(selectedId)) setMissingDraftId(selectedId);
      setSelectedDraftId(null);
      return;
    }

    // No current selection -- try to restore from initial prop / localStorage,
    // unless the user just dismissed that very draft from the preview panel, or the panel
    // is saying the requested one is gone.
    if (!selectedId && !selectedPost && !missingDraftId && typeof window !== 'undefined') {
      const preferredDraftId =
        initialSelectedDraftId ??
        (lastDraftKey ? getLocalStorageJSON<string | null>(lastDraftKey, null) : null);
      if (
        preferredDraftId &&
        allDraftIds.has(preferredDraftId) &&
        !isAutoSelectSuppressed(preferredDraftId)
      ) {
        setSelectedDraftId(preferredDraftId);
      }
    }
  }, [
    allDraftIds,
    beginEditingDraft,
    brandProfileId,
    drafts,
    editingDraftId,
    initialSelectedDraftId,
    isAutoSelectSuppressed,
    isCalendarHydrated,
    missingDraftId,
    selectedId,
    selectedPost,
    selectedIds,
    setSelectedDraftId,
    setSelectedDraftIds,
  ]);

  // "View draft" deep-link (agent JobGrid → router.push('?tab=planner&draftId=…'))
  // landing on an ALREADY-mounted planner: initialSelectedDraftId is captured at
  // mount and the reconciliation effect above only restores a selection when there
  // is none, so a draftId query-param change on a live planner would otherwise be
  // ignored. Watch the param directly and re-select once the target draft is loaded.
  const searchParams = useSearchParams();
  const searchDraftId = searchParams?.get('draftId') ?? null;
  // The param outlives the panel: closing or collapsing the preview must not be
  // undone on the very next render by this watcher re-selecting the same draft.
  React.useEffect(() => {
    if (!searchDraftId || searchDraftId === selectedId) return;
    if (!isCalendarHydrated || isAutoSelectSuppressed(searchDraftId)) return;
    const resolved = resolveDraftSelection({ requestedId: searchDraftId, drafts });
    if (resolved.kind === 'select') {
      if (resolved.draftId !== selectedId) setSelectedDraftId(resolved.draftId);
      return;
    }
    if (!dismissedMissingIdsRef.current.has(searchDraftId)) setMissingDraftId(searchDraftId);
  }, [
    searchDraftId,
    selectedId,
    isCalendarHydrated,
    drafts,
    isAutoSelectSuppressed,
    setSelectedDraftId,
  ]);

  // `?draftId=…&edit=1` opens the draft IN edit mode. Plain `?draftId=` stays
  // select-only on purpose — collapsing a deep-linked preview must stay collapsed.
  // The `editingDraftId !== searchDraftId` guard keeps this one-shot, so leaving edit
  // mode with the param still in the URL does not re-enter it on the next render.
  const searchWantsEdit = searchParams?.get('edit') === '1';
  React.useEffect(() => {
    if (!searchWantsEdit || !searchDraftId) return;
    if (!isCalendarHydrated || !allDraftIds.has(searchDraftId)) return;
    if (isAutoSelectSuppressed(searchDraftId)) return;
    if (editingDraftId === searchDraftId) return;
    beginEditingDraft(searchDraftId);
  }, [
    searchWantsEdit,
    searchDraftId,
    isCalendarHydrated,
    allDraftIds,
    isAutoSelectSuppressed,
    editingDraftId,
    beginEditingDraft,
  ]);

  // An edit intent raised while the panel is collapsed has to re-open it, or Edit
  // reads as another dead button. No loop: collapsing nulls the intent.
  React.useEffect(() => {
    if (!editingDraftId || !isPreviewCollapsed) return;
    expandPreview();
  }, [editingDraftId, isPreviewCollapsed, expandPreview]);

  const { reschedule, rescheduleMany } = useRescheduleDraft();

  const chatTarget = useCreativeWorkspace()?.chatTarget;
  const { activeDragDraft, handleDragCancel, handleDragStart, handleDragEnd, handleNativeDrop } =
    useCalendarDnD(
      calendarDays,
      drafts,
      draftAccountIds,
      selectedIds,
      { reschedule, rescheduleMany },
      chatTarget,
    );

  const { gridStatus, handleRegenerate, handleClearFailure } = useDraftGeneration({
    brandProfileId,
    drafts,
  });

  const {
    refresh: refreshTrends,
    isFetching: isFetchingTrends,
    error: trendsRefreshError,
    waitingForBrandReport,
  } = useBrandInsightsRefresh(brandProfileId ?? '', { autoStartFirstRun: trendsReportMissing });

  // Rows represent either a creation channel or a platform with content worth viewing.
  // Unsupported empty platforms stay out of the matrix so the week remains scan-friendly.
  const plannerPlatforms = React.useMemo(
    () => buildPlannerPlatforms(activePlatforms, destinationDays, postedContent),
    [activePlatforms, destinationDays, postedContent],
  );

  const schedulableChannels = React.useMemo(
    () => plannerPlatforms.filter((platform) => platform.canCreate).length,
    [plannerPlatforms],
  );

  const weekTitle = React.useMemo(
    () => formatWeekHeading(weekStart, uiLocale),
    [weekStart, uiLocale],
  );
  // The zone every scheduled time in this planner is expressed in. The app displayed it
  // nowhere, which left every "9:00 AM" ambiguous to anyone not in the brand's zone. It is the
  // brand's zone, like the cards: naming the browser's put a header and its times in two zones.
  const plannerTimeZone = React.useMemo(
    () => resolvePlannerTimeZone(brandTimeZone),
    [brandTimeZone],
  );
  // The zone links to where it is changed: the planner is where a client notices it is wrong.
  const weekSubtitle = React.useMemo(
    () =>
      uiText.rich('plannerWeekSubtitle', {
        range: formatWeekRange(weekStart, uiLocale),
        channels: schedulableChannels,
        timezone: timezoneLabel(plannerTimeZone, uiLocale),
        zone: (chunks) => (
          <Link
            href="/settings/general"
            title={uiText('plannerTimezoneChange')}
            className="underline decoration-dotted underline-offset-2 hover:text-foreground"
          >
            {chunks}
          </Link>
        ),
      }),
    [plannerTimeZone, schedulableChannels, weekStart, uiText, uiLocale],
  );

  const createQuickDraft = React.useCallback(
    (context?: {
      dayId?: string;
      platform?: PlannerPlatformKey;
      status?: 'draft' | 'scheduled' | 'placeholder';
      trendId?: string;
      mode?: CreatePostMode;
      format?: CreatePostFormat;
    }) => {
      const selectedPlatform =
        (isPostPlatform(context?.platform) && context?.platform) ||
        firstConnectedPlatform(publishAccounts) ||
        activePlatforms.find(isPostPlatform) ||
        'instagram';

      // The month grid renders every day of the visible month, but `calendarDays`
      // only holds the loaded week scaffold plus days that already carry drafts. A
      // "+" on any other cell must still create there, so derive the day from its id
      // rather than bailing — `addDraft` materializes it in the store the same way.
      const targetDayId = context?.dayId ?? resolveDefaultCreateDayId();
      // Read from the store, not closed over, for the same reason as the default day: every
      // draft edit would otherwise hand every memoised cell a new onCreatePost.
      const targetDay =
        useCalendarStore.getState().days.find((day) => day.id === targetDayId) ??
        makeCalendarDay(targetDayId);
      const isManual = context?.mode === 'manual';
      const status = context?.status ?? 'draft';
      const trendTag = context?.trendId;
      const targetAccountId = draftAccountIds[selectedPlatform as OrganicPlatformKey];

      const draftId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `draft-${crypto.randomUUID()}`
          : `draft-${Date.now()}`;

      const nextDraft: OrganicCalendarDraft = {
        id: draftId,
        clientKey: draftId,
        title:
          status === 'placeholder'
            ? uiText('contentIdea')
            : uiText('newPlatformPost', { platform: PUBLISH_PLATFORM_LABELS[selectedPlatform] }),
        summary: '',
        timeLabel: targetDay.suggestedTimes[0] ?? '9:00 AM',
        dateLabel: `${targetDay.label}, ${targetDay.dateLabel}`,
        status,
        platforms: [selectedPlatform],
        format: context?.format ?? 'Post',
        objective: isManual ? 'Manual' : 'Draft',
        origin: isManual ? 'manual' : undefined,
        untouchedQuickDraft: isManual && status === 'draft' ? true : undefined,
        creativeIdea: '',
        captionPreview: '',
        tags: [],
        // No media exists yet for a freshly-created quick draft. Media presence
        // is derived downstream from real publishingAssets / mediaStatus, so this
        // must start at 0 rather than seeding a fake "has media" count.
        mediaCount: 0,
        seedTrendId: status === 'placeholder' ? trendTag : undefined,
        targetAccountId,
      };

      addDraft(targetDay.id, nextDraft);
      handleSelect(draftId, false);
      return draftId;
    },
    [
      activePlatforms,
      addDraft,
      draftAccountIds,
      handleSelect,
      publishAccounts,
      resolveDefaultCreateDayId,
      uiText,
    ],
  );

  // "Create with AI" composer (direction + tagged creatives + trends → durable job).
  const [aiComposer, setAiComposer] = React.useState<{
    platform: OrganicPlatformKey;
    scheduledAt: string;
    seedTrendIds?: string[];
  } | null>(null);

  const handleGoDraft = React.useCallback(
    (context?: {
      dayId?: string;
      platform?: PlannerPlatformKey;
      trendId?: string;
      status?: 'draft' | 'scheduled' | 'placeholder';
      mode?: CreatePostMode;
      format?: CreatePostFormat;
    }) => {
      const mode = context?.mode ?? 'ai';
      // AI mode opens the composer and tasks a durable single-post agent; manual
      // mode seeds an editable draft from scratch.
      if (mode === 'ai') {
        const platform =
          (isPostPlatform(context?.platform) && context?.platform) ||
          firstConnectedPlatform(publishAccounts) ||
          activePlatforms.find(isPostPlatform) ||
          'instagram';
        // The day's posting time in the BRAND's zone. `${dayId}T12:00Z` read as 7:00 in Bogotá.
        const scheduledAt = nextPostingInstant(
          (context?.dayId ?? resolveDefaultCreateDayId()).slice(0, 10),
          { nowMs: Date.now(), timeZone: plannerTimeZone },
        );
        setAiComposer({
          platform: platform as OrganicPlatformKey,
          scheduledAt,
          ...(context?.trendId && { seedTrendIds: [context.trendId] }),
        });
        return;
      }
      createQuickDraft({
        dayId: context?.dayId,
        platform: context?.platform,
        status: context?.status ?? 'draft',
        trendId: context?.trendId,
        mode,
        format: context?.format,
      });
    },
    [
      activePlatforms,
      createQuickDraft,
      plannerTimeZone,
      publishAccounts,
      resolveDefaultCreateDayId,
    ],
  );

  // Month and list menus name the platform `platformKey`; the create flow calls it `platform`.
  const handleCreatePostFromMenu = React.useCallback(
    ({
      dayId,
      platformKey,
      status,
      mode,
      format,
    }: {
      dayId?: string;
      platformKey?: string;
      status?: 'draft' | 'scheduled' | 'placeholder';
      mode?: CreatePostMode;
      format?: CreatePostFormat;
    }) =>
      handleGoDraft({
        dayId,
        platform: platformKey as PlannerPlatformKey | undefined,
        status,
        mode,
        format,
      }),
    [handleGoDraft],
  );
  const handleDeleteDraftRequest = React.useCallback(
    (id: string) => requestDraftDeletion([id], bulkDeleteDrafts),
    [bulkDeleteDrafts, requestDraftDeletion],
  );

  // One-click "Generate from this trend": open the composer pre-seeded with the
  // trend tagged, on the trend's best schedulable platform.
  const handleGenerateFromTrend = React.useCallback(
    (trend: Trend) => {
      const platform =
        trend.platforms.find((p) => activePlatforms.includes(p)) ?? activePlatforms[0];
      setTrendsDrawerOpen(false);
      handleGoDraft({ platform, trendId: trend.id });
    },
    [activePlatforms, handleGoDraft],
  );

  // Apply a dashboard deep link (/organic?composeTrendId=…) on mount (once):
  // open the composer seeded with that trend, mirroring the initialView pattern.
  const appliedComposeTrendRef = React.useRef(false);
  React.useEffect(() => {
    if (!initialComposeTrendId || appliedComposeTrendRef.current) return;
    appliedComposeTrendRef.current = true;
    const trend = resolvedTrends.find((t) => t.id === initialComposeTrendId);
    if (trend) {
      handleGenerateFromTrend(trend);
      return;
    }
    // The composer submits seeded ids from state, so the handoff works even when
    // the trend row isn't in the planner's projection (its chip just won't render).
    handleGoDraft({
      platform: initialComposePlatform ?? undefined,
      trendId: initialComposeTrendId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useAiStudioApplyOnReturn({
    brandProfileId,
    updateDraftById,
    setSelectedDraftId,
    isCalendarHydrated,
  });

  // Every creative action on a draft (open in the studio, enrich, generate media) asks the
  // Organic chat for a Canvas proposal about that draft; nothing generates from here.
  const { requestCreativeFor } = useCreativeHandoff({ brandName });

  // The handoff context's value: every draft card reads it, so it must not change per edit.
  const handleRequestDraftCreative = React.useCallback(
    (draftId: string) => {
      const found = findLoadedDraft(draftId);
      if (found) requestCreativeFor([found]);
    },
    [requestCreativeFor],
  );

  const { unschedule } = useUnscheduleDraft();
  const { approveAndSchedule } = useApproveScheduleDraft();

  const handleBulkApprove = React.useCallback(() => {
    // Only schedule drafts that meet the bare minimum (caption + media); leave the
    // rest as drafts so the readiness gate can't be bypassed in bulk. Persistence
    // must go through the backend approve→schedule chain — a local status flip
    // never reaches the DB row, so the scheduled-publish poller would never see it.
    const selected = selectedIds
      .map((id) => drafts.find((draft) => draft.id === id))
      .filter((draft): draft is OrganicCalendarDraft => !!draft);
    const ready = selected.filter((draft) => evaluateDraftReadiness(draft).ready);
    void (async () => {
      let approved = 0;
      for (const draft of ready) {
        // Silence the per-draft toast; one summary toast reports the whole batch.
        if (await approveAndSchedule(draft, { silent: true })) approved += 1;
      }
      const skipped = selected.length - approved;
      show({
        title: uiText('bulk_approve_complete_fc9e018'),
        description: uiText('approveSummary', { approved: approved, skipped: skipped }),
        variant: approved > 0 ? 'success' : 'info',
      });
    })();
    clearAll();
  }, [selectedIds, drafts, approveAndSchedule, clearAll, show, uiText]);

  const handleBulkDelete = React.useCallback(() => {
    requestDraftDeletion(selectedIds, (ids) => {
      bulkDeleteDrafts(ids);
      clearAll();
    });
  }, [bulkDeleteDrafts, selectedIds, clearAll, requestDraftDeletion]);

  const handleBulkMove = React.useCallback(
    (dayId: string) => {
      // The day comes from BulkActionToolbar's date picker; the reschedule hook moves
      // the whole selection optimistically and persists each backend-backed draft.
      void rescheduleMany(selectedIds, dayId);
      clearAll();
    },
    [rescheduleMany, selectedIds, clearAll],
  );

  // The render inbox claims a reel whose composition already exists; it generates nothing.
  const { stitchDraftReel, stitchingDraftIds } = useGenerateDraftMedia();

  const handleStitchDraft = React.useCallback(
    (draftId: string) => {
      const draft = findLoadedDraft(draftId);
      const reel = draft?.mediaSuggestion?.reel;
      if (!brandProfileId || !draft?.backendDraftId || !reel?.composition) return;
      const sceneDuration =
        reel.scenes?.reduce(
          (total, scene) => total + (typeof scene.durationSec === 'number' ? scene.durationSec : 0),
          0,
        ) ?? 0;
      void stitchDraftReel(brandProfileId, {
        feId: draft.id,
        backendDraftId: draft.backendDraftId,
        durationSec:
          typeof reel.durationSec === 'number' && reel.durationSec > 0
            ? reel.durationSec
            : sceneDuration,
      });
    },
    [brandProfileId, stitchDraftReel],
  );

  // Bulk "Generate media" asks for ONE Canvas proposal covering the selected drafts that
  // still have no media of their own (not ready, not user-supplied).
  const creativeTargets = React.useMemo(() => {
    const selected = new Set(selectedIds);
    return drafts.filter((d) => {
      if (!selected.has(d.id) || !d.backendDraftId) return false;
      const ms = d.mediaSuggestion?.mediaStatus;
      return !ms || ms === 'pending' || ms === 'generating';
    });
  }, [drafts, selectedIds]);

  const handleBulkRequestCreative = React.useCallback(() => {
    if (creativeTargets.length === 0) return;
    requestCreativeFor(creativeTargets);
    clearAll();
  }, [clearAll, creativeTargets, requestCreativeFor]);

  // Bulk "Attach creative…" — open a library picker once, apply the selection to
  // all selected drafts. The picker's onAttach gives us a resolved PublishingAsset[]
  // that we spread onto every target draft.
  const [attachPickerOpen, setAttachPickerOpen] = React.useState(false);

  const attachTargetDraftIds = React.useMemo(() => {
    return selectedIds.filter((id) => drafts.some((d) => d.id === id && Boolean(d.backendDraftId)));
  }, [drafts, selectedIds]);

  // Selecting drafts is the intent behind bulk attach: warm the picker before the dialog opens.
  const hasAttachTargets = attachTargetDraftIds.length > 0;
  React.useEffect(() => {
    if (hasAttachTargets) void loadCreativesPicker().catch(() => {});
  }, [hasAttachTargets]);

  const attachCreative = useAttachCreative();
  // One pick is shaped once for every target, so only a format they all share can steer it.
  const attachTargetFormat = React.useMemo(() => {
    const targets = drafts.filter((draft) => attachTargetDraftIds.includes(draft.id));
    const formats = new Set(targets.map((draft) => matchPublishFormat(draft.format)));
    return formats.size === 1 ? targets[0]?.format : undefined;
  }, [attachTargetDraftIds, drafts]);

  const handlePickerAttach = React.useCallback(
    (publishingAssets: OrganicCalendarDraft['publishingAssets']) => {
      if (!publishingAssets?.length || attachTargetDraftIds.length === 0) return;
      attachCreative(
        drafts.filter((draft) => attachTargetDraftIds.includes(draft.id)),
        publishingAssets,
      );
      setAttachPickerOpen(false);
    },
    [attachCreative, attachTargetDraftIds, drafts],
  );

  const handleBulkAttachCreative = React.useCallback(() => {
    if (attachTargetDraftIds.length === 0 || !brandProfileId) return;
    setAttachPickerOpen(true);
  }, [attachTargetDraftIds, brandProfileId]);

  const isGenerating = gridStatus === 'running';
  const slotProgress = React.useMemo(() => {
    const completed = gridProgress.completed;
    const total = gridProgress.total;
    if (typeof completed !== 'number' || typeof total !== 'number' || total <= 0) {
      return null;
    }
    const failed = typeof gridProgress.failed === 'number' ? Math.max(0, gridProgress.failed) : 0;
    return {
      completed: Math.max(0, Math.min(completed, total)),
      total,
      failed,
    };
  }, [gridProgress.completed, gridProgress.failed, gridProgress.total]);
  // useSyncExternalStore-based, so it does not report `false` on the first client render and
  // then flip. The old useState + effect pair flipped on every desktop load, and the flip
  // used to remount the whole planner through the panel group's `key`.
  const isWidePlanner = useMediaQuery(WIDE_PLANNER_QUERY);
  const [previewPercent] = React.useState(() =>
    Math.min(42, Math.max(24, getLocalStorageJSON(PREVIEW_LAYOUT_KEY, 32))),
  );

  const scheduledCount = React.useMemo(
    () =>
      drafts.filter((draft) => draft.status === 'scheduled' || draft.status === 'published').length,
    [drafts],
  );
  // A blank "New" stub is a slot, not a post: a week of them is still at the plan stage.
  const contentDraftsCount = React.useMemo(
    () => drafts.filter((draft) => draftCopyGap(draft) !== 'blank').length,
    [drafts],
  );
  const plannerStage = resolvePlannerStage({
    draftsCount: contentDraftsCount,
    scheduledCount,
    isGenerating,
    hasSelection,
  });
  // The dock and the rail sentence above the grid read every loaded draft from the brand's
  // today, whatever week is on screen: the queue of what to do next, not a second copy of
  // the grid. One derivation feeds both, so they cannot disagree.
  const brandTodayId =
    plannerDayIdInZone(new Date().toISOString(), brandTimeZone) ?? formatDayId(new Date());
  const plannerDock = React.useMemo(
    () =>
      derivePlannerDock(
        {
          todayId: brandTodayId,
          attentionDays: gridDays,
          allDays: destinationDays,
          postedContent,
          platforms: plannerPlatforms,
        },
        uiText,
      ),
    [brandTodayId, destinationDays, gridDays, plannerPlatforms, postedContent, uiText],
  );
  // Posts that did not go out: one banner per expired connection, a count for the rail (o1, o5).
  const failureSummary = React.useMemo(() => summarizePlannerFailures(drafts), [drafts]);
  const weekFailureSummary = React.useMemo(
    () => summarizePlannerFailures(visibleWeekDays.flatMap((day) => day.slots)),
    [visibleWeekDays],
  );
  const reconnectPlatforms = React.useMemo(
    () => new Set(failureSummary.reconnect.map((entry) => entry.platform)),
    [failureSummary.reconnect],
  );
  const railInsight =
    weekFailureSummary.failed > 0
      ? uiText('plannerRailFailed', { count: weekFailureSummary.failed })
      : weekFailureSummary.decisions > 0
        ? weekFailureSummary.decisionsPlatform
          ? uiText('plannerRailDecisionsOn', {
              count: weekFailureSummary.decisions,
              platform: platformName(weekFailureSummary.decisionsPlatform),
            })
          : uiText('plannerRailDecisions', { count: weekFailureSummary.decisions })
        : plannerDock.insight;

  // Hiding is reversible and the toast is where that promise is kept.
  const handleClearView = React.useCallback(() => {
    clearView();
    show({
      title: uiText('view_cleared_63a914b'),
      description: uiText('posts_are_hidden_from_this_view_nothing_was_d_ac22425'),
      variant: 'info',
      action: { label: uiText('undo_a8283ad'), onClick: restoreView },
    });
  }, [clearView, restoreView, show, uiText]);

  const handlePreviewPercentChange = React.useCallback((percent: number) => {
    setLocalStorageJSON(PREVIEW_LAYOUT_KEY, percent);
  }, []);

  const showMissingDraft = Boolean(missingDraftId) && !previewDraft && !previewPost;
  const previewSaveFailed = useCalendarStore((state) =>
    previewDraft ? state.saveFailedDraftIds.includes(previewDraft.id) : false,
  );
  const retryDraftSaves = useCalendarStore((state) => state.retryDraftSaves);
  // Recreate minted a new row: load it and select it, so the click lands on a real draft.
  const handleMissingDraftRecreated = React.useCallback(
    async (recreatedId: string) => {
      setMissingDraftId((current) => {
        if (current) dismissedMissingIdsRef.current.add(current);
        return null;
      });
      await refetchCalendarDrafts();
      setSelectedDraftId(recreatedId);
      writePlannerUrlState({ tab: 'planner', draftId: recreatedId });
    },
    [refetchCalendarDrafts, setSelectedDraftId],
  );
  // The row exists after all: the Calendar's copy was stale. Reload and try the id again.
  const handleMissingDraftExists = React.useCallback(async () => {
    const id = missingDraftId;
    setMissingDraftId(null);
    await refetchCalendarDrafts();
    if (id) setSelectedDraftId(id);
  }, [missingDraftId, refetchCalendarDrafts, setSelectedDraftId]);
  const handleMissingDraftCreatePost = React.useCallback(() => {
    closePreview();
    handleGoDraft();
  }, [closePreview, handleGoDraft]);

  const previewLabel = previewPost
    ? uiText('published_post_preview_67bae87')
    : uiText('draft_preview_91b829a');
  const previewWhen =
    previewDraft?.dateLabel || (previewPost ? formatPostedWhen(previewPost.post, uiLocale) : '');
  const previewContent = isPreviewOpen ? (
    <>
      {/* A draft names itself in its own identity row (account, format, time, ⋯, close); a
          published post keeps this header. The wide panel's collapse chevron sits absolutely
          over the row's left edge, so both rows keep clear of it. */}
      {!previewDraft && !showMissingDraft && (
        <div
          className={cn(
            'mb-2 flex shrink-0 items-center justify-between gap-2 pb-1.5',
            isWidePlanner && 'pl-7',
          )}
        >
          <h2
            ref={previewTitleRef}
            tabIndex={-1}
            className="min-w-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground focus:outline-none"
          >
            {uiText.rich('sentence_a13669ff55c4', {
              v0: () => (previewWhen ? ` · ${previewWhen}` : ''),
            })}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={uiText('close_preview_7d8ab36')}
            onClick={closePreview}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {previewDraft?.untouchedQuickDraft && (
        <div
          className={cn(
            'mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground',
            isWidePlanner && 'pl-7',
          )}
        >
          {uiText('not_saved_yet_35c5fe4')}
          <Button
            type="button"
            size="xs"
            variant="outline"
            // Keeping a post nobody has written yet keeps it as an idea for that day: an
            // explicit placeholder, saved as such, never a blank "New Instagram post".
            onClick={() =>
              updateDraftById(previewDraft.id, (draft) =>
                isBlankManualDraft(draft)
                  ? {
                      ...draft,
                      untouchedQuickDraft: undefined,
                      status: 'placeholder',
                      title: uiText('contentIdea'),
                    }
                  : { ...draft, untouchedQuickDraft: undefined },
              )
            }
          >
            {uiText('save_post_idea_80dcded')}
          </Button>
        </div>
      )}
      {previewSaveFailed ? (
        <div
          role="alert"
          className="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive"
        >
          <span>{uiText('this_post_failed_to_save_it_isn_t_in_your_cal_f3a4af9')}</span>
          <Button type="button" size="xs" variant="outline" onClick={retryDraftSaves}>
            {uiText('recreate_draft_96eb4ef')}
          </Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-hidden rounded-md border border-border/45 bg-background/80">
        {previewPost ? (
          <PostedContentPreview
            post={previewPost.post}
            brandName={brandName}
            className="h-full w-full overflow-y-auto border-0"
            onViewMetrics={selectedPostMetricsHref ? handleViewSelectedPostMetrics : undefined}
            onDelete={deletablePost ? handleDeleteSelectedPost : undefined}
            isDeleting={deletingPublishedPostId === previewPost.post.id}
          />
        ) : previewDraft ? (
          <OrganicDraftPreview
            draft={previewDraft}
            frameRequest={frameRequest?.id === previewDraft.id ? frameRequest : null}
            brandName={brandName}
            brandProfileId={brandProfileId}
            brandTimeZone={brandTimeZone}
            titleRef={previewTitleRef}
            insetStart={isWidePlanner}
            onClose={closePreview}
            onStitch={handleStitchDraft}
            isStitching={stitchingDraftIds.has(previewDraft.id)}
            onApprove={async (draftId) => {
              const target = drafts.find((draft) => draft.id === draftId);
              return target ? approveAndSchedule(target) : false;
            }}
          />
        ) : showMissingDraft && missingDraftId ? (
          <MissingDraftPanel
            key={missingDraftId}
            draftId={missingDraftId}
            brandId={brandProfileId ?? null}
            onRecreated={handleMissingDraftRecreated}
            onDraftExists={handleMissingDraftExists}
            onCreatePost={handleMissingDraftCreatePost}
            onClose={closePreview}
          />
        ) : (
          // Selection is set but the draft has not resolved from the
          // current calendar set yet (a refetch/reconcile is in flight).
          // Show a neutral loading state — the panel re-renders with
          // content the moment the draft resolves, so no reload is needed.
          <div
            className="flex h-full flex-col gap-3 p-3"
            role="status"
            aria-busy="true"
            aria-label={uiText('loading_post_preview_b013a78')}
          >
            <Skeleton className="h-24 w-full rounded-md" />
            <Skeleton className="h-4 w-2/3 rounded" />
            <Skeleton className="h-4 w-1/2 rounded" />
            <Skeleton className="mt-auto h-9 w-full rounded-md" />
          </div>
        )}
      </div>
    </>
  ) : null;

  // The dock lives in the space the week grid and the list do not use. The month grid
  // stretches to fill its region, so it has no such space.
  const showDock = viewMode !== 'month';

  return (
    <AiStudioHandoffProvider onOpen={brandProfileId ? handleRequestDraftCreative : null}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: planner root is a keyboard-shortcut surface for the whole grid (delete/select), not a single control */}
      <div
        ref={plannerRootRef}
        className="@container/organic relative h-full min-h-0 w-full overflow-clip focus:outline-none"
        onKeyDown={handlePlannerKeyDown}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so grid-level key handlers fire without a child holding focus
        tabIndex={0}
      >
        <CalendarDndContext
          onDragStart={handleDragStart}
          onDragCancel={handleDragCancel}
          onDragEnd={handleDragEnd}
          dragOverlay={
            activeDragDraft ? (
              <div className="w-[220px] cursor-grabbing opacity-60">
                <CalendarDraftCard
                  draft={activeDragDraft}
                  isSelected={false}
                  isMultiSelected={false}
                  onSelect={NOOP_STRING}
                  onToggleSelection={NOOP_STRING}
                />
              </div>
            ) : null
          }
        >
          {/* `layout` is gone from every panel child. It measures with getBoundingClientRect
              on each commit and writes transforms; the group's ResizeObserver saw the size
              change, re-laid out, and `layout` measured again — a self-feeding loop that
              locked the page for 45s+ at 390x844, where the vertical preview claimed 48%. */}
          <PlannerFailureActionsProvider
            onSelectDraft={handleSelectFailedDraft}
            onEditDraft={handleEditDraft}
            bannerPlatforms={reconnectPlatforms}
          >
            <PlannerLayout
              isWide={isWidePlanner}
              previewPercent={previewPercent}
              onPreviewPercentChange={handlePreviewPercentChange}
              onCollapsePreview={handleCollapsePreview}
              preview={previewContent}
              previewLabel={previewLabel}
              previewTitleRef={previewTitleRef}
              onClosePreview={closePreview}
              resolveSheetFinalFocus={resolveSheetFinalFocus}
              workspace={
                <section className="relative flex h-full min-h-0 flex-1 flex-col gap-2 overflow-clip">
                  {viewMode !== 'month' && (
                    <PlannerWorkflowRail currentStage={plannerStage} insight={railInsight} />
                  )}
                  <PlannerReconnectBanner reconnect={failureSummary.reconnect} />
                  <div>
                    <CalendarToolbar
                      compact={viewMode === 'month'}
                      viewMode={viewMode}
                      onViewModeChange={handleViewModeChange}
                      dateRange={dateRange}
                      onDateRangeChange={setDateRange}
                      selectedTrendCount={selectedTrendIds.length}
                      maxTrendSelections={maxTrendSelections}
                      isGenerating={isGenerating}
                      onGeneratePlan={
                        brandProfileId && isCalendarHydrated ? handleGeneratePlan : undefined
                      }
                      isProposingPlan={false}
                      onOpenTrends={() => setTrendsDrawerOpen(true)}
                      onCreatePost={(options) =>
                        handleGoDraft({
                          dayId: options.dayId,
                          platform: options.platformKey,
                          status: options.status,
                          mode: options.mode,
                          format: options.format,
                        })
                      }
                      onClear={handleClearView}
                      draftsCount={drafts.length}
                      slotProgress={slotProgress}
                      gridProgress={gridProgress}
                      gridStatus={gridStatus}
                      gridError={gridError}
                      postedContentCount={postedContent.length}
                      isFetchingPostedContent={isFetchingPostedContent}
                      onFetchPostedContent={fetchExternalPosts}
                      trashControls={
                        brandProfileId ? (
                          <DraftsTrashControls
                            brandId={brandProfileId}
                            disabled={isGenerating || !isCalendarHydrated}
                            onCleared={(result) => {
                              void refetchCalendarDrafts();
                              announceTrashed(result.trashed);
                            }}
                            onRestored={() => void refetchCalendarDrafts()}
                          />
                        ) : null
                      }
                    />
                    {draftsLoadError ? (
                      <div
                        role="alert"
                        data-testid="planner-drafts-load-error"
                        data-status={draftsLoadError.status ?? 'network'}
                        className="mt-2 flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive"
                      >
                        <span>{uiText('draftsLoad.failed')}</span>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={isRetryingDrafts}
                          onClick={() => void retryDraftsLoad()}
                        >
                          {isRetryingDrafts
                            ? uiText('draftsLoad.retrying')
                            : uiText('draftsLoad.retry')}
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  {/* One local Suspense boundary and one keyed crossfade with NO exit.
                    `AnimatePresence mode="wait"` serialised a 150ms exit BEFORE the entering
                    child mounted, delaying the lazy chunk request and keeping the heavy
                    outgoing tree alive across the swap.
                    The region is a grid, not a flex column: the view row is
                    minmax(0, max-content), so it takes min(its content, the space) and the
                    dock row gets exactly what is left. A flex basis would resolve the view's
                    h-full against the whole region. minmax(0,1fr) columns stop the week grid's
                    min-content width from widening the region past a narrow calendar. */}
                  <div
                    data-tour-id="organic-list-content"
                    className={cn(
                      'grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-clip',
                      showDock
                        ? 'grid-rows-[minmax(0,max-content)_minmax(0,1fr)]'
                        : 'grid-rows-[minmax(0,1fr)]',
                    )}
                  >
                    <PlannerViewBoundary waiting={waitingForDrafts} view={viewMode}>
                      <motion.div
                        key={`view-${viewMode}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.15 }}
                        className="h-full"
                      >
                        {viewMode === 'week' ? (
                          /* Trends live in the toolbar's drawer (OrganicTrendsDrawer), so the
                           week grid takes the full vertical space instead of a 74/26 split. */
                          <div data-tour-id="organic-calendar" className="h-full overflow-clip">
                            <TimeGridCanvas
                              days={visibleWeekDays}
                              platforms={plannerPlatforms}
                              postedContent={gridPostedContent}
                              selectedDraftId={selectedId}
                              selectedDraftIds={selectedIds}
                              selectedPostId={selectedPostId}
                              rangeTitle={weekTitle}
                              rangeSubtitle={weekSubtitle}
                              onPreviousWeek={handlePreviousWeek}
                              onToday={handleToday}
                              onNextWeek={handleNextWeek}
                              isLoadingPostedContent={isLoadingPostedContent}
                              postedContentError={
                                postedContentError === POSTED_CONTENT_LOAD_ERROR
                                  ? uiText('unable_to_load_posted_content_acce70c')
                                  : postedContentError
                              }
                              onRetryPostedContent={retryPostedContent}
                              onCreatePost={handleGoDraft}
                              onSelectDraft={handleSelectDraft}
                              onToggleSelection={handleToggleDraftSelection}
                              onRegenerate={handleRegenerate}
                              onClearFailure={handleClearFailure}
                              onEnrich={handleRequestDraftCreative}
                              onRealize={handleRequestDraftCreative}
                              onStitch={handleStitchDraft}
                              onNativeDrop={handleNativeDrop}
                              onSelectPost={handleSelectPost}
                            />
                          </div>
                        ) : viewMode === 'month' ? (
                          <OrganicMonthlyCalendar
                            days={gridDays}
                            monthAnchorDate={monthAnchorDate}
                            todayId={
                              plannerDayIdInZone(new Date().toISOString(), brandTimeZone) ??
                              undefined
                            }
                            platforms={plannerPlatforms}
                            postedContent={gridPostedContent}
                            selectedDraftId={selectedId}
                            selectedDraftIds={selectedIds}
                            selectedPostId={selectedPostId}
                            onSelectDraft={handleSelectDraft}
                            onSelectPost={handleSelectPost}
                            onToggleSelection={handleToggleDraftSelection}
                            onCreatePost={handleCreatePostFromMenu}
                            onPreviousMonth={handlePreviousMonth}
                            onNextMonth={handleNextMonth}
                            onToday={handleMonthToday}
                            onRegenerate={handleRegenerate}
                            onCancelSchedule={unschedule}
                            onDeleteDraft={handleDeleteDraftRequest}
                            brandName={brandName}
                          />
                        ) : (
                          <OrganicListView
                            days={listDays}
                            postedContent={postedContent}
                            selectedPostId={selectedPostId}
                            onSelectPost={handleSelectPost}
                            brandName={brandName}
                            platforms={plannerPlatforms}
                            selectedDraftId={selectedId}
                            selectedDraftIds={selectedIds}
                            onSelectDraft={handleSelectDraft}
                            onToggleSelection={handleToggleDraftSelection}
                            onRegenerate={handleRegenerate}
                            onCreatePost={handleCreatePostFromMenu}
                            brandProfileId={brandProfileId}
                            backlogDrafts={backlogDrafts}
                            onAddBacklogDraft={addBacklogDraft}
                            onDeleteBacklogDraft={deleteBacklogDraft}
                            onPromoteBacklogDraft={promoteBacklogDraft}
                          />
                        )}
                      </motion.div>
                    </PlannerViewBoundary>
                    {showDock ? (
                      <PlannerAttentionDock
                        dock={plannerDock}
                        showAttention={viewMode !== 'list'}
                        platforms={plannerPlatforms}
                        onSelectDraft={handleSelectDraft}
                        onAddMedia={handleEditDraft}
                        onCreatePost={handleCreatePostFromMenu}
                      />
                    ) : null}
                  </div>

                  <OrganicTrendsDrawer
                    open={trendsDrawerOpen}
                    onOpenChange={setTrendsDrawerOpen}
                    trends={resolvedTrends}
                    selectedTrendIds={selectedTrendIds}
                    activePlatforms={activePlatforms}
                    maxSelections={maxTrendSelections}
                    onToggleTrend={(id) => toggleTrend(id, maxTrendSelections)}
                    onGenerateFromTrend={handleGenerateFromTrend}
                    onFetch={brandProfileId ? refreshTrends : undefined}
                    isFetching={isFetchingTrends}
                    insightsError={trendsRefreshError ?? insightsError}
                    waitingForBrandReport={waitingForBrandReport}
                    brandProfileId={brandProfileId}
                  />

                  {brandProfileId && aiComposer && (
                    <AiPostComposer
                      open
                      onOpenChange={(next) => {
                        if (!next) setAiComposer(null);
                      }}
                      brandProfileId={brandProfileId}
                      platform={aiComposer.platform}
                      scheduledAt={aiComposer.scheduledAt}
                      timeZone={plannerTimeZone}
                      trends={resolvedTrends}
                      platformAccountIds={draftAccountIds}
                      initialTrendIds={aiComposer.seedTrendIds}
                    />
                  )}
                  {brandProfileId && planDialogOpen ? (
                    <CalendarPlanDialog
                      open
                      onOpenChange={setPlanDialogOpen}
                      brandId={brandProfileId}
                      timeZone={plannerTimeZone}
                      anchorDayId={planAnchorDayId}
                      plannerAccountIds={draftAccountIds}
                      placeholders={planPlaceholders}
                      selectedTrendIds={selectedTrendIds}
                    />
                  ) : null}
                </section>
              }
            />
          </PlannerFailureActionsProvider>
        </CalendarDndContext>

        {/* The collapse control lives inside the preview panel, which unmounts when the
            panel collapses — so collapsing would otherwise remove the only way back. This
            trigger stays mounted for as long as a draft is selected. */}
        {hasSelection && isPreviewCollapsed ? (
          <button
            type="button"
            data-testid="planner-preview-expand"
            aria-label={uiText('expand_draft_preview_92bc0b5')}
            onClick={expandPreview}
            className="bg-background hover:bg-accent absolute right-1 top-3 z-30 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border shadow-sm transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        ) : null}

        <BulkActionToolbar
          selectedCount={selectedIds.length}
          onClear={clearAll}
          onDelete={handleBulkDelete}
          onMove={handleBulkMove}
          onApprove={handleBulkApprove}
          onAttachCreative={
            brandProfileId && attachTargetDraftIds.length > 0 ? handleBulkAttachCreative : undefined
          }
          onGenerateMedia={
            brandProfileId && creativeTargets.length > 0 ? handleBulkRequestCreative : undefined
          }
        />
        {/* Bulk attach creative — one picker selection applied to all selected drafts. */}
        {brandProfileId && (
          <Dialog open={attachPickerOpen} onOpenChange={setAttachPickerOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>
                  {uiText.rich('sentence_a8989de9f8d7', { count: attachTargetDraftIds.length })}
                </DialogTitle>
              </DialogHeader>
              <OrganicCreativesPicker
                brandProfileId={brandProfileId}
                draftId=""
                attached={[]}
                format={attachTargetFormat}
                onAttach={handlePickerAttach}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>
    </AiStudioHandoffProvider>
  );
}

type PlannerLayoutProps = {
  isWide: boolean;
  workspace: React.ReactNode;
  /** `null` when nothing is selected — the layout then gives the grid the whole surface. */
  preview: React.ReactNode | null;
  /** The preview landmark's accessible name: "Draft preview" or "Published post preview". */
  previewLabel: string;
  previewTitleRef: React.RefObject<HTMLHeadingElement | null>;
  previewPercent: number;
  onPreviewPercentChange: (percent: number) => void;
  onCollapsePreview: () => void;
  onClosePreview: () => void;
  resolveSheetFinalFocus: () => HTMLElement | true;
};

const PREVIEW_TRANSITION = { duration: 0.24, ease: [0.16, 1, 0.3, 1] as const };

/**
 * Two layouts, not one responsive one. Below `lg` there is no ResizablePanelGroup at all:
 * its ResizeObserver is what locked the page for 45s+ at 390x844, and a 390px-wide phone has
 * no room to drag a split anyway.
 */
function PlannerLayout({ isWide, ...props }: PlannerLayoutProps) {
  return isWide ? <PlannerSplitLayout {...props} /> : <PlannerStackedLayout {...props} />;
}

function PlannerSplitLayout({
  workspace,
  preview,
  previewLabel,
  previewPercent,
  onPreviewPercentChange,
  onCollapsePreview,
}: Omit<PlannerLayoutProps, 'isWide'>) {
  const uiText = useTranslations('organic');
  // No `key`: `orientation` and `defaultLayout` are props the group already re-lays-out on.
  // Keying it remounted both lazy views and the dnd context on every breakpoint cross.
  return (
    <ResizablePanelGroup
      id="organic-planner-layout"
      orientation="horizontal"
      defaultLayout={
        preview
          ? {
              'planner-workspace': 100 - previewPercent,
              'planner-preview': previewPercent,
            }
          : { 'planner-workspace': 100 }
      }
      onLayoutChanged={(layout, meta) => {
        const nextPreviewPercent = layout['planner-preview'];
        // Only a drag is a preference. A programmatic re-layout is not.
        if (meta.isUserInteraction && nextPreviewPercent > 0) {
          onPreviewPercentChange(nextPreviewPercent);
        }
      }}
      className="h-full min-h-0 w-full"
    >
      <ResizablePanel id="planner-workspace" minSize={preview ? 55 : 100}>
        {workspace}
      </ResizablePanel>
      {preview ? (
        <>
          <ResizableHandle withHandle className="mx-1 bg-transparent" />
          <ResizablePanel
            id="planner-preview"
            defaultSize={previewPercent}
            minSize="22rem"
            maxSize="36rem"
            collapsible
            collapsedSize={0}
          >
            <div className="relative flex h-full min-h-0">
              <motion.aside
                role="complementary"
                aria-label={previewLabel}
                tabIndex={-1}
                initial={{ opacity: 0, x: 28, scale: 0.98 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                transition={PREVIEW_TRANSITION}
                className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-lg bg-card/80 p-2 ring-1 ring-border/45"
              >
                {preview}
              </motion.aside>
              <ResizablePanelCollapseButton
                data-testid="planner-preview-collapse"
                label={uiText('collapse_draft_preview_3272ff8')}
                direction="right"
                onClick={onCollapsePreview}
              />
            </div>
          </ResizablePanel>
        </>
      ) : null}
    </ResizablePanelGroup>
  );
}

/**
 * Below 64rem the preview opens in a sheet over the grid instead of taking 48dvh beneath
 * it, which left one partial row of the week visible. The sheet is fixed and portalled, so
 * opening it cannot change the grid's in-flow geometry — the class of resize loop that once
 * locked this layout cannot start. Escape and outside presses arrive through the sheet's own
 * onOpenChange. The sheet's keydowns still bubble to the planner root through the React tree,
 * but they come from a portal outside it in the DOM, so isPlannerKeyEvent's contains() guard
 * drops them.
 */
function PlannerStackedLayout({
  workspace,
  preview,
  previewLabel,
  previewTitleRef,
  onClosePreview,
  resolveSheetFinalFocus,
}: Omit<PlannerLayoutProps, 'isWide' | 'previewPercent' | 'onPreviewPercentChange'>) {
  // The selection clears the moment the sheet is dismissed, but the sheet animates out
  // after that; it keeps the last content rather than sliding away empty, and lets go of
  // it once the exit has finished. A ref, not state: `preview` is a new element on every
  // workspace render, and a setState here re-rendered the layout twice per commit.
  const lastPreviewRef = React.useRef<React.ReactNode>(null);
  if (preview !== null) lastPreviewRef.current = preview;

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="min-h-0 flex-1 overflow-hidden">{workspace}</div>
      <Sheet
        open={preview !== null}
        onOpenChange={(open, details) => {
          if (open) return;
          // Escape in the caption is the caption's: it leaves the field, not the sheet.
          if (details.reason === 'escape-key' && isEditableTarget(details.event.target)) {
            details.cancel();
            return;
          }
          onClosePreview();
        }}
        onOpenChangeComplete={(open) => {
          if (!open) lastPreviewRef.current = null;
        }}
      >
        {/* Base UI makes the page outside a modal dialog inert but does not say so on the
            popup; aria-modal states it for assistive tech. The scrim says it to the eye. */}
        <SheetContent
          side="right"
          aria-label={previewLabel}
          aria-modal="true"
          showCloseButton={false}
          showOverlay
          overlayClassName="bg-neutral-950/20"
          initialFocus={previewTitleRef}
          finalFocus={resolveSheetFinalFocus}
          className="gap-0 p-2 data-[side=right]:w-full data-[side=right]:sm:max-w-[28rem] motion-reduce:transition-none"
        >
          {preview ?? lastPreviewRef.current}
        </SheetContent>
      </Sheet>
    </div>
  );
}
