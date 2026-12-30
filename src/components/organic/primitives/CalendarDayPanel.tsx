import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { Link2, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  type CalendarDestination,
  type CalendarPostedDestination,
  destinationKey,
  selectDestination,
} from '@/lib/organic/calendarDestinations';
import { formatCalendarDate } from '@/lib/organic/calendarLabels';
import { postPlatformLabel } from '@/lib/organic/postPlatforms';
import { organicPublishFormatLabel } from '@/lib/organic/publishPresentation';
import { accountName, findAccount, usePublishAccounts } from '@/lib/organic/publishTargets';
import { formatWallClockLabel, parseTimeLabelToMinutes } from './calendar-utils';
import { DraftHoverCardContent } from './DraftHoverCardContent';
import { draftStatusPresentation } from './draft-card-styles';
import { metricsPostHref } from './PlannerCell';
import { PlatformIcon } from './PlatformSelector';
import { PostedContentPreview } from './PostedContentQuickLook';
import type { OrganicCalendarPostedContent } from './types';

type DayEntry = CalendarDestination | CalendarPostedDestination;
type SelectPost = (post: OrganicCalendarPostedContent, metricsHref: string | null) => void;

export function CalendarEntryRow({
  entry,
  brandName,
  onSelect,
  selected,
  showDate,
  groupNumber,
}: {
  entry: DayEntry;
  brandName?: string;
  onSelect: () => void;
  selected?: boolean;
  showDate?: boolean;
  groupNumber?: number;
}) {
  const uiText = useTranslations('organic');
  const locale = useLocale();
  const posted = 'source' in entry;
  const platform = posted ? entry.platform : entry.platforms[0];
  const account = findAccount(
    usePublishAccounts(),
    posted ? entry.integrationAccountId : entry.targetAccountId,
  );
  const accountLabel = account ? accountName(account) : posted ? entry.accountLabel : undefined;
  const status = posted
    ? draftStatusPresentation('published', uiText)
    : draftStatusPresentation(entry.status, uiText, entry.publishPause);
  const kind = posted ? entry.mediaType?.toLowerCase() : undefined;
  const format = !posted
    ? organicPublishFormatLabel(entry.format, uiText)
    : kind === 'shorts'
      ? uiText('shorts_3c784a1')
      : uiText('contentKindLabel', { kind: kind ?? 'post' });
  const label = platform ? postPlatformLabel(platform) : uiText('unassigned_14d33bd');

  return (
    <HoverCard openDelay={320} closeDelay={180}>
      <HoverCardTrigger
        render={
          <button
            type="button"
            data-day-entry=""
            data-post-id={posted ? entry.id : undefined}
            aria-pressed={selected}
            onClick={(event) => {
              event.stopPropagation();
              onSelect();
            }}
            className="flex w-full min-w-0 items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-accent"
          >
            <span
              translate="no"
              className="mt-0.5 flex shrink-0 flex-col text-xs font-medium tabular-nums"
            >
              {showDate &&
                posted &&
                formatCalendarDate(entry.dayId, locale, { month: 'short', day: 'numeric' })}
              <span>{formatWallClockLabel(entry.timeLabel, locale)}</span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-sm font-medium leading-snug [overflow-wrap:anywhere]">
                {entry.title}
              </span>
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                {platform && <PlatformIcon platform={platform} className="size-3.5" />}
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {label}
                  {accountLabel ? ` · ${accountLabel}` : ''}
                </span>
                <span>· {format}</span>
                <span className="ml-auto inline-flex items-center gap-1 text-foreground">
                  <span aria-hidden className={`size-1.5 rounded-full ${status.strip}`} />
                  {status.label}
                </span>
              </span>
              {groupNumber && entry.linkedGroup && (
                <span
                  data-linked-post={groupNumber}
                  className="flex items-center gap-1 text-xs text-muted-foreground"
                >
                  <Link2 aria-hidden className="size-3.5 shrink-0" />
                  <span>
                    {uiText('plannerLinkedPost', { number: groupNumber })} ·{' '}
                    {entry.linkedGroup.platforms.map(postPlatformLabel).join(' + ')}
                  </span>
                </span>
              )}
            </span>
          </button>
        }
      />
      <HoverCardContent
        side="bottom"
        align="start"
        sideOffset={4}
        collisionPadding={10}
        className="max-h-(--available-height) w-fit max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lg border-none bg-transparent p-0 shadow-sm"
      >
        {posted ? (
          <PostedContentPreview
            post={entry}
            brandName={brandName}
            className="max-h-(--available-height) max-w-full"
          />
        ) : (
          <DraftHoverCardContent draft={entry} />
        )}
      </HoverCardContent>
    </HoverCard>
  );
}

