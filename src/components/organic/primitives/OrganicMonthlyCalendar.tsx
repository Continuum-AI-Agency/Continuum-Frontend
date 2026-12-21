'use client';

import { useDroppable } from '@dnd-kit/core';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  GalleryHorizontalEnd,
  Pencil,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { formatCalendarDate, weekdayLabels } from '@/lib/organic/calendarLabels';
import { isCarouselMediaType } from '@/lib/organic/carousel';
import { useCalendarStore } from '@/lib/organic/store';
import { cn } from '@/lib/utils';
import { EMPTY_SELECTION, selectionWithin } from '../hooks/useCalendarSelection';
import { AddPostContextMenu } from './AddPostContextMenu';
import { AddPostMenu } from './AddPostMenu';
import { formatDayId, formatWallClockLabel } from './calendar-utils';
import { CardTargets, StatusDot } from './DraftCardBadges';
import { resolveDraftMediaAssetUrl } from './DraftCardMedia';
import { DraftHoverCardContent } from './DraftHoverCardContent';
import { DuplicateDayPicker } from './DuplicateDayPicker';
import { draftStatusPresentation, statusFrameClasses } from './draft-card-styles';
import { metricsPostHref } from './PlannerCell';
import { PostedContentPreview } from './PostedContentQuickLook';
import type { CreatePostOptions, PlannerPlatform } from './planner-platforms';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
  OrganicCalendarPostedContent,
} from './types';
import { useDraftDragHandle } from './useDraftDragHandle';

// Solid, and never `text-white` / `bg-slate-900`: the light theme remaps both (globals.css),
// which put foreground-navy text on a pink chip and turned the TikTok chip into a card.
const PLATFORM_CHIP_COLORS: Record<string, string> = {
  instagram: 'bg-pink-700 text-neutral-50',
  linkedin: 'bg-blue-700 text-neutral-50',
  facebook: 'bg-indigo-600 text-neutral-50',
  tiktok: 'bg-neutral-900 text-neutral-50',
  youtube: 'bg-red-700 text-neutral-50',
};

type OrganicMonthlyCalendarProps = {
  days: OrganicCalendarDay[];
  monthAnchorDate: Date;
  todayId?: string;
  platforms: PlannerPlatform[];
  postedContent: OrganicCalendarPostedContent[];
  /** Names the account in the published post's hover preview. */
  brandName?: string;
  selectedDraftId: string | null;
  /** The multi-selection, so a shift-click on a chip can extend it and a bulk drag can
      move the whole set — the same contract the week grid already honours. */
  selectedDraftIds?: string[];
  /** The published post open in the preview, if any; its chip reads as pressed. */
  selectedPostId?: string | null;
  onSelectDraft: (id: string) => void;
  onSelectPost: (post: OrganicCalendarPostedContent, metricsHref: string | null) => void;
  onToggleSelection?: (id: string) => void;
  onCreatePost: (options: CreatePostOptions) => void;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onRegenerate?: (draftId: string) => void;
  onDeleteDraft?: (draftId: string) => void;
};

function buildMonthGrid(weekStart: Date): Date[] {
  const month = weekStart.getMonth();
  const year = weekStart.getFullYear();

  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const gridStart = new Date(firstDay);
  gridStart.setDate(1 - startOffset);

  const lastDay = new Date(year, month + 1, 0);
  const endOffset = 6 - lastDay.getDay();
  const totalDays = startOffset + lastDay.getDate() + endOffset;

  const cells: Date[] = [];
  for (let i = 0; i < totalDays; i++) {
    const cell = new Date(gridStart);
    cell.setDate(gridStart.getDate() + i);
    cells.push(cell);
  }
  return cells;
}

