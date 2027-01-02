'use client';

// Threaded comments sidebar: open threads on the version being viewed (top-level
// + one level of replies), a collapsed "Resolved (n)" section, a collapsed
// section for threads written on OTHER versions, reply/resolve/delete actions,
// and two-way selection linkage with the stage annotations (clicking a thread
// highlights its pin; clicking a pin scrolls its thread into view).
//
// Threads from another version are deliberately pin-less: their box addresses a
// crop that is no longer on screen and their timecode addresses a cut that no
// longer exists, so they carry a version chip and a way to go look at the
// version they were written on instead of a pin that would point at nothing.
//
// Review metadata lives here too: a lock marks a comment internal (never shown
// on a share link), a globe marks one shared with share recipients, and either
// can be flipped in place; attachments preview inline; and the timed comments of
// the version on stage export as editing-app markers. #hashtags render as chips and
// filter the list; any comment takes emoji reactions.

import type { CommentVisibility, MediaComment } from '@continuum/contracts';
import {
  HASHTAG_TOKEN_PATTERN,
  parseCommentHashtags,
  splitCommentBodyForRender,
} from '@continuum/contracts';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Globe,
  Link2,
  Lock,
  PanelRight,
  RotateCcw,
  RotateCcwClock,
  SmilePlus,
  Trash2,
  X,
} from '@/components/icons';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast-imperative';
import {
  COMMENT_EXPORT_FORMATS,
  type CommentExportFormat,
  TIMELINE_STARTS,
  type TimelineStart,
} from '@/lib/library/commentExport';
import type { CommentThread, CommentThreadGroups } from '@/lib/library/comments';
import {
  type CommentAttachmentPreview,
  commentExportHref,
  displayNameFromEmail,
  downloadFromRoute,
  editorViewHref,
  initialsFor,
  listCommentAttachmentPreviews,
  patchCommentMetadata,
  type ReactionSummary,
} from '@/lib/library/comments';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { cn } from '@/lib/utils';
import { AttachmentPreviewList } from '../review/AttachmentPreviewList';
import { formatStageRange, useTimecodeDisplay } from '../review/timecodeDisplay';
import { useAssetTiming } from '../review/useAssetTiming';
import { CommentComposer, type ComposerExtras } from './CommentComposer';

type Props = {
  /** Brand context enables @mention autocomplete in reply composers. */
  brandId?: string;
  /** Threads written on the version currently on the stage. Only these carry pins. */
  threads: CommentThreadGroups;
  pinLabels: Map<string, string>;
  /** Threads written on any other version, oldest first. */
  otherVersionThreads: CommentThread[];
  otherVersionCommentCount: number;
  /** versionId → display label ("v1"), for the chip on an other-version thread. */
  versionLabels: ReadonlyMap<string, string>;
  /** Whether the stage is on the head, which decides if "other" means "earlier". */
  viewingHead: boolean;
  onViewVersion: (versionId: string) => void;
  selectedId: string | null;
  onSelectThread: (root: MediaComment) => void;
  currentUserId: string | null;
  pendingIds: ReadonlySet<string>;
  posting: boolean;
  loading: boolean;
  onReply: (parentId: string, body: string, extras?: ComposerExtras) => void;
  onResolve: (commentId: string, resolved: boolean) => void;
  onDelete: (commentId: string) => void;
  commentHref?: (comment: MediaComment) => string;
  /** Emoji reactions by comment id; with onReact, every comment offers them. */
  reactions?: ReadonlyMap<string, ReactionSummary[]>;
  onReact?: (commentId: string, emoji: string) => void;
};

const QUICK_REACTIONS = ['👍', '❤️', '🎉', '😂', '👀', '✅'] as const;

type Reacting = {
  reactions?: ReadonlyMap<string, ReactionSummary[]>;
  onReact?: (commentId: string, emoji: string) => void;
};

