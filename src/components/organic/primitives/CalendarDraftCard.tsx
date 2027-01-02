'use client';

import { plannerInstantFromDayTime } from '@continuum/contracts';
import { useReducedMotion } from 'motion/react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import {
  Check,
  CircleDashed,
  CircleQuestionMark,
  Clapperboard,
  Copy,
  GalleryHorizontalEnd,
  type IconComponent,
  Image as ImageIcon,
  ImageOff,
  Pencil,
  Radio,
  Trash2,
  X,
  Zap,
} from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
import { useApproveScheduleDraft } from '@/components/organic/hooks/useApproveScheduleDraft';
import { useLadderStepRequest } from '@/components/organic/hooks/useDraftEnrichmentLadder';
import {
  scheduleFieldPatch,
  useDraftFieldEditor,
} from '@/components/organic/hooks/useDraftFieldEditor';
import { useDraftMediaMissing } from '@/components/organic/hooks/useDraftMediaMissing';
import { useProgressAnimation } from '@/components/organic/hooks/useProgressAnimation';
import { usePublishDraft } from '@/components/organic/hooks/usePublishDraft';
import { useUnscheduleDraft } from '@/components/organic/hooks/useUnscheduleDraft';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { aiStudioHandoffIssue } from '@/lib/organic/ai-studio-bridge';
import { type CalendarDestination, selectDestination } from '@/lib/organic/calendarDestinations';
import { isCarouselFormat, resolveCarouselSlideCount } from '@/lib/organic/carousel';
import { draftCopyGap } from '@/lib/organic/draftReadiness';
import { isUnpublishedPastDue } from '@/lib/organic/organicActionCopy';
import { PLANNER_FAILURE_TONE_LABEL, readCardFailure } from '@/lib/organic/plannerFailure';
import { isPostPlatform, POST_PLATFORMS } from '@/lib/organic/postPlatforms';
import {
  groupPublishBlocker,
  inferPublishPlatform,
  publishPlatformLabel,
  unpublishedMembers,
} from '@/lib/organic/publish-utils';
import { readPublishDelivery } from '@/lib/organic/publishFailure';
import { isValidTimeLabel, normalizeTimeLabel } from '@/lib/organic/scheduling';
import { useCalendarStore } from '@/lib/organic/store';
import { cn } from '@/lib/utils';
import { useOpenDraftInAiStudio } from './AiStudioHandoffContext';
import { formatWallClockLabel, UNSCHEDULED_DAY_ID } from './calendar-utils';
import { CardTargets, StatusBadge, useCardCaption } from './DraftCardBadges';
import { draftMediaIdentity } from './DraftCardMedia';
import { useDraftDeletionConfirmation } from './DraftDeletionConfirmation';
import { DraftHoverCardContent } from './DraftHoverCardContent';
import { isReelMissingVideo, MediaStagePill, resolveDraftMediaStage } from './DraftLifecycle';
import { DuplicateDayPicker } from './DuplicateDayPicker';
import { cardVariants, draftStatusPresentation } from './draft-card-styles';
import { FailureActionButton, useFailureReason } from './FailureActionButton';
import { PublishFailureNotice } from './PublishFailureNotice';
import type { OrganicCalendarDraft } from './types';
import type { DraftDragActivatorAttributes, DraftDragHandle } from './useDraftDragHandle';

const QUICK_TIME_OPTIONS = ['9:00 AM', '1:00 PM', '5:00 PM'] as const;

// The left rail says WHERE the post goes; the status pill and the top strip say WHAT
// STATE it is in. Keeping the two axes apart is why the rail no longer turns emerald
// on publish — a card that changed both its channel color and its status color at once
// left the reader guessing which fact had changed.

function resolvePlatformAccentColor(platform: string): string {
  return isPostPlatform(platform) ? POST_PLATFORMS[platform].color : '#5A48F9';
}

function formatGlyph(format: string | undefined): IconComponent {
  const normalized = (format ?? '').toLowerCase();
  if (normalized === 'reel' || normalized === 'video') return Clapperboard;
  if (normalized === 'carousel') return GalleryHorizontalEnd;
  if (normalized === 'story') return CircleDashed;
  return ImageIcon;
}

function hasTextValue(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

// Ghost per-stage CTA rendered INSIDE the card's own <button> — a real <button>
// here would be invalid HTML nesting, so it follows the card's role="button"
// span pattern. Kept visually calm: outline chip, muted until hover.
function CardStageAction({ label, onActivate }: { label: string; onActivate: () => void }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: nested inside the card's own <button>; a real <button> here is invalid HTML nesting
    <span
      role="button"
      tabIndex={0}
      className="inline-flex shrink-0 items-center gap-1 rounded border border-border/60 px-1.5 py-0.5 text-2xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
      onClick={(event) => {
        event.stopPropagation();
        onActivate();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          onActivate();
        }
      }}
    >
      <Zap className="h-2.5 w-2.5" aria-hidden />
      {label}
    </span>
  );
}