const DraftChip = React.memo(function DraftChip({
  draft,
  solo,
  isSelected,
  isMultiSelected,
  onSelect,
  onToggleSelection,
  onRegenerate,
  onDelete,
}: {
  draft: OrganicCalendarDraft;
  solo: boolean;
  isSelected: boolean;
  isMultiSelected: boolean;
  onSelect: (id: string) => void;
  onToggleSelection?: (id: string) => void;
  onRegenerate?: (id: string) => void;
  onDelete?: (id: string) => void;
}) {
  const uiText = useTranslations('organic');
  const locale = useLocale();
  // A month can have 42 cells. Reuse available stills here and let hover refresh missing media.
  const cover = solo ? resolveDraftMediaAssetUrl(draft) : null;
  const [failedCover, setFailedCover] = React.useState<string | null>(null);
  const platform = draft.platforms[0] ?? 'instagram';
  const beginEditingDraft = useCalendarStore((state) => state.beginEditingDraft);
  const duplicateDraft = useCalendarStore((state) => state.duplicateDraft);
  const [duplicatePickerOpen, setDuplicatePickerOpen] = React.useState(false);
  const chipRef = React.useRef<HTMLDivElement | null>(null);
  const { setNodeRef, listeners, setActivatorNodeRef, activatorAttributes, isDragging, style } =
    useDraftDragHandle(draft.id);
  const [isPreviewOpen, setIsPreviewOpen] = React.useState(false);
  const { label: statusLabel } = draftStatusPresentation(draft.status, uiText);
  const saveFailed = useCalendarStore((state) => state.saveFailedDraftIds.includes(draft.id));

  // Drag start has to close an open preview, not merely refuse to open a new one: the
  // 272px card otherwise sits under the cursor for the whole drag.
  React.useEffect(() => {
    if (isDragging) setIsPreviewOpen(false);
  }, [isDragging]);

  return (
    <HoverCard
      open={isPreviewOpen}
      onOpenChange={(next) => {
        if (isDragging) return;
        setIsPreviewOpen(next);
      }}
      openDelay={180}
      closeDelay={100}
    >
      <ContextMenu>
        <HoverCardTrigger
          render={
            <ContextMenuTrigger
              render={
                // The wrapper is what moves; the button is the one tab stop and the drag
                // activator (see useDraftDragHandle).
                <div
                  ref={(node) => {
                    setNodeRef(node);
                    chipRef.current = node;
                  }}
                  style={style}
                  className={isDragging ? 'cursor-grabbing' : 'cursor-grab'}
                  {...listeners}
                >
                  <button
                    type="button"
                    ref={setActivatorNodeRef}
                    {...activatorAttributes}
                    onFocus={(event) => {
                      if (!isDragging && event.currentTarget.matches(':focus-visible'))
                        setIsPreviewOpen(true);
                    }}
                    onBlur={() => setIsPreviewOpen(false)}
                    data-draft-id={draft.id}
                    data-draft-card=""
                    data-group-id={draft.groupId ?? undefined}
                    data-backend-draft-id={draft.backendDraftId}
                    aria-pressed={isSelected || isMultiSelected}
                    onClick={(e) => {
                      e.stopPropagation();
                      // A drag ends in a click on the chip it started from. Un-guarded, every
                      // month-view drag also swapped the preview panel — which is exactly why
                      // the month grid felt like it had no drag and drop at all.
                      if (isDragging) return;
                      setIsPreviewOpen(false);
                      if (e.shiftKey && onToggleSelection) {
                        onToggleSelection(draft.id);
                        return;
                      }
                      onSelect(draft.id);
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-xs font-medium leading-tight transition-opacity hover:opacity-80',
                      solo
                        ? 'min-h-11 flex-wrap justify-center gap-1 rounded-lg border border-border/70 bg-background p-0.5 shadow-xs hover:border-primary/50 hover:opacity-100 @[58px]/day:justify-between @[58px]/day:p-1 @[100px]/day:p-1.5'
                        : '',
                      !solo && statusFrameClasses(platform, draft.status, 'chip'),
                      // `primary`: Tailwind emits no `*-brand-primary` utilities (the token is
                      // declared in :root, not @theme), so these rings drew in currentColor.
                      isSelected && 'ring-1 ring-primary ring-offset-1',
                      isMultiSelected && !isSelected && 'ring-1 ring-primary/50',
                      saveFailed && !isSelected && 'ring-1 ring-destructive/60',
                    )}
                    // Keep status available on dense days where only the dot and platform fit.
                    title={`${saveFailed ? uiText('this_post_failed_to_save_open_it_to_recreate_cdc7e1a') : statusLabel} · ${draft.title || uiText('untitled_f59ab8d')}`}
                    data-save-failed={saveFailed ? '' : undefined}
                  >
                    {cover && cover !== failedCover && !cover.startsWith('data:') && (
                      <Image
                        unoptimized
                        width={144}
                        height={80}
                        loading="lazy"
                        alt=""
                        draggable={false}
                        src={cover}
                        onError={() => setFailedCover(cover)}
                        className="h-9 w-full rounded-md object-cover @[58px]/day:h-11 @[100px]/day:h-14"
                      />
                    )}
                    {saveFailed ? (
                      <AlertTriangle className="size-3 shrink-0 text-destructive" aria-hidden />
                    ) : (
                      <StatusDot status={draft.status} />
                    )}
                    {solo && draft.timeLabel && (
                      <span className="sr-only text-[11px] tabular-nums text-muted-foreground @[96px]/day:not-sr-only @[96px]/day:flex-1">
                        {formatWallClockLabel(draft.timeLabel, locale)}
                      </span>
                    )}
                    <span
                      className={cn(
                        'min-w-0 truncate',
                        solo
                          ? 'sr-only order-last @[58px]/day:not-sr-only @[58px]/day:w-full'
                          : 'flex-1',
                      )}
                    >
                      {draft.title || uiText('untitled_f59ab8d')}
                    </span>
                    <CardTargets draft={draft} className="max-w-[50%] text-3xs font-normal" />
                  </button>
                </div>
              }
            />
          }
        />
        <ContextMenuContent className="w-48">
          <ContextMenuItem onSelect={() => beginEditingDraft(draft.id)}>
            <Pencil className="mr-2 h-3.5 w-3.5" />
            {uiText('open_in_editor_ea1d0f0')}
          </ContextMenuItem>
          {draft.status !== 'streaming' && draft.status !== 'placeholder' ? (
            <ContextMenuItem onSelect={() => setDuplicatePickerOpen(true)}>
              <Copy className="mr-2 h-3.5 w-3.5" />
              {uiText('duplicate_7abb570')}
            </ContextMenuItem>
          ) : null}
          {onRegenerate && draft.status !== 'streaming' && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => onRegenerate(draft.id)}>
                <Zap className="mr-2 h-3.5 w-3.5" />
                {draft.status === 'failed'
                  ? uiText('retry_generation_9331330')
                  : uiText('regenerate_1651031')}
              </ContextMenuItem>
            </>
          )}
          {onDelete && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => onDelete(draft.id)}
              >
                <Trash2 className="mr-2 h-3.5 w-3.5" />
                {uiText('delete_e2d0a54')}
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
      <HoverCardContent
        side="right"
        align="start"
        className="w-fit p-0 border-none bg-transparent shadow-none"
      >
        <DraftHoverCardContent draft={draft} />
      </HoverCardContent>
      {/* Same picker as the week card's Duplicate; the chip has no room to anchor a trigger. */}
      <Popover open={duplicatePickerOpen} onOpenChange={setDuplicatePickerOpen}>
        <PopoverContent anchor={chipRef} side="right" align="start" className="w-auto p-3">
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
    </HoverCard>
  );
});