// Local layers cover the edge shadows at the start and end of the scroll range.
const scrollEdges: React.CSSProperties = {
  background: `linear-gradient(var(--popover) 40%, transparent) top / 100% 24px local no-repeat,
    linear-gradient(transparent, var(--popover) 60%) bottom / 100% 24px local no-repeat,
    linear-gradient(rgb(0 0 0 / .1), transparent) top / 100% 9px scroll no-repeat,
    linear-gradient(transparent, rgb(0 0 0 / .1)) bottom / 100% 9px scroll no-repeat`,
};

export function CalendarDayPanel({
  dayId,
  drafts,
  posts,
  brandName,
  onSelectDraft,
  onSelectPost,
}: {
  dayId: string;
  drafts: CalendarDestination[];
  posts: CalendarPostedDestination[];
  brandName?: string;
  onSelectDraft: (id: string) => void;
  onSelectPost: SelectPost;
}) {
  const uiText = useTranslations('organic');
  const common = useTranslations('common');
  const locale = useLocale();
  const mobile = useMediaQuery('(max-width: 639px), (pointer: coarse)');
  const [mode, setMode] = React.useState<'hover' | 'pinned' | null>(null);
  const count = drafts.length + posts.length;
  const date = formatCalendarDate(dayId, locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const trigger = {
    'data-day-overflow': dayId,
    'aria-label': uiText('showAllDayPosts', { count, date: dayId }),
    className:
      'min-h-6 w-full cursor-pointer rounded px-1 text-start text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-popup-open:bg-muted',
    children: uiText.rich('sentence_70c322a9a74f', { v0: () => count - 3 }),
  };
  // Numbers are local to this day, in the order each linked post first appears.
  const groupNumbers = new Map<string, number>();
  const rows = mode && (
    <div
      className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto overscroll-contain"
      style={scrollEdges}
    >
      {[...posts, ...drafts]
        .sort(
          (a, b) =>
            (parseTimeLabelToMinutes(a.timeLabel) ?? 1440) -
            (parseTimeLabelToMinutes(b.timeLabel) ?? 1440),
        )
        .map((entry) => {
          const group = entry.linkedGroup;
          if (group && !groupNumbers.has(group.id))
            groupNumbers.set(group.id, groupNumbers.size + 1);
          return (
            <CalendarEntryRow
              groupNumber={group ? groupNumbers.get(group.id) : undefined}
              key={'source' in entry ? entry.id : destinationKey(entry)}
              entry={entry}
              brandName={brandName}
              onSelect={() => {
                setMode(null);
                if ('source' in entry) onSelectPost(entry, metricsPostHref(entry));
                else selectDestination(entry, onSelectDraft);
              }}
            />
          );
        })}
    </div>
  );
  const title = (
    <>
      <span translate="no">{date}</span>
      <span className="ml-2 text-xs font-normal text-muted-foreground">
        {uiText('plannerDayCount', { count })}
      </span>
    </>
  );

  if (mobile)
    return (
      <Dialog open={mode !== null} onOpenChange={(open) => setMode(open ? 'pinned' : null)}>
        <DialogTrigger {...trigger} />
        <DialogContent
          data-planner-day={dayId}
          className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-lg p-0"
        >
          <DialogTitle className="border-b py-3 pl-3 pr-12 text-sm">{title}</DialogTitle>
          {rows}
        </DialogContent>
      </Dialog>
    );

  return (
    <Popover
      open={mode !== null}
      onOpenChange={(open, details) => {
        if (details.reason === 'trigger-hover' && mode === 'pinned') {
          details.cancel();
          return;
        }
        // Clicking a hover preview pins it even after Base UI's short click grace period.
        if (details.reason === 'trigger-press' && mode === 'hover') {
          if (!open) details.cancel();
          setMode('pinned');
          return;
        }
        setMode(open ? (details.reason === 'trigger-hover' ? 'hover' : 'pinned') : null);
      }}
    >
      <PopoverTrigger {...trigger} openOnHover delay={230} closeDelay={180} />
      <PopoverContent
        data-planner-day={dayId}
        aria-label={date}
        collisionPadding={10}
        sideOffset={5}
        initialFocus={mode === 'pinned'}
        className="flex max-h-[min(70dvh,var(--available-height))] w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-lg border-0 p-0 shadow-[0_1px_4px_rgb(0_0_0/0.09),0_8px_22px_rgb(0_0_0/0.08)] ring-1 ring-foreground/10 motion-reduce:animate-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b py-1 pl-3 pr-1">
          <h3 className="text-sm font-semibold">{title}</h3>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={common('close_7d9eb7a')}
            onClick={() => setMode(null)}
          >
            <X className="size-4" />
          </Button>
        </div>
        {rows}
      </PopoverContent>
    </Popover>
  );
}