function ReactionBar({ commentId, reacting }: { commentId: string; reacting: Reacting }) {
  const translateUi = useUiTranslations('library');

  const { reactions, onReact } = reacting;
  if (!onReact) return null;
  const summaries = reactions?.get(commentId) ?? [];
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1 pl-8" data-reactions-for={commentId}>
      {summaries.map((summary) => (
        <button
          key={summary.emoji}
          type="button"
          data-testid="reaction-chip"
          data-emoji={summary.emoji}
          data-count={summary.count}
          aria-pressed={summary.mine}
          aria-label={`${summary.emoji} ${summary.count}${summary.mine ? translateUi('including_you_1277b434') : ''}`}
          onClick={() => onReact(commentId, summary.emoji)}
          className={cn(
            'flex h-6 items-center gap-1 rounded-full border px-1.5 text-xs tabular-nums transition-colors',
            summary.mine
              ? 'border-primary/50 bg-primary/10 text-foreground'
              : 'border-border bg-background text-muted-foreground hover:bg-muted',
          )}
        >
          <span>{summary.emoji}</span>
          {summary.count}
        </button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={translateUi('add_a_reaction_4ae871eb')}
              data-testid="reaction-add"
              className="flex h-6 items-center rounded-full px-1 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground"
            >
              <SmilePlus className="size-3.5" />
            </button>
          }
        />
        <DropdownMenuContent align="start" className="flex min-w-0 gap-0.5 p-1">
          {QUICK_REACTIONS.map((emoji) => (
            <DropdownMenuItem
              key={emoji}
              data-emoji={emoji}
              className="px-1.5 text-base"
              onSelect={() => onReact(commentId, emoji)}
            >
              {emoji}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// Plain text with its #tags pulled out as chips. The pattern (mirrored from the
// database trigger) consumes the character before the '#', so a tag's start is
// found from the end of the match.
function TextWithHashtags({ text }: { text: string }) {
  const parts: Array<{ text: string } | { tag: string; raw: string }> = [];
  let cursor = 0;
  for (const match of text.matchAll(HASHTAG_TOKEN_PATTERN)) {
    const raw = `#${match[1]}`;
    const start = (match.index ?? 0) + match[0].length - raw.length;
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push({ tag: match[1].toLowerCase(), raw });
    cursor = start + raw.length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return (
    <>
      {parts.map((part, index) =>
        'tag' in part ? (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a pure derived split of an immutable string
            key={index}
            data-hashtag={part.tag}
            className="rounded bg-sky-500/10 px-0.5 font-medium text-sky-700 dark:text-sky-300"
          >
            {part.raw}
          </span>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: same derived-split rationale
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

// A comment just posted comes back without the database's hashtags (the trigger fills
// them on the row), so it is parsed the same way the trigger does until realtime brings them.
function threadHashtags(thread: CommentThread): string[] {
  return [thread.root, ...thread.replies].flatMap(
    (comment) => comment.hashtags ?? parseCommentHashtags(comment.body),
  );
}

function authorLabel(comment: MediaComment): string {
  return comment.authorName ?? displayNameFromEmail(comment.authorEmail) ?? 'Member';
}

// Mention tokens render as chips; everything else stays verbatim text.
function CommentBodyText({ body }: { body: string }) {
  const segments = splitCommentBodyForRender(body);
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'text' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are a pure derived split of an immutable string
          <TextWithHashtags key={index} text={segment.text} />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: same derived-split rationale
          <span key={index} className="rounded bg-primary/10 px-0.5 font-medium text-primary">
            @{segment.label}
          </span>
        ),
      )}
    </>
  );
}

function VisibilityMark({ visibility }: { visibility: CommentVisibility }) {
  const translateUi = useUiTranslations('library');

  if (visibility === 'internal') {
    return (
      <Lock
        data-testid="comment-internal-lock"
        aria-label={translateUi('internal_hidden_from_share_links_c8306b7d')}
        className="size-3 shrink-0 text-muted-foreground"
      />
    );
  }
  return (
    <Globe
      data-testid="comment-shared-mark"
      aria-label={
        visibility === 'external'
          ? translateUi('from_a_share_link_reviewer_14747617')
          : translateUi('shown_on_share_links_03ff017a')
      }
      className="size-3 shrink-0 text-primary"
    />
  );
}

const TIMELINE_HOUR_LABEL = '01:00:00:00';

// FCPXML and OTIO read the same in every language; the rest carry a translated hint.
const EXPORT_LABELS: Record<
  CommentExportFormat,
  | { key: 'commentExportCsv' | 'commentExportEdl' | 'commentExportPremiere' | 'commentExportVtt' }
  | { text: string }
> = {
  csv: { key: 'commentExportCsv' },
  edl: { key: 'commentExportEdl' },
  fcpxml: { text: 'FCPXML (Final Cut Pro)' },
  premiere: { key: 'commentExportPremiere' },
  otio: { text: 'OTIO (OpenTimelineIO: Resolve, Avid, Hiero)' },
  vtt: { key: 'commentExportVtt' },
};

// Attachments are Library assets; previews are signed on demand and cached per
// comment for the life of the card.
function CommentAttachments({ brandId, comment }: { brandId?: string; comment: MediaComment }) {
  const [previews, setPreviews] = useState<CommentAttachmentPreview[] | null>(null);
  const ids = comment.attachments.map((attachment) => attachment.assetId).join(',');

  useEffect(() => {
    if (!brandId || !ids) return;
    let cancelled = false;
    listCommentAttachmentPreviews(brandId, ids.split(','))
      .then((result) => {
        if (!cancelled) setPreviews(result);
      })
      .catch((error: unknown) => {
        console.error('[CommentThreads] attachment previews failed', error);
        if (!cancelled) setPreviews([]);
      });
    return () => {
      cancelled = true;
    };
  }, [brandId, ids]);

  if (!ids) return null;
  if (previews === null) {
    return <Skeleton className="mt-1.5 h-16 w-28 rounded-md" />;
  }
  return <AttachmentPreviewList previews={previews} />;
}

function CommentBody({
  brandId,
  comment,
  pinLabel,
  pending,
}: {
  brandId?: string;
  comment: MediaComment;
  pinLabel?: string;
  pending: boolean;
}) {
  const currentUiLocale = useUiLocale();

  const name = authorLabel(comment);
  return (
    <div
      className={cn('flex gap-2.5', pending && 'opacity-60')}
      data-comment-id={comment.id}
      data-visibility={comment.visibility ?? 'internal'}
    >
      <Avatar className="size-6 shrink-0">
        <AvatarFallback className="text-2xs font-medium">{initialsFor(name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-xs font-medium">{name}</span>
          <VisibilityMark visibility={comment.visibility ?? 'internal'} />
          <span className="shrink-0 text-2xs text-muted-foreground/70">
            {formatRelativeTime(comment.createdAt, undefined, currentUiLocale)}
          </span>
          {pinLabel && (
            <span className="ml-auto shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-2xs font-semibold tabular-nums text-primary">
              {pinLabel}
            </span>
          )}
        </div>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">
          <CommentBodyText body={comment.body} />
        </p>
        <CommentAttachments brandId={brandId} comment={comment} />
      </div>
    </div>
  );
}

function ThreadCard({
  brandId,
  thread,
  pinLabel,
  versionLabel,
  onViewVersion,
  selected,
  resolved,
  currentUserId,
  pendingIds,
  posting,
  onSelect,
  onReply,
  onResolve,
  onDelete,
  href,
  reacting,
}: {
  reacting: Reacting;
  brandId?: string;
  thread: CommentThread;
  pinLabel?: string;
  /** Set only for a thread written on a version other than the one on stage. */
  versionLabel?: string;
  onViewVersion?: () => void;
  selected: boolean;
  resolved: boolean;
  currentUserId: string | null;
  pendingIds: ReadonlySet<string>;
  posting: boolean;
  onSelect: () => void;
  onReply: (body: string, extras?: ComposerExtras) => void;
  onResolve: (resolved: boolean) => void;
  onDelete: (commentId: string) => void;
  href?: string;
}) {
  const translateUi = useUiTranslations('library');

  const [replying, setReplying] = useState(false);
  const [copied, setCopied] = useState(false);
  // Held until realtime echoes the row back, so the lock flips on click.
  const [visibilityOverride, setVisibilityOverride] = useState<CommentVisibility | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const rootVisibility = visibilityOverride ?? thread.root.visibility ?? 'internal';
  const root = { ...thread.root, visibility: rootVisibility };

  // Drop the optimistic value once the server confirms it — not on any change: a
  // late realtime echo of an EARLIER toggle would otherwise show the stale state,
  // and the next click would write the opposite of what the reviewer sees.
  useEffect(() => {
    setVisibilityOverride((current) => (current === thread.root.visibility ? null : current));
  }, [thread.root.visibility]);

  const toggleVisibility = () => {
    if (!brandId || rootVisibility === 'external') return;
    const next = rootVisibility === 'internal' ? 'shared' : 'internal';
    setVisibilityOverride(next);
    patchCommentMetadata({ brandId, commentId: thread.root.id, visibility: next }).catch(
      (error: unknown) => {
        setVisibilityOverride(null);
        toast.error(
          translateUi('could_not_change_who_sees_this_comm_3ac9eda5', {
            value0: String((error as Error).message),
          }),
        );
      },
    );
  };

  useEffect(() => {
    if (selected) cardRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected]);

  return (
    <div
      ref={cardRef}
      data-thread-id={thread.root.id}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'group rounded-lg border p-2.5 transition-colors',
        selected ? 'border-primary/50 bg-primary/5' : 'border-border/60 bg-card',
        resolved && 'opacity-75',
      )}
    >
      {versionLabel ? (
        <div className="mb-1.5 flex items-center gap-1.5">
          <span className="rounded bg-muted px-1.5 py-0.5 text-2xs font-medium tabular-nums text-muted-foreground">
            {versionLabel}
          </span>
          {onViewVersion ? (
            <button
              type="button"
              onClick={onViewVersion}
              className="text-2xs text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
            >
              {' '}
              {translateUi('view_dcc839a4')} {versionLabel}
            </button>
          ) : null}
        </div>
      ) : null}

      <button type="button" className="w-full text-left" onClick={onSelect}>
        <CommentBody
          brandId={brandId}
          comment={root}
          pinLabel={pinLabel}
          pending={pendingIds.has(thread.root.id)}
        />
      </button>
      <ReactionBar commentId={thread.root.id} reacting={reacting} />

      {thread.replies.length > 0 && (
        <div className="mt-2 flex flex-col gap-2 border-l border-border/60 pl-3">
          {thread.replies.map((reply) => (
            <div key={reply.id} className="flex items-start gap-1">
              <div className="min-w-0 flex-1">
                <CommentBody brandId={brandId} comment={reply} pending={pendingIds.has(reply.id)} />
                <ReactionBar commentId={reply.id} reacting={reacting} />
              </div>
              {currentUserId && reply.createdBy === currentUserId && (
                <button
                  type="button"
                  aria-label={translateUi('delete_reply_311c9f3d')}
                  title={translateUi('delete_reply_311c9f3d')}
                  onClick={() => onDelete(reply.id)}
                  className="shrink-0 p-1 text-muted-foreground/40 opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                >
                  <Trash2 className="size-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-1.5 flex items-center gap-0.5">
        {!resolved && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-2xs text-muted-foreground"
            onClick={() => setReplying((v) => !v)}
          >
            {' '}
            {translateUi('reply_c253f451')}
          </Button>
        )}
        {href ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-2xs text-muted-foreground"
            onClick={() => {
              void navigator.clipboard.writeText(href).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? <Check className="size-3" /> : <Link2 className="size-3" />}
            {copied ? translateUi('copied_8d525e5f') : translateUi('copy_link_dbf362d4')}
          </Button>
        ) : null}
        {brandId && rootVisibility !== 'external' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="comment-visibility-switch"
            data-visibility-state={rootVisibility}
            className="h-6 px-1.5 text-2xs text-muted-foreground"
            onClick={toggleVisibility}
            title={
              rootVisibility === 'internal'
                ? translateUi('show_this_comment_to_share_link_rev_11eb9f63')
                : translateUi('hide_this_comment_from_share_links_b4e1cbf1')
            }
          >
            {rootVisibility === 'internal' ? (
              <Globe className="size-3" />
            ) : (
              <Lock className="size-3" />
            )}
            {rootVisibility === 'internal'
              ? translateUi('share_29887a5f')
              : translateUi('make_internal_6872c95f')}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-2xs text-muted-foreground"
          onClick={() => onResolve(!resolved)}
        >
          {resolved ? <RotateCcw className="size-3" /> : <CircleCheck className="size-3" />}
          {resolved ? translateUi('reopen_a886d1dc') : translateUi('resolve_c8f193b3')}
        </Button>
        {currentUserId && thread.root.createdBy === currentUserId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto h-6 px-1.5 text-2xs text-muted-foreground hover:text-destructive"
            onClick={() => onDelete(thread.root.id)}
          >
            <Trash2 className="size-3" /> {translateUi('delete_e2d0a549')}
          </Button>
        )}
      </div>

      {replying && !resolved && (
        <div className="mt-1.5">
          <CommentComposer
            placeholder={translateUi('reply_772fa553')}
            submitLabel={translateUi('reply_c253f451')}
            busy={posting}
            autoFocus
            brandId={brandId}
            reviewOptions={Boolean(brandId)}
            onSubmit={(body, extras) => {
              onReply(body, extras);
              setReplying(false);
            }}
            onCancel={() => setReplying(false)}
          />
        </div>
      )}
    </div>
  );
}

function SectionToggle({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex items-center gap-1 px-1 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
      {children}
    </button>
  );
}

export function CommentThreads({
  brandId,
  threads,
  pinLabels,
  otherVersionThreads,
  otherVersionCommentCount,
  versionLabels,
  viewingHead,
  onViewVersion,
  selectedId,
  onSelectThread,
  currentUserId,
  pendingIds,
  posting,
  loading,
  onReply,
  onResolve,
  onDelete,
  commentHref,
  reactions,
  onReact,
}: Props) {
  const translateUi = useUiTranslations('library');

  const reacting: Reacting = { reactions, onReact };
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [showOtherVersions, setShowOtherVersions] = useState(false);
  const [timeline, setTimeline] = useState<TimelineStart>('hour');

  // The version on stage, read off its own threads (a legacy row with no pin
  // is the head's, which the export and timing routes resolve when none is named).
  const currentRoots = [...threads.open, ...threads.resolved].map((thread) => thread.root);
  const timedRoot = currentRoots.find((root) => root.annotation?.kind === 'time');

  // In timecode or frame mode the labels come from the file's own timing; until it
  // arrives (or for a still) the stage's m:ss labels stand.
  const timecodeMode = useTimecodeDisplay();
  const timing = useAssetTiming(
    timecodeMode !== 'clock' && brandId && timedRoot
      ? { brandId, assetId: timedRoot.assetId, versionId: timedRoot.versionId ?? null }
      : null,
  );
  const labelFor = (root: MediaComment): string | undefined => {
    const annotation = root.annotation;
    if (timecodeMode === 'clock' || !timing || annotation?.kind !== 'time') {
      return pinLabels.get(root.id);
    }
    return formatStageRange(
      annotation.timeMs,
      annotation.endMs ?? null,
      timecodeMode,
      timing.frameRate,
      { startFrame: timing.startFrame, dropFrame: timing.dropFrame },
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-2 p-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 rounded-lg" />
        ))}
      </div>
    );
  }

  const currentCount = threads.open.length + threads.resolved.length;
  const allTags = [
    ...new Set(
      [...threads.open, ...threads.resolved, ...otherVersionThreads].flatMap(threadHashtags),
    ),
  ].sort();
  const activeTag = tagFilter && allTags.includes(tagFilter) ? tagFilter : null;
  const tagged = (list: CommentThread[]) =>
    activeTag ? list.filter((thread) => threadHashtags(thread).includes(activeTag)) : list;
  const openShown = tagged(threads.open);
  const resolvedShown = tagged(threads.resolved);
  const otherShown = tagged(otherVersionThreads);

  if (currentCount === 0 && otherVersionThreads.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
        <p className="text-sm text-muted-foreground">{translateUi('no_comments_yet_b7cba957')}</p>
        <p className="text-xs text-muted-foreground/60">
          {translateUi('drag_on_the_image_or_pin_a_moment_i_6602d891')}
        </p>
      </div>
    );
  }

  const otherVersionsLabel = translateUi('otherVersionComments', {
    count: otherVersionCommentCount,
    viewingHead: viewingHead ? 'yes' : 'no',
  });

  return (
    <div className="flex flex-col gap-2 p-3">
      {currentCount === 0 && (
        <p className="px-1 py-2 text-xs text-muted-foreground">
          {translateUi('no_comments_on_this_version_yet_75f2b19f')}
        </p>
      )}

      {brandId && timedRoot ? (
        <div className="flex justify-end gap-1">
          <a
            href={editorViewHref({
              brandId,
              assetId: timedRoot.assetId,
              versionId: timedRoot.versionId ?? null,
            })}
            target="continuum-editor-view"
            rel="noreferrer"
            data-testid="editor-view-link"
            title={translateUi('open_a_compact_comment_list_to_keep_8e9350db')}
            className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-2xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <PanelRight className="size-3" /> {translateUi('editor_view_1d183389')}
          </a>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-2xs text-muted-foreground"
                  aria-label={translateUi('export_comments_as_markers_364ffdbf')}
                >
                  <ArrowDownToLine className="size-3" /> {translateUi('export_markers_87f171d6')}
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{translateUi('timeline_starts_at_3579fbaa')}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={timeline}
                  onValueChange={(value) => setTimeline(value as TimelineStart)}
                >
                  {TIMELINE_STARTS.map((start) => (
                    <DropdownMenuRadioItem
                      key={start}
                      value={start}
                      className="text-xs"
                      data-timeline-start={start}
                    >
                      {start === 'hour'
                        ? TIMELINE_HOUR_LABEL
                        : translateUi('commentTimelineClipTimecode')}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              {COMMENT_EXPORT_FORMATS.map((format) => (
                <DropdownMenuItem
                  key={format}
                  className="text-xs"
                  data-export-format={format}
                  onSelect={() => {
                    downloadFromRoute(
                      commentExportHref({
                        brandId,
                        assetId: timedRoot.assetId,
                        versionId: timedRoot.versionId ?? null,
                        format,
                        timeline,
                      }),
                    ).catch((error: unknown) =>
                      toast.error(
                        translateUi('export_failed_value0_7abcae8b', {
                          value0: String((error as Error).message),
                        }),
                      ),
                    );
                  }}
                >
                  {'key' in EXPORT_LABELS[format]
                    ? translateUi(EXPORT_LABELS[format].key)
                    : EXPORT_LABELS[format].text}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}

      {allTags.length > 0 ? (
        <div data-testid="hashtag-filter" className="flex flex-wrap items-center gap-1">
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              data-hashtag={tag}
              aria-pressed={activeTag === tag}
              onClick={() => setTagFilter((current) => (current === tag ? null : tag))}
              className={cn(
                'flex h-6 items-center gap-0.5 rounded-full border px-2 text-2xs font-medium transition-colors',
                activeTag === tag
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-border text-muted-foreground hover:bg-muted',
              )}
            >
              #{tag}
              {activeTag === tag ? <X className="size-3" aria-hidden /> : null}
            </button>
          ))}
        </div>
      ) : null}

      {openShown.map((thread) => (
        <ThreadCard
          reacting={reacting}
          key={thread.root.id}
          brandId={brandId}
          thread={thread}
          pinLabel={labelFor(thread.root)}
          selected={selectedId === thread.root.id}
          resolved={false}
          currentUserId={currentUserId}
          pendingIds={pendingIds}
          posting={posting}
          onSelect={() => onSelectThread(thread.root)}
          onReply={(body, extras) => onReply(thread.root.id, body, extras)}
          onResolve={(resolved) => onResolve(thread.root.id, resolved)}
          onDelete={onDelete}
          href={commentHref?.(thread.root)}
        />
      ))}

      {resolvedShown.length > 0 && (
        <>
          <SectionToggle open={showResolved} onToggle={() => setShowResolved((v) => !v)}>
            {' '}
            {translateUi('resolved_cb78a242')}
            {resolvedShown.length})
          </SectionToggle>
          {showResolved &&
            resolvedShown.map((thread) => (
              <ThreadCard
                reacting={reacting}
                key={thread.root.id}
                brandId={brandId}
                thread={thread}
                pinLabel={labelFor(thread.root)}
                selected={selectedId === thread.root.id}
                resolved
                currentUserId={currentUserId}
                pendingIds={pendingIds}
                posting={posting}
                onSelect={() => onSelectThread(thread.root)}
                onReply={(body, extras) => onReply(thread.root.id, body, extras)}
                onResolve={(resolved) => onResolve(thread.root.id, resolved)}
                onDelete={onDelete}
                href={commentHref?.(thread.root)}
              />
            ))}
        </>
      )}

      {otherShown.length > 0 && (
        <>
          <SectionToggle open={showOtherVersions} onToggle={() => setShowOtherVersions((v) => !v)}>
            <RotateCcwClock className="size-3.5" />
            {otherVersionsLabel}
          </SectionToggle>
          {showOtherVersions &&
            otherShown.map((thread) => {
              const versionId = thread.root.versionId ?? null;
              const versionLabel = versionId ? versionLabels.get(versionId) : undefined;
              return (
                <ThreadCard
                  reacting={reacting}
                  key={thread.root.id}
                  brandId={brandId}
                  thread={thread}
                  // No pinLabel and no pin: this thread's geometry addresses
                  // bytes that are not on the stage.
                  versionLabel={versionLabel ?? translateUi('other_version_7dbd7448')}
                  onViewVersion={
                    versionId && versionLabel ? () => onViewVersion(versionId) : undefined
                  }
                  selected={selectedId === thread.root.id}
                  resolved={Boolean(thread.root.resolvedAt)}
                  currentUserId={currentUserId}
                  pendingIds={pendingIds}
                  posting={posting}
                  onSelect={() => onSelectThread(thread.root)}
                  onReply={(body, extras) => onReply(thread.root.id, body, extras)}
                  onResolve={(resolved) => onResolve(thread.root.id, resolved)}
                  onDelete={onDelete}
                  href={commentHref?.(thread.root)}
                />
              );
            })}
        </>
      )}
    </div>
  );
}