const PostedContentChip = React.memo(function PostedContentChip({
  post,
  brandName,
  isSelected,
  onSelect,
}: {
  post: OrganicCalendarPostedContent;
  brandName?: string;
  isSelected: boolean;
  onSelect: (post: OrganicCalendarPostedContent, metricsHref: string | null) => void;
}) {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const colorClass = PLATFORM_CHIP_COLORS[post.platform] ?? 'bg-emerald-700 text-neutral-50';
  const isCarousel = isCarouselMediaType(post.mediaType);
  const router = useRouter();
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const metricsHref = metricsPostHref(post);
  // Stable, so the memoised preview inside the hover card does not re-render on every open.
  const viewMetrics = React.useCallback(() => {
    if (metricsHref) router.push(metricsHref);
  }, [metricsHref, router]);

  return (
    <HoverCard open={previewOpen} onOpenChange={setPreviewOpen} openDelay={200} closeDelay={100}>
      <HoverCardTrigger
        render={
          <button
            type="button"
            data-post-id={post.id}
            aria-pressed={isSelected}
            className={cn(
              'flex w-full cursor-pointer items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-xs font-medium leading-tight opacity-90 ring-0 transition-opacity hover:opacity-100',
              colorClass,
              isSelected && 'outline-2! outline-offset-1 outline-primary!',
            )}
            onClick={(event) => {
              event.stopPropagation();
              setPreviewOpen(false);
              onSelect(post, metricsHref);
            }}
            title={isCarousel ? uiText('carouselTitle', { title: post.title }) : post.title}
          >
            <span className="shrink-0 text-2xs font-bold uppercase">
              {formatWallClockLabel(post.timeLabel, uiLocale)}
            </span>
            {isCarousel ? (
              <GalleryHorizontalEnd
                className="size-2.5 shrink-0"
                aria-label={uiText('carousel_37219fb')}
              />
            ) : null}
            <span className="truncate">{post.title}</span>
          </button>
        }
      />
      <HoverCardContent
        side="right"
        align="start"
        className="p-0 border-none bg-transparent shadow-none"
      >
        <PostedContentPreview
          post={post}
          brandName={brandName}
          onViewMetrics={metricsHref ? viewMetrics : undefined}
        />
      </HoverCardContent>
    </HoverCard>
  );
});