export function CalendarDraftCard({
  draft,
  isSelected,
  isMultiSelected,
  onSelect,
  onToggleSelection,
  onDragStart,
  onRegenerate,
  onClearFailure,
  onEnrich,
  onRealize,
  onStitch,
  isDragging = false,
  dragActivatorRef,
  dragActivatorAttributes,
  onMouseEnter,
  onMouseLeave,
}: {
  draft: CalendarDestination;
  isSelected: boolean;
  isMultiSelected: boolean;
  onSelect: (id: string) => void;
  onToggleSelection: (id: string) => void;
  onDragStart?: (event: React.DragEvent<HTMLButtonElement>, draftId: string) => void;
  onRegenerate?: (draftId: string) => void;
  onClearFailure?: (draftId: string) => void;
  /** Stage-2 "Enrich" (blueprint sketch) for a text-only draft. */
  onEnrich?: (draftId: string) => void;
  /** Stage-3 "Generate final media" for a storyboard-ready draft. */
  onRealize?: (draftId: string) => void;
  /** Opens the shared render inbox for already-generated reel clips. */
  onStitch?: (draftId: string) => void;
  /** From `useDraftDragHandle`. A pointer-up that ended a drag is not a selection click. */
  isDragging?: boolean;
  /** From `useDraftDragHandle`: the card's button is the drag activator and its one tab stop. */
  dragActivatorRef?: DraftDragHandle['setActivatorNodeRef'];
  dragActivatorAttributes?: DraftDragActivatorAttributes;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const card = draft.sourceCard ?? draft;
  const platform = (draft.platforms[0] || 'instagram') as
    | 'instagram'
    | 'linkedin'
    | 'facebook'
    | 'tiktok'
    | 'youtube'
    | 'twitter';
  const isStreaming = draft.status === 'streaming';
  const isFailed = draft.status === 'failed';
  // A failed publish-now hands the draft back to its pre-claim status, so the card's status does
  // not say the post never went out. The reason does, until a publish succeeds and clears it.
  const lastPublishError =
    draft.status === 'draft' || draft.status === 'scheduled' ? draft.publishError : undefined;
  // A published row with no provider post id is still waiting on the platform's receipt.
  const deliveryUnconfirmed = readPublishDelivery(draft).state === 'unconfirmed';
  // A publish that did not go out, or a decision it waits on: what happened and the one action.
  const failure = React.useMemo(() => readCardFailure(draft), [draft]);
  const failureReason = useFailureReason(failure);
  const isAssignedToDay = draft.dateLabel.trim().length > 0;
  const hasValidTimeLabel = isValidTimeLabel(draft.timeLabel);
  const needsTime = unpublishedMembers(card).some((row) => row.needsScheduleTime);
  const canMarkScheduled = isAssignedToDay && hasValidTimeLabel && !needsTime;
  const reduceMotion = useReducedMotion();
  const [timePickerOpen, setTimePickerOpen] = React.useState(false);
  const [duplicatePickerOpen, setDuplicatePickerOpen] = React.useState(false);
  const [pendingTime, setPendingTime] = React.useState(draft.timeLabel);
  const [timeError, setTimeError] = React.useState<string | null>(null);
  // The day the card sits on, so its time can be read as an instant. The unscheduled shelf
  // has no date, and so no "past".
  const cardDayId = useCalendarStore(
    (state) => state.days.find((day) => day.slots.some((slot) => slot.id === draft.id))?.id ?? null,
  );
  const isPastDue = isUnpublishedPastDue({
    status: draft.status,
    scheduledAt:
      !draft.needsScheduleTime && cardDayId && cardDayId !== UNSCHEDULED_DAY_ID
        ? plannerInstantFromDayTime({ dayId: cardDayId, timeOfDay: draft.timeLabel })
        : null,
  });
  const [isHoverPreviewOpen, setIsHoverPreviewOpen] = React.useState(false);
  const updateDraft = useCalendarStore((state) => state.updateDraft);
  const bulkDeleteDrafts = useCalendarStore((state) => state.bulkDeleteDrafts);
  const { requestDraftDeletion } = useDraftDeletionConfirmation();
  const duplicateDraft = useCalendarStore((state) => state.duplicateDraft);
  const beginEditingDraft = useCalendarStore((state) => state.beginEditingDraft);
  const { publish, isPublishing } = usePublishDraft();
  const { approveAndSchedule, isApproving } = useApproveScheduleDraft();
  const { unschedule, isUnscheduling } = useUnscheduleDraft();
  const displayProgress = useProgressAnimation(draft.progress, draft.generationStage);
  const openInStudio = useOpenDraftInAiStudio();
  const publishPlatform = inferPublishPlatform(draft);
  const canPublish =
    publishPlatform !== null && draft.status !== 'published' && draft.status !== 'streaming';
  // usePublishDraft enforces this; naming it here turns a click that silently refuses into
  // a disabled item that says why.
  const publishBlockedReason = React.useMemo(
    () => groupPublishBlocker(card, uiText, uiLocale),
    [card, uiText, uiLocale],
  );
  const publishMemberCount = unpublishedMembers(card).length;
  const publishDestination =
    publishMemberCount > 1
      ? uiText('platformCount', { count: publishMemberCount })
      : publishPlatformLabel(publishPlatform, uiText('publishThePlatform'));
  const caption = useCardCaption(draft);

  const accentColor = resolvePlatformAccentColor(platform);
  const FormatGlyph = formatGlyph(draft.format);
  const statusPresentation = draftStatusPresentation(draft.status, uiText, draft.publishPause);
  const saveFailed = useCalendarStore((state) => state.saveFailedDraftIds.includes(draft.id));
  const retryDraftSaves = useCalendarStore((state) => state.retryDraftSaves);
  // A week is only scannable if a card can show its whole idea. Cards stay clamped at
  // rest — the grid keeps its rhythm — and reveal the full title/copy on hover, or
  // whenever the card is the selected one being edited.
  // Compact cards (a narrow week column) stay at two title lines even on hover: a card that
  // grows under the pointer reflows the whole row.
  const revealTitleClass = isSelected
    ? '@min-[14rem]/draft-card:line-clamp-none'
    : '@min-[14rem]/draft-card:group-hover:line-clamp-none';
  const revealCaptionClass = isSelected ? 'line-clamp-6' : 'line-clamp-2 group-hover:line-clamp-6';
  // Enrichment state is the authoritative backend media_stage (with a derived
  // fallback for ephemeral stream drafts) — the single source the card and the
  // editor share, never re-classified ad-hoc per surface.
  const realizedMediaCount = draft.publishingAssets?.length ?? 0;
  // A carousel is either declared by format or evidenced by multiple slides — so
  // the affordance shows even before any media is realized.
  const isCarousel = isCarouselFormat(draft.format) || (draft.slideCount ?? 0) > 1;
  const carouselSlideCount = resolveCarouselSlideCount({
    slideCount: draft.slideCount,
    realizedMediaCount,
  });
  const storyboardFrames =
    draft.mediaSuggestion?.storyboard?.filter((frame) => hasTextValue(frame?.storageUrl)) ?? [];
  const ugc = draft.mediaSuggestion?.ugc ?? draft.mediaSuggestion?.reel?.ugc;
  const characterReferenceCount =
    ugc?.references.filter((reference) => reference.role === 'character').length ?? 0;
  const productReferenceCount =
    ugc?.references.filter((reference) => reference.role === 'product').length ?? 0;
  const mediaStage = resolveDraftMediaStage(draft);
  const isMediaGenerating = mediaStage === 'realizing';
  const hasRealizedMedia = mediaStage === 'realized';
  const isStoryboardReady = mediaStage === 'storyboard_ready';
  // A text-only draft awaiting enrichment — but not while a status already
  // telegraphs its own state (streaming/placeholder/published).
  const isTextOnlyDraft =
    mediaStage === 'text_only' &&
    draft.status !== 'streaming' &&
    draft.status !== 'placeholder' &&
    draft.status !== 'published';
  // The compact card drops the media line, so it keeps a marker for the same drafts the
  // attention dock files under "Needs media".
  const needsMedia =
    (draft.status === 'draft' || draft.status === 'placeholder') &&
    (mediaStage === 'text_only' || mediaStage === 'storyboard_ready');
  // The draft's image failed to load on some surface in this tab (its storage object is gone).
  const mediaMissing = useDraftMediaMissing(draft.id, draftMediaIdentity(draft));
  const showHoverPreview = draft.status !== 'streaming' && draft.status !== 'placeholder';
  // An empty draft offers nothing to enrich or publish yet: its one action is writing the copy.
  const copyGap = draftCopyGap(draft);
  const brandId = useCalendarStore((state) => state.accountContext.brandId);
  const { requestStep, isBusy: isRequestingCopy } = useLadderStepRequest(brandId ?? undefined);

  // Drag start has to close an already-open preview, not merely refuse to open a new one.
  React.useEffect(() => {
    if (isDragging) setIsHoverPreviewOpen(false);
  }, [isDragging]);

  // Selection only — a quick edit (time preset, retry) should bring the draft into
  // the panel, not force the panel into edit mode.
  const focusEditor = React.useCallback(
    () => selectDestination(draft, onSelect),
    [draft, onSelect],
  );

  const applyQuickEdit = React.useCallback(
    (updater: (currentDraft: OrganicCalendarDraft) => OrganicCalendarDraft) => {
      updateDraft(draft.id, updater);
      focusEditor();
    },
    [draft.id, focusEditor, updateDraft],
  );

  // The menu's time picks are saved where publish reads them, through the field route the
  // panel uses. They used to change the store only: a manual draft reached its row
  // through the browser autosave, and an agent draft not at all.
  const fieldEditor = useDraftFieldEditor(card);

  const changeTime = React.useCallback(
    (timeLabel: string) => {
      const day = useCalendarStore
        .getState()
        .days.find((item) => item.slots.some((slot) => slot.id === draft.id));
      // The unscheduled shelf has no date to compose the time against; the label stays local.
      const patch =
        day && day.id !== UNSCHEDULED_DAY_ID ? scheduleFieldPatch(day.id, timeLabel) : null;
      if (!patch) {
        applyQuickEdit((currentDraft) => ({ ...currentDraft, timeLabel }));
        return;
      }
      void fieldEditor.editField(patch, ['schedule'], { timeLabel });
      focusEditor();
    },
    [applyQuickEdit, draft.id, fieldEditor, focusEditor],
  );

  const clearFailure = React.useCallback(() => {
    if (draft.publishError) {
      void unschedule(card);
      return;
    }
    if (onClearFailure) {
      onClearFailure(draft.id);
      return;
    }
    applyQuickEdit((currentDraft) => ({
      ...currentDraft,
      status: currentDraft.seedTrendId ? 'placeholder' : 'draft',
      generationError: undefined,
      publishError: undefined,
    }));
  }, [applyQuickEdit, card, draft.id, draft.publishError, onClearFailure, unschedule]);

  const applyCustomTime = React.useCallback(() => {
    const normalized = normalizeTimeLabel(pendingTime.trim());
    if (!normalized) {
      setTimeError(uiText('use_format_like_9_00_am_or_14_00_8838815'));
      return;
    }
    setTimeError(null);
    changeTime(normalized);
    setTimePickerOpen(false);
  }, [changeTime, pendingTime, uiText]);

  const triggerButton = (
    <Popover open={timePickerOpen} onOpenChange={setTimePickerOpen}>
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <PopoverAnchor
              render={
                <button
                  type="button"
                  ref={dragActivatorRef}
                  {...dragActivatorAttributes}
                  onClick={(e) => {
                    // Selecting a card must not also focus its day — the enclosing cell
                    // treats a click as "focus this day" for context-free create actions.
                    e.stopPropagation();
                    // A drag ends in a click on the card it started from. Without this the
                    // 8px activation threshold was the only thing separating "move this post"
                    // from "open this post", so any drag also swapped the preview panel.
                    if (isDragging) return;
                    if (e.shiftKey) {
                      onToggleSelection(draft.id);
                    } else {
                      selectDestination(draft, onSelect);
                    }
                  }}
                  draggable={!!onDragStart}
                  onDragStart={(event) => onDragStart?.(event, draft.id)}
                  onMouseEnter={() => onMouseEnter?.()}
                  onMouseLeave={() => onMouseLeave?.()}
                  data-draft-id={draft.id}
                  data-draft-card=""
                  data-group-id={draft.groupId ?? undefined}
                  data-backend-draft-id={draft.backendDraftId}
                  aria-pressed={isSelected || isMultiSelected}
                  className={cn(
                    // The card is its own size container: below 14rem (a week column beside
                    // the preview, or any laptop week) it drops to time, status, format and a
                    // two-line title, ~56px tall. The rest lives in the hover card and preview.
                    'group @container/draft-card',
                    cardVariants({
                      selected: isSelected,
                      multiSelected: isMultiSelected,
                      streaming: isStreaming,
                      failed: isFailed,
                      platformHover: isSelected ? 'none' : platform,
                    }),
                    draft.status === 'placeholder' &&
                      'border-dashed border-muted-foreground/30 bg-muted/20',
                    'p-0',
                    // An outline: the failed/streaming rings won the ring merge and hid the
                    // selection. `!` beats globals.css's unlayered button `outline: none`, and
                    // `primary` because `brand-primary` is not a Tailwind theme colour.
                    isSelected && 'outline-2! outline-offset-1 outline-primary!',
                  )}
                >
                  {/* Top-edge status strip — same hue as the status pill (one source of truth).
                      The compact card hides the pill, so there every status keeps its strip. */}
                  <div
                    className={cn(
                      'absolute top-0 left-0 right-0 h-0.5',
                      isStreaming
                        ? 'bg-gradient-to-r from-transparent via-warning to-transparent animate-shimmer'
                        : statusPresentation.strip,
                      (draft.status === 'draft' || draft.status === 'placeholder') &&
                        'hidden @max-[14rem]/draft-card:block',
                    )}
                    style={isStreaming ? { backgroundSize: '200% 100%' } : undefined}
                    aria-hidden
                  />

                  {/* Streaming shimmer */}
                  {isStreaming && !reduceMotion && (
                    <div
                      className="absolute inset-0 bg-gradient-to-r from-transparent via-primary/10 to-transparent animate-shimmer"
                      style={{ backgroundSize: '200% 100%' }}
                    />
                  )}

                  {/* Platform accent left bar */}
                  <div
                    className={cn(
                      'absolute left-0 top-0 bottom-0 w-[3px] rounded-l-lg',
                      isStreaming && 'animate-pulse',
                    )}
                    style={{ backgroundColor: accentColor }}
                    aria-hidden
                  />

                  <div className="relative z-10 py-3 pr-3 pl-4 @max-[14rem]/draft-card:py-1.5 @max-[14rem]/draft-card:pr-1.5 @max-[14rem]/draft-card:pl-2.5">
                    {/* Header row: time | multi-select | regen | status pill. The row wraps so the
                        readable pill survives the narrowest planner column instead of being clipped. */}
                    <div className="mb-1.5 flex min-w-0 flex-wrap items-center justify-between gap-y-1 @max-[14rem]/draft-card:mb-0.5 @max-[14rem]/draft-card:flex-nowrap">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {/* The time is the one fact a week column must never clip: the
                            compact glyphs give way first (format, then the status dot). */}
                        <span
                          data-card-time=""
                          translate="no"
                          className="shrink-0 whitespace-nowrap text-2xs font-bold uppercase tabular-nums tracking-wider text-muted-foreground/70 @max-[14rem]/draft-card:tracking-normal"
                        >
                          {formatWallClockLabel(draft.timeLabel, uiLocale)}
                        </span>
                        <span className="hidden min-w-0 items-center gap-1 text-muted-foreground/70 @max-[14rem]/draft-card:inline-flex">
                          <span
                            aria-hidden
                            title={
                              deliveryUnconfirmed
                                ? uiText('deliveryUnconfirmedLabel')
                                : statusPresentation.hint
                            }
                            className={cn(
                              'size-1.5 shrink-0 rounded-full @max-[5.5rem]/draft-card:hidden',
                              statusPresentation.strip,
                            )}
                          />
                          <span className="sr-only">
                            {deliveryUnconfirmed
                              ? uiText('deliveryUnconfirmedLabel')
                              : statusPresentation.label}
                          </span>
                          <FormatGlyph
                            aria-hidden
                            className="size-2.5 shrink-0 @max-[7rem]/draft-card:hidden"
                          />
                          <span className="sr-only" translate="no">
                            {draft.format}
                          </span>
                          {mediaMissing ? (
                            <span
                              className="inline-flex shrink-0 text-destructive"
                              title={uiText('draftMedia.missing')}
                            >
                              <ImageOff aria-hidden className="size-2.5" />
                              <span className="sr-only">{uiText('draftMedia.missing')}</span>
                            </span>
                          ) : needsMedia ? (
                            <span
                              className="inline-flex shrink-0 text-warning"
                              title={uiText('needs_media_157d226')}
                            >
                              <ImageOff aria-hidden className="size-2.5" />
                              <span className="sr-only">{uiText('needs_media_157d226')}</span>
                            </span>
                          ) : null}
                        </span>
                        {draft.titleTopic && (
                          <TooltipProvider delay={0}>
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  // biome-ignore lint/a11y/noStaticElementInteractions: tooltip target (help affordance), not a control
                                  // biome-ignore lint/a11y/useKeyWithClickEvents: onClick only stops the card button from activating; the tooltip opens on hover/focus
                                  <div
                                    className="p-0.5 -m-0.5 cursor-help @max-[14rem]/draft-card:hidden"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <CircleQuestionMark className="h-3.5 w-3.5 text-muted-foreground/50 transition-colors hover:text-brand-primary" />
                                  </div>
                                }
                              />
                              <TooltipContent
                                side="top"
                                className="max-w-[200px] border-border/70 bg-popover text-popover-foreground text-xs"
                              >
                                <p className="mb-1 font-bold text-brand-primary/90">
                                  {uiText('post_idea_f36acd0')}
                                </p>
                                {draft.titleTopic}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                      </div>
                      {/* A paused post's chip carries a sentence: the group may narrow so it truncates. */}
                      <div
                        className={cn(
                          'flex items-center gap-1.5',
                          draft.publishPause && 'min-w-0 max-w-full',
                        )}
                      >
                        {isMultiSelected && (
                          <div className="w-3.5 h-3.5 bg-brand-primary rounded-full flex items-center justify-center">
                            <Check className="w-2.5 h-2.5 text-brand-primary-foreground" />
                          </div>
                        )}
                        {onRegenerate && !draft.publishError && draft.status !== 'streaming' && (
                          // biome-ignore lint/a11y/useSemanticElements: nested inside the card's own <button>; a real <button> here is invalid HTML nesting
                          <span
                            role="button"
                            // A pointer shortcut only: invisible until hover, it was a tab stop
                            // nobody could see. The keyboard regenerates from the context menu.
                            tabIndex={-1}
                            aria-label={
                              isFailed
                                ? uiText('retry_failed_draft_dedc9aa')
                                : uiText('regenerate_draft_39e597a')
                            }
                            className="inline-flex items-center justify-center h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-surface/50 rounded cursor-pointer @max-[14rem]/draft-card:hidden"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRegenerate(draft.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onRegenerate(draft.id);
                              }
                            }}
                          >
                            <Zap className="h-3.5 w-3.5 text-brand-primary" />
                          </span>
                        )}
                        <StatusBadge
                          status={draft.status}
                          format={draft.format}
                          pause={draft.publishPause}
                          compact
                          className={cn(
                            'px-1.5 py-0 text-3xs font-bold uppercase tracking-wider @max-[14rem]/draft-card:hidden',
                            isStreaming && 'animate-pulse',
                          )}
                        />
                        {draft.mediaSuggestion?.renderedWith && (
                          <Pill
                            variant="outline"
                            className="px-1.5 py-0 text-3xs"
                            title={uiText('sentence_58dc98af5402', {
                              template: draft.mediaSuggestion.renderedWith.templateName,
                            })}
                          >
                            {uiText('sentence_58dc98af5402', {
                              template: draft.mediaSuggestion.renderedWith.templateName,
                            })}
                          </Pill>
                        )}
                      </div>
                    </div>

                    {/* Title — clamped at rest, revealed in full on hover (see revealTitleClass). */}
                    <p
                      className={cn(
                        'line-clamp-2 text-sm font-semibold leading-tight tracking-tight text-foreground @max-[14rem]/draft-card:text-xs',
                        revealTitleClass,
                        isStreaming && 'animate-pulse opacity-70',
                      )}
                    >
                      {draft.creativeIdea || draft.title}
                    </p>

                    {/* Show the account even when the column narrows. */}
                    <CardTargets
                      draft={draft}
                      className="mt-1 text-2xs text-muted-foreground @max-[14rem]/draft-card:mt-0.5"
                    />

                    {copyGap ? (
                      <p className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="min-w-0 truncate text-2xs italic text-muted-foreground/60 @max-[14rem]/draft-card:hidden">
                          {copyGap === 'brief'
                            ? uiText('needs_copy_9cce360')
                            : uiText('empty_draft_nothing_written_yet_f0ec0fe')}
                        </span>
                        {draft.backendDraftId ? (
                          <CardStageAction
                            label={
                              copyGap === 'brief'
                                ? uiText('generate_copy_e0f96b1')
                                : uiText('generate_with_ai_0dbd840')
                            }
                            onActivate={() => {
                              if (!isRequestingCopy) void requestStep(draft, 'copy');
                            }}
                          />
                        ) : null}
                      </p>
                    ) : null}

                    {/* The compact card hides the error panel, but not the one action a failed
                        card exists to offer. A refused publish has none: regenerating cannot fix it. */}
                    {isFailed && onRegenerate && (draft.generationError || !draft.publishError) ? (
                      <span className="mt-1 hidden @max-[14rem]/draft-card:flex">
                        <CardStageAction
                          label={uiText('retry_942087c')}
                          onActivate={() => onRegenerate(draft.id)}
                        />
                      </span>
                    ) : null}
                    {/* Placed from Live (owner, 28 Dec): the chip shows at every width, like the cause. */}
                    {draft.liveOrigin ? (
                      <span className="mt-1 flex min-w-0">
                        <Pill
                          variant="outline"
                          data-testid="draft-card-from-live"
                          className="gap-1 border-primary/30 px-1.5 py-0 text-3xs text-primary"
                          title={
                            draft.liveOrigin.projectName
                              ? uiText('plannerCreatedInLiveProject', {
                                  project: draft.liveOrigin.projectName,
                                })
                              : uiText('plannerCreatedInLive')
                          }
                        >
                          <Radio aria-hidden="true" className="h-3 w-3" />
                          {uiText('plannerFromLive')}
                        </Pill>
                      </span>
                    ) : null}
                    {failure ? (
                      <span
                        data-card-failure-chip={failure.kind}
                        className="mt-1 hidden min-w-0 @max-[14rem]/draft-card:flex"
                      >
                        <FailureActionButton
                          draft={draft}
                          failure={failure}
                          variant="chip"
                          onFallback={focusEditor}
                        />
                      </span>
                    ) : null}

                    {/* Everything below the title is detail the compact card leaves to the hover
                        card and the preview. */}
                    <div className="@max-[14rem]/draft-card:hidden">
                      {/* Inline streaming status */}
                      {isStreaming && (
                        <p className="mt-0.5 text-2xs text-brand-primary/80 font-medium">
                          {uiText('generating_stage_progress')}
                        </p>
                      )}

                      {/* Caption */}
                      <p
                        className={cn(
                          'mt-1 text-xs font-medium leading-snug text-muted-foreground',
                          revealCaptionClass,
                        )}
                      >
                        {caption}
                      </p>

                      {draft.status === 'placeholder' && (
                        <p className="mt-1.5 text-2xs italic text-muted-foreground/60">
                          {uiText('awaiting_generation_29795ca')}
                        </p>
                      )}

                      {/* Generation progress */}
                      {typeof displayProgress === 'number' ? (
                        <div className="mt-3 space-y-1.5">
                          <div className="flex items-center justify-between text-2xs font-bold uppercase tracking-tighter text-muted-foreground">
                            <span className="text-primary animate-pulse">
                              {uiText('generating_2e44a0c')}
                            </span>
                            <span>{displayProgress}%</span>
                          </div>
                          <Progress value={displayProgress} className="h-1" />
                        </div>
                      ) : null}

                      {/* Generation failure: retry or clear. */}
                      {isFailed && draft.generationError ? (
                        <div className="mt-2 rounded border border-destructive/30 bg-destructive/10 px-2 py-1.5">
                          <p className="text-2xs font-semibold uppercase tracking-wide text-destructive">
                            {uiText('generation_failed_7825756')}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-2xs text-destructive/90">
                            {draft.generationError}
                          </p>
                          <div className="mt-2 flex items-center gap-2">
                            {onRegenerate ? (
                              // biome-ignore lint/a11y/useSemanticElements: nested inside the card's own <button>; a real <button> here is invalid HTML nesting
                              <span
                                role="button"
                                tabIndex={0}
                                className="inline-flex items-center gap-1 rounded border border-destructive/40 px-2 py-0.5 text-2xs text-destructive hover:bg-destructive/20"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  onRegenerate(draft.id);
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    onRegenerate(draft.id);
                                  }
                                }}
                              >
                                <Zap className="h-3 w-3" />
                                {uiText('retry_942087c')}
                              </span>
                            ) : null}
                            {/* biome-ignore lint/a11y/useSemanticElements: nested inside the card's own <button>; a real <button> here is invalid HTML nesting */}
                            <span
                              role="button"
                              tabIndex={0}
                              className="inline-flex items-center gap-1 rounded border border-destructive/40 px-2 py-0.5 text-2xs text-destructive hover:bg-destructive/20"
                              onClick={(event) => {
                                event.stopPropagation();
                                clearFailure();
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  clearFailure();
                                }
                              }}
                            >
                              <X className="h-3 w-3" />
                              {uiText('clear_83b12c2')}
                            </span>
                          </div>
                        </div>
                      ) : null}

                      {/* A publish that did not go out (o3): what happened and its one action.
                          «Mover a borrador» stays in the card's context menu. */}
                      {failure ? (
                        <div
                          data-card-failure={failure.kind}
                          data-card-failure-tone={failure.tone}
                          className={cn(
                            'mt-2 rounded border px-2 py-1.5',
                            failure.tone === 'error'
                              ? 'border-destructive/30 bg-destructive/10 text-destructive'
                              : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200',
                          )}
                        >
                          <p className="text-2xs font-semibold uppercase tracking-wide">
                            {uiText(PLANNER_FAILURE_TONE_LABEL[failure.tone])}
                          </p>
                          <p className="mt-0.5 line-clamp-3 text-2xs">{failureReason}</p>
                          <div className="mt-1.5 flex">
                            <FailureActionButton
                              draft={draft}
                              failure={failure}
                              variant="card"
                              onFallback={focusEditor}
                            />
                          </div>
                        </div>
                      ) : null}

                      {saveFailed ? (
                        <p
                          data-slot="save-failed-notice"
                          className="mt-1.5 flex flex-wrap items-center gap-1.5 text-2xs text-destructive"
                        >
                          <span>{uiText('this_post_failed_to_save_b8c4301')}</span>
                          {/* biome-ignore lint/a11y/useSemanticElements: nested inside the card's own <button>; a real <button> here is invalid HTML nesting */}
                          <span
                            role="button"
                            tabIndex={0}
                            className="inline-flex items-center rounded border border-destructive/40 px-1.5 py-0.5 font-medium hover:bg-destructive/10"
                            onClick={(event) => {
                              event.stopPropagation();
                              retryDraftSaves();
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                event.stopPropagation();
                                retryDraftSaves();
                              }
                            }}
                          >
                            {uiText('recreate_draft_96eb4ef')}
                          </span>
                        </p>
                      ) : null}

                      {/* A past moment is not silently "fixed": the persist floor would move a
                          scheduled post to now + guard, so the card asks for a real time first. */}
                      {/* A post that did not go out has its own one action instead (o3). */}
                      {isPastDue && !failure ? (
                        <p
                          data-slot="past-date-notice"
                          className="mt-1.5 flex flex-wrap items-center gap-1.5 text-2xs text-warning"
                        >
                          <span>{uiText('this_date_has_passed_pick_a_new_time_f0d04d7')}</span>
                          {/* biome-ignore lint/a11y/useSemanticElements: nested inside the card's own <button>; a real <button> here is invalid HTML nesting */}
                          <span
                            role="button"
                            tabIndex={0}
                            className="inline-flex items-center rounded border border-warning/40 px-1.5 py-0.5 font-medium hover:bg-warning/10"
                            onClick={(event) => {
                              event.stopPropagation();
                              setPendingTime(draft.timeLabel);
                              setTimePickerOpen(true);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                event.stopPropagation();
                                setPendingTime(draft.timeLabel);
                                setTimePickerOpen(true);
                              }
                            }}
                          >
                            {uiText('pick_a_time_ec11634')}
                          </span>
                        </p>
                      ) : null}

                      {deliveryUnconfirmed ? (
                        <p
                          data-testid="draft-card-delivery-unconfirmed"
                          className="mt-1.5 text-2xs font-medium text-amber-700 dark:text-amber-300"
                        >
                          {uiText('deliveryUnconfirmedLabel')}
                        </p>
                      ) : null}

                      {lastPublishError ? (
                        <div className="mt-2 rounded border border-destructive/30 bg-destructive/10 px-2 py-1.5">
                          <p className="text-2xs font-semibold uppercase tracking-wide text-destructive">
                            {uiText('last_publish_failed_a078eb3')}
                          </p>
                          <PublishFailureNotice
                            reason={lastPublishError}
                            platform={platform}
                            compact
                          />
                        </div>
                      ) : null}

                      {mediaMissing ? (
                        <p
                          data-testid="draft-card-media-missing"
                          className="mt-1.5 flex flex-wrap items-center gap-1.5 @max-[14rem]/draft-card:hidden"
                        >
                          <span className="inline-flex min-w-0 items-center gap-1 text-2xs font-medium text-destructive">
                            <ImageOff aria-hidden className="size-2.5 shrink-0" />
                            <span className="truncate">{uiText('draftMedia.missing')}</span>
                          </span>
                          <CardStageAction
                            label={uiText('draftMedia.reattach')}
                            onActivate={() => beginEditingDraft(draft.id)}
                          />
                        </p>
                      ) : null}

                      {/* Media state — honest about text-only / blueprint drafts.
                        Only realized media earns the image chip; a pending draft
                        shows its storyboard (when ready) or an explicit text-only
                        state, never a fake "has media" affordance. */}
                      {isMediaGenerating ? (
                        <p className="mt-1.5 flex items-center gap-1 text-2xs font-medium text-primary/80">
                          <span
                            className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary"
                            aria-hidden
                          />
                          {uiText('generating_media_progress')}
                        </p>
                      ) : isStoryboardReady ? (
                        <div className="mt-2 space-y-1">
                          {ugc ? (
                            <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary/5 px-2 py-0.5 text-2xs font-medium text-primary">
                              {uiText.rich('sentence_59159959879c', {
                                characters: characterReferenceCount,
                                hasProducts: productReferenceCount > 0 ? 'yes' : 'no',
                                products: productReferenceCount,
                              })}
                            </span>
                          ) : null}
                          <span className="flex flex-wrap items-center gap-1.5">
                            <MediaStagePill
                              mediaStage="storyboard_ready"
                              missingReelVideo={isReelMissingVideo(draft)}
                            />
                            {draft.mediaSuggestion?.reel?.composition &&
                            onStitch &&
                            draft.backendDraftId &&
                            !isStreaming ? (
                              <CardStageAction
                                label={uiText('ready_to_render_6f40bb0')}
                                onActivate={() => onStitch(draft.id)}
                              />
                            ) : null}
                            {onRealize &&
                            openInStudio &&
                            draft.backendDraftId &&
                            !isStreaming &&
                            (!draft.mediaSuggestion?.reel?.composition ||
                              !aiStudioHandoffIssue(draft)) ? (
                              <CardStageAction
                                label={
                                  draft.mediaSuggestion?.reel?.composition
                                    ? uiText('open_in_ai_studio_2de2e41')
                                    : uiText('generate_final_media_9e103cc')
                                }
                                onActivate={() => onRealize(draft.id)}
                              />
                            ) : null}
                          </span>
                          {storyboardFrames.length > 0 && (
                            <div className="flex items-center gap-1">
                              {storyboardFrames.slice(0, 3).map((frame, index) => (
                                <div
                                  key={`${frame.storagePath ?? frame.storageUrl}-${index}`}
                                  className="relative h-9 w-9 overflow-hidden rounded border border-border/60 bg-muted/40"
                                >
                                  <Image
                                    src={frame.storageUrl as string}
                                    alt={uiText('storyboardFrameNumber', { number: index + 1 })}
                                    fill
                                    unoptimized
                                    sizes="36px"
                                    className="object-cover"
                                  />
                                </div>
                              ))}
                              {storyboardFrames.length > 3 && (
                                <span className="text-2xs font-medium text-muted-foreground/60">
                                  +{storyboardFrames.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ) : mediaStage === 'failed' ? (
                        <p className="mt-1.5">
                          <MediaStagePill mediaStage="failed" />
                        </p>
                      ) : isTextOnlyDraft && !copyGap ? (
                        // The row wraps and the sentence truncates so the action keeps its full
                        // width at the narrowest planner column — it used to render as "En…".
                        <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="min-w-0 truncate text-2xs italic text-muted-foreground/60">
                            {uiText('text_only_no_media_yet_2fac4f1')}
                          </span>
                          {onEnrich && draft.backendDraftId ? (
                            <CardStageAction
                              label={uiText('enrich_2d85f77')}
                              onActivate={() => onEnrich(draft.id)}
                            />
                          ) : null}
                        </p>
                      ) : null}

                      {/* Footer: media chip | format */}
                      <div className="mt-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          {isCarousel ? (
                            <span
                              className="inline-flex items-center gap-0.5 text-2xs text-muted-foreground/70 ml-0.5"
                              title={
                                carouselSlideCount > 1
                                  ? uiText('carouselSlideCount', { count: carouselSlideCount })
                                  : uiText('carousel_37219fb')
                              }
                            >
                              <GalleryHorizontalEnd className="h-2.5 w-2.5" />
                              {carouselSlideCount > 1 ? carouselSlideCount : null}
                            </span>
                          ) : hasRealizedMedia ? (
                            <span className="inline-flex items-center gap-0.5 text-2xs text-muted-foreground/60 ml-0.5">
                              <ImageIcon className="h-2.5 w-2.5" />
                              {realizedMediaCount > 1 ? realizedMediaCount : null}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-2xs text-muted-foreground/70 font-bold uppercase tracking-widest">
                          {draft.format}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              }
            />
          }
        />

        {/* Context menu */}
        <ContextMenuContent className="w-56">
          <ContextMenuLabel>{uiText('quick_edit_d4e63f5')}</ContextMenuLabel>
          <ContextMenuItem
            onSelect={() => {
              selectDestination(draft, onSelect);
              beginEditingDraft(draft.id);
            }}
          >
            <Pencil className="mr-2 h-3.5 w-3.5" />
            {uiText('open_in_editor_ea1d0f0')}
          </ContextMenuItem>
          {draft.status !== 'streaming' && draft.status !== 'placeholder' ? (
            <ContextMenuItem onSelect={() => setDuplicatePickerOpen(true)}>
              <Copy className="mr-2 h-3.5 w-3.5" />
              {uiText('duplicate_7abb570')}
            </ContextMenuItem>
          ) : null}
          <ContextMenuSeparator />
          {/* Platforms change in ONE place, the review panel's selector, which writes the
              group's member rows. A second list here changed only the browser's copy. */}
          <ContextMenuItem onSelect={() => selectDestination(draft, onSelect)}>
            {uiText('change_platforms_4e95a5e')}
          </ContextMenuItem>
          {QUICK_TIME_OPTIONS.map((time) => (
            <ContextMenuItem key={time} onSelect={() => changeTime(time)}>
              {uiText.rich('sentence_809ba4d35956', { v0: () => time })}
            </ContextMenuItem>
          ))}
          <ContextMenuItem
            onSelect={() => {
              setPendingTime(draft.timeLabel);
              setTimePickerOpen(true);
            }}
          >
            {uiText('time_custom_df83da4')}
          </ContextMenuItem>
          <ContextMenuItem
            title={needsTime ? uiText('scheduleTimeRequired') : undefined}
            disabled={!canMarkScheduled || isApproving || isUnscheduling}
            onSelect={() => {
              if (canMarkScheduled) void approveAndSchedule(card);
            }}
          >
            {uiText('approve_schedule_aa6cea6')}
          </ContextMenuItem>
          <ContextMenuItem
            disabled={isUnscheduling}
            onSelect={() => {
              void unschedule(card);
            }}
          >
            {uiText(card.platforms.length > 1 ? 'cancelGroupAction' : 'move_back_to_draft_00ade9c')}
          </ContextMenuItem>
          <ContextMenuSeparator />
          {onRegenerate && !draft.publishError ? (
            <ContextMenuItem onSelect={() => onRegenerate(draft.id)}>
              <Zap className="mr-2 h-3.5 w-3.5" />
              {isFailed ? uiText('retry_generation_9331330') : uiText('regenerate_1651031')}
            </ContextMenuItem>
          ) : null}
          {isFailed && !draft.publishError ? (
            <ContextMenuItem onSelect={clearFailure}>
              <X className="mr-2 h-3.5 w-3.5" />
              {uiText('clear_failure_291d2a6')}
            </ContextMenuItem>
          ) : null}
          {canPublish ? (
            <ContextMenuItem
              // A send that may be live is settled in the preview first («Ya salió» / «Publicar de nuevo»).
              disabled={
                isPublishing || publishBlockedReason !== null || failure?.kind === 'unconfirmed'
              }
              title={
                failure?.kind === 'unconfirmed'
                  ? uiText('deliveryCheckFirst')
                  : (publishBlockedReason ?? undefined)
              }
              onSelect={() => publish(card)}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="mr-2 h-3.5 w-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
              {isPublishing
                ? uiText('publishing_582e0f1')
                : publishBlockedReason
                  ? uiText('publishNeedsSetup', { destination: publishDestination })
                  : uiText('publishDestination', { destination: publishDestination })}
            </ContextMenuItem>
          ) : null}
          {openInStudio && !aiStudioHandoffIssue(draft) ? (
            <ContextMenuItem onSelect={() => openInStudio(draft.id)}>
              {uiText('open_in_ai_studio_2de2e41')}
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => requestDraftDeletion([draft.id], bulkDeleteDrafts)}
          >
            <Trash2 className="mr-2 h-3.5 w-3.5" />
            {uiText('delete_draft_4649537')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {/* Time picker popover */}
      <PopoverContent side="top" align="start" className="w-56 p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {uiText('set_posting_time_4974496')}
        </p>
        <Input
          value={pendingTime}
          onChange={(e) => {
            setPendingTime(e.target.value);
            setTimeError(null);
          }}
          placeholder={uiText('e_g_11_15_am_6ec4db4')}
          className="h-8 text-xs"
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyCustomTime();
            if (e.key === 'Escape') {
              setTimePickerOpen(false);
              setTimeError(null);
            }
          }}
          autoFocus
        />
        {timeError && <p className="mt-1 text-2xs text-destructive">{timeError}</p>}
        <div className="mt-2 flex gap-1.5">
          <Button type="button" onClick={applyCustomTime} size="xs" className="flex-1">
            {uiText('set_b6f6f3a')}
          </Button>
          <button
            type="button"
            onClick={() => {
              setTimePickerOpen(false);
              setTimeError(null);
            }}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted"
          >
            {uiText('cancel_19766ed')}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );

  const cardWithHover = showHoverPreview ? (
    // Controlled so a press-and-hold cannot pop the preview under the cursor before
    // the drag sensor's 8px threshold is crossed — the preview then swallowed the drag.
    <HoverCard
      open={isHoverPreviewOpen}
      onOpenChange={(next) => {
        if (isDragging) return;
        setIsHoverPreviewOpen(next);
      }}
      openDelay={210}
      closeDelay={120}
    >
      <HoverCardTrigger render={triggerButton} />
      <HoverCardContent
        side="right"
        align="start"
        className="w-fit p-0 border-none bg-transparent shadow-none"
      >
        <DraftHoverCardContent draft={draft} />
      </HoverCardContent>
    </HoverCard>
  ) : (
    triggerButton
  );

  return (
    <Popover open={duplicatePickerOpen} onOpenChange={setDuplicatePickerOpen}>
      <PopoverAnchor render={cardWithHover} />
      <PopoverContent side="right" align="start" className="w-auto p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {uiText('duplicate_to_ae1984e')}
        </p>
        <DuplicateDayPicker
          onSelect={(dayId) => {
            duplicateDraft(draft.id, dayId);
            setDuplicatePickerOpen(false);
          }}
          onCancel={() => setDuplicatePickerOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