const EMPTY_DRAFTS: OrganicCalendarDraft[] = [];
const EMPTY_POSTS: OrganicCalendarPostedContent[] = [];

type MonthDayCellProps = {
  dayId: string;
  dayOfMonth: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isFocused: boolean;
  drafts: OrganicCalendarDraft[];
  posts: OrganicCalendarPostedContent[];
  brandName?: string;
  /** Only when the selected draft is in this day, so a click re-renders two cells, not 35. */
  selectedDraftId: string | null;
  selectedDraftIdSet: ReadonlySet<string>;
  /** Only when the opened published post is in this day, for the same reason. */
  selectedPostId: string | null;
  onFocusDay: (dayId: string) => void;
  onOpenDay: (dayId: string) => void;
  onCreatePost: (options: CreatePostOptions) => void;
  onSelectDraft: (id: string) => void;
  onSelectPost: (post: OrganicCalendarPostedContent, metricsHref: string | null) => void;
  onToggleSelection?: (id: string) => void;
  onRegenerate?: (draftId: string) => void;
  onDeleteDraft?: (draftId: string) => void;
};

/**
 * One month cell: the day's chips AND the drop target for a draft dragged onto that day.
 *
 * The droppable id reuses the week grid's grammar verbatim, minus the platform segment —
 * `parsePlannerCellId` already reads a platform-less id as "reschedule the day, leave the
 * channel alone", which is the right semantics here because a month cell spans platforms.
 *
 * Memoised on primitive and stable props, never JSX children: each cell mounts a context
 * menu and a "+" menu, and re-rendering all of them was ~1.3k component renders per click.
 */
const MonthDayCell = React.memo(function MonthDayCell({
  dayId,
  dayOfMonth,
  isCurrentMonth,
  isToday,
  isFocused,
  drafts,
  posts,
  brandName,
  selectedDraftId,
  selectedDraftIdSet,
  selectedPostId,
  onFocusDay,
  onOpenDay,
  onCreatePost,
  onSelectDraft,
  onSelectPost,
  onToggleSelection,
  onRegenerate,
  onDeleteDraft,
}: MonthDayCellProps) {
  const uiText = useTranslations('organic');
  const { setNodeRef, isOver } = useDroppable({
    id: `planner-cell::${dayId}`,
    data: { type: 'planner-cell', dayId },
  });
  const visibleDrafts = drafts.slice(0, Math.max(0, 3 - Math.min(posts.length, 2)));
  const visiblePosts = posts.slice(0, Math.max(1, 3 - visibleDrafts.length));
  const overflowCount = drafts.length + posts.length - visibleDrafts.length - visiblePosts.length;

  const cell = (
    // Clicking the cell (not a chip) focuses the day, so the toolbar "+" and the
    // right-click "New post" target it. DraftChip stops propagation. No keyboard handler
    // by design: this is a pointer shortcut to a target keyboard users reach directly —
    // every cell's own "+" already carries its dayId — so a key handler here would only
    // add a dead tab stop.
    // biome-ignore lint/a11y/noStaticElementInteractions: day-focus surface; the cell is a drop target, not a control
    // biome-ignore lint/a11y/useKeyWithClickEvents: pointer-only shortcut; the cell's "+" button is the keyboard path
    <div
      ref={setNodeRef}
      data-planner-cell={`planner-cell::${dayId}`}
      onClick={() => onFocusDay(dayId)}
      className={cn(
        '@container/day group relative min-w-0 border-b border-r border-border/60 p-0.5 last:border-r-0 @[480px]/month:p-1.5',
        !isCurrentMonth && 'opacity-40',
        isToday && 'bg-primary/[0.04]',
        isOver && 'bg-primary/10',
        isFocused && 'ring-2 ring-inset ring-primary/40',
      )}
    >
      <div className="mb-1 flex items-center justify-between">
        {isToday ? (
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-2xs font-semibold text-primary-foreground">
            {dayOfMonth}
          </span>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">{dayOfMonth}</span>
        )}
        {/* No platformKey: the workspace picks the brand's default platform,
            which a hardcoded "instagram" here would override. */}
        <AddPostMenu dayId={dayId} onCreatePost={onCreatePost} align="start">
          <button
            type="button"
            aria-label={uiText('add_post_b6d5095')}
            className="flex h-4 w-4 items-center justify-center rounded opacity-0 transition-opacity hover:bg-muted group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus className="size-3 text-muted-foreground" />
          </button>
        </AddPostMenu>
      </div>

      <div className="flex flex-col gap-0.5">
        {visibleDrafts.map((draft) => (
          <DraftChip
            key={draft.id}
            draft={draft}
            solo={drafts.length === 1 && posts.length === 0}
            isSelected={draft.id === selectedDraftId}
            isMultiSelected={selectedDraftIdSet.has(draft.id)}
            onSelect={onSelectDraft}
            onToggleSelection={onToggleSelection}
            onRegenerate={onRegenerate}
            onDelete={onDeleteDraft}
          />
        ))}
        {visiblePosts.map((post) => (
          <PostedContentChip
            key={post.id}
            post={post}
            brandName={brandName}
            isSelected={post.id === selectedPostId}
            onSelect={onSelectPost}
          />
        ))}
        {overflowCount > 0 && (
          <button
            type="button"
            data-day-overflow={dayId}
            className="rounded py-0.5 pl-1 text-left text-xs text-muted-foreground underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={uiText('showAllDayPosts', {
              count: drafts.length + posts.length,
              date: dayId,
            })}
            onClick={(event) => {
              event.stopPropagation();
              onOpenDay(dayId);
            }}
          >
            {uiText.rich('sentence_70c322a9a74f', { v0: () => overflowCount })}
          </button>
        )}
      </div>
    </div>
  );

  // Right-click on the cell offers the same create actions as its "+" menu, preset to this
  // day. No platformKey by design: the workspace picks the brand's default platform (see
  // the "+" note above).
  return (
    <AddPostContextMenu dayId={dayId} onCreatePost={onCreatePost}>
      {cell}
    </AddPostContextMenu>
  );
});

export function OrganicMonthlyCalendar({
  days,
  monthAnchorDate,
  todayId: brandTodayId,
  selectedDraftId,
  selectedDraftIds,
  selectedPostId = null,
  onSelectDraft,
  onSelectPost,
  onToggleSelection,
  onCreatePost,
  onPreviousMonth,
  onNextMonth,
  onToday,
  onRegenerate,
  onDeleteDraft,
  postedContent,
  brandName,
}: OrganicMonthlyCalendarProps) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const todayId = brandTodayId ?? formatDayId(new Date());
  const selectedDraftIdSet = React.useMemo(
    () => (selectedDraftIds?.length ? new Set(selectedDraftIds) : EMPTY_SELECTION),
    [selectedDraftIds],
  );
  const focusedDayId = useCalendarStore((state) => state.focusedDayId);
  const setFocusedDayId = useCalendarStore((state) => state.setFocusedDayId);
  const [openDayId, setOpenDayId] = React.useState<string | null>(null);
  const handleOpenDay = React.useCallback(
    (dayId: string) => {
      setFocusedDayId(dayId);
      setOpenDayId(dayId);
    },
    [setFocusedDayId],
  );

  const draftsByDayId = React.useMemo(() => {
    const map = new Map<string, OrganicCalendarDraft[]>();
    days.forEach((day) => {
      if (day.slots.length > 0) {
        map.set(day.id, day.slots);
      }
    });
    return map;
  }, [days]);

  const postedByDayId = React.useMemo(() => {
    const map = new Map<string, OrganicCalendarPostedContent[]>();
    postedContent.forEach((post) => {
      const items = map.get(post.dayId) ?? [];
      items.push(post);
      map.set(post.dayId, items);
    });
    map.forEach((items) => items.sort((a, b) => a.timestamp.localeCompare(b.timestamp)));
    return map;
  }, [postedContent]);

  const gridCells = React.useMemo(() => buildMonthGrid(monthAnchorDate), [monthAnchorDate]);

  const currentMonth = monthAnchorDate.getMonth();
  const currentYear = monthAnchorDate.getFullYear();
  const monthLabel = formatCalendarDate(new Date(currentYear, currentMonth, 1, 12), uiLocale, {
    month: 'long',
    year: 'numeric',
  });
  const dayLabels = React.useMemo(() => weekdayLabels(uiLocale), [uiLocale]);

  return (
    <div className="@container/month flex h-full min-h-0 flex-col overflow-hidden rounded-lg bg-background p-2">
      <header className="mb-2 flex shrink-0 items-center justify-between ps-1.5 pe-0.5">
        <h2 translate="no" className="text-lg font-semibold tracking-tight text-foreground">
          {monthLabel}
        </h2>
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="sm" onClick={onToday}>
            {uiText('today_2b065c7')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={onPreviousMonth}
            aria-label={uiText('previous_month_6a27695')}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={onNextMonth}
            aria-label={uiText('next_month_74e5321')}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </header>

      <div translate="no" className="grid shrink-0 grid-cols-7 border-b border-border/30 pb-1">
        {dayLabels.map((label, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the seven weekday columns are positional
            key={index}
            className="py-1 text-center text-2xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {label}
          </div>
        ))}
      </div>

      <div data-planner-scroller="month" className="min-h-0 flex-1 overflow-auto">
        {/* min-h-full gives the 1fr rows a definite height to share, so five or six weeks
            fill the region instead of stopping at 108px each over a dead band. */}
        <div
          data-planner-content="month"
          className="grid min-h-full grid-cols-7"
          style={{ gridAutoRows: 'minmax(108px, 1fr)' }}
        >
          {gridCells.map((date) => {
            const dayId = formatDayId(date);
            const drafts = draftsByDayId.get(dayId) ?? EMPTY_DRAFTS;
            const posts = postedByDayId.get(dayId) ?? EMPTY_POSTS;
            const daySelection = selectionWithin(drafts, selectedDraftId, selectedDraftIdSet);

            return (
              <MonthDayCell
                key={dayId}
                dayId={dayId}
                dayOfMonth={date.getDate()}
                isCurrentMonth={date.getMonth() === currentMonth}
                isToday={dayId === todayId}
                isFocused={dayId === focusedDayId}
                drafts={drafts}
                posts={posts}
                brandName={brandName}
                selectedDraftId={daySelection.selectedDraftId}
                selectedDraftIdSet={daySelection.selectedDraftIdSet}
                selectedPostId={
                  posts.some((post) => post.id === selectedPostId) ? selectedPostId : null
                }
                onFocusDay={setFocusedDayId}
                onOpenDay={handleOpenDay}
                onCreatePost={onCreatePost}
                onSelectDraft={onSelectDraft}
                onSelectPost={onSelectPost}
                onToggleSelection={onToggleSelection}
                onRegenerate={onRegenerate}
                onDeleteDraft={onDeleteDraft}
              />
            );
          })}
        </div>
      </div>
      <Dialog open={openDayId !== null} onOpenChange={(open) => !open && setOpenDayId(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle translate="no">
              {openDayId
                ? formatCalendarDate(openDayId, uiLocale, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                  })
                : uiText('posts_a80811c')}
            </DialogTitle>
            <DialogDescription>
              {uiText('all_planned_and_published_posts_for_this_day_8b49572')}
            </DialogDescription>
          </DialogHeader>
          {openDayId && (
            <div className="flex flex-col gap-2">
              {(draftsByDayId.get(openDayId) ?? []).map((draft) => (
                <Button
                  key={draft.id}
                  type="button"
                  variant="outline"
                  className="h-auto min-w-0 justify-start gap-2 py-2 text-left"
                  onClick={() => {
                    onSelectDraft(draft.id);
                    setOpenDayId(null);
                  }}
                >
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatWallClockLabel(draft.timeLabel, uiLocale)}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-normal break-words text-sm">
                    {draft.title || uiText('untitled_f59ab8d')}
                  </span>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-2xs">
                    {draftStatusPresentation(draft.status, uiText).label}
                  </span>
                </Button>
              ))}
              {(postedByDayId.get(openDayId) ?? []).map((post) => (
                <Button
                  key={post.id}
                  type="button"
                  variant="outline"
                  className="h-auto min-w-0 justify-start gap-2 py-2 text-left"
                  onClick={() => {
                    onSelectPost(post, metricsPostHref(post));
                    setOpenDayId(null);
                  }}
                >
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatWallClockLabel(post.timeLabel, uiLocale)}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-normal break-words text-sm">
                    {post.title}
                  </span>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-2xs">
                    {uiText('published_2ef42ec')}
                  </span>
                </Button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
