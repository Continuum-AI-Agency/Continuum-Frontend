import {
  deriveOrganicMediaStage,
  type OrganicMediaStage,
  resolvePublishFormat,
} from '@continuum/contracts';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import {
  ArrowRight,
  Circle,
  CircleAlert,
  CircleCheck,
  Info,
  Library,
  RotateCcw,
  WandSparkles,
} from '@/components/icons';
import type {
  DraftLadder,
  LadderStep,
  LadderStepState,
} from '@/components/organic/hooks/useDraftEnrichmentLadder';
import { Button } from '@/components/ui/button';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { type ReusableMediaItem, summarizeDraftMedia } from '@/lib/organic/draftMediaSummary';
import { cn } from '@/lib/utils';
import type { OrganicCalendarDraft } from './types';

// Single source of truth for the enrichment-axis (media_stage) presentation,
// shared by the grid card and the editor so the two never drift. The publish
// axis (Draft/Scheduled/Posted) is rendered separately by the editor's
// LifecyclePill; this pill is strictly the enrichment ladder.

type StageMeta = { label: string; tone: string };

const STAGE_META: Record<OrganicMediaStage, StageMeta> = {
  text_only: {
    label: 'Text only',
    tone: 'border-border/60 bg-muted/40 text-muted-foreground/70',
  },
  storyboard_ready: {
    label: 'Blueprint ready',
    tone: 'border-primary/30 bg-primary/10 text-primary',
  },
  realizing: {
    label: 'Realizing',
    tone: 'border-primary/40 bg-primary/10 text-primary',
  },
  realized: {
    label: 'Realized',
    tone: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
  failed: {
    label: 'Media failed',
    tone: 'border-destructive/40 bg-destructive/10 text-destructive',
  },
};

/**
 * Not a media_stage of its own — the ladder position really is `storyboard_ready`. It is the one
 * case where that stage means "stuck" rather than "next step is yours", so it gets its own face.
 */
const MISSING_REEL_VIDEO_META: StageMeta = {
  label: 'No video yet',
  tone: 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400',
};

export function deriveMediaStageLabel(
  mediaStage: OrganicMediaStage,
  translate?: (key: 'mediaStage', values: { stage: string }) => string,
): string {
  return translate?.('mediaStage', { stage: mediaStage }) ?? STAGE_META[mediaStage].label;
}

// Prefer the authoritative backend column (draft.mediaStage); fall back to the
// shared contract derivation for ephemeral stream drafts not yet persisted.
export function resolveDraftMediaStage(draft: OrganicCalendarDraft): OrganicMediaStage {
  if (draft.mediaStage) return draft.mediaStage;
  return deriveOrganicMediaStage({
    publishingAssets: draft.publishingAssets,
    creative: {
      mediaSuggestion: {
        mediaStatus: draft.mediaSuggestion?.mediaStatus ?? null,
        storyboard: draft.mediaSuggestion?.storyboard ?? null,
      },
    },
  });
}

/**
 * A reel whose storyboard exists but whose video never will.
 *
 * `deriveOrganicMediaStage` reads only `mediaStatus` and `storyboard` — it never looks at
 * `mediaSuggestion.reel`. So a reel whose scene generation produced nothing renders exactly like
 * a healthy un-rendered one: "Blueprint ready", storyboard stills, the same button. The last one
 * was only noticed when its scheduled publish failed, silently, every minute for 45 minutes.
 */
export function isReelMissingVideo(draft: OrganicCalendarDraft): boolean {
  if (resolveDraftMediaStage(draft) !== 'storyboard_ready') return false;
  if (resolvePublishFormat(draft.format ?? null) !== 'REEL') return false;
  return !draft.mediaSuggestion?.reel;
}

export function MediaStagePill({
  mediaStage,
  missingReelVideo = false,
  className,
}: {
  mediaStage: OrganicMediaStage;
  /** Renders the amber "No video yet" variant — see `isReelMissingVideo`. */
  missingReelVideo?: boolean;
  className?: string;
}) {
  const uiText = useTranslations('organic');
  const meta = missingReelVideo ? MISSING_REEL_VIDEO_META : STAGE_META[mediaStage];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-3xs font-semibold uppercase tracking-wider',
        meta.tone,
        className,
      )}
    >
      {mediaStage === 'realizing' && (
        <span className="h-1 w-1 animate-pulse rounded-full bg-current" aria-hidden />
      )}
      {uiText('mediaStage', { stage: missingReelVideo ? 'missing_video' : mediaStage })}
    </span>
  );
}

const STEP_NODE_TONE: Record<LadderStepState, string> = {
  done: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  running: 'border-primary/40 bg-primary/10 text-primary',
  current: 'border-primary/40 bg-primary/5 text-primary',
  locked: 'border-border/60 bg-muted/30 text-muted-foreground/50',
  failed: 'border-destructive/40 bg-destructive/10 text-destructive',
};

function LadderStepNode({ step }: { step: LadderStep }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-3xs font-semibold uppercase tracking-wider',
        STEP_NODE_TONE[step.state],
      )}
    >
      {step.state === 'done' ? (
        <CircleCheck className="size-2.5" aria-hidden />
      ) : step.state === 'running' ? (
        <span className="h-1 w-1 animate-pulse rounded-full bg-current" aria-hidden />
      ) : step.state === 'failed' ? (
        <CircleAlert className="size-2.5" aria-hidden />
      ) : (
        <Circle className="size-2.5" aria-hidden />
      )}
      {step.label}
    </span>
  );
}

/**
 * The enrichment ladder: Copy → Blueprint → Media, with exactly one Build action on the
 * step the draft can advance to. `compact` renders progress only (the calendar card);
 * the editor renders the actionable form.
 */
export function EnrichmentLadder({
  ladder,
  compact = false,
  className,
}: {
  ladder: DraftLadder;
  compact?: boolean;
  className?: string;
}) {
  const uiText = useTranslations('organic');
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {ladder.steps.map((step, index) => (
        <React.Fragment key={step.id}>
          {index > 0 && <span className="h-px w-2 bg-border" aria-hidden />}
          <LadderStepNode step={step} />
        </React.Fragment>
      ))}

      {!compact && ladder.actionLabel && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="ml-1 h-6 px-2 text-2xs"
          disabled={ladder.isBusy || ladder.disabledReason !== null}
          onClick={ladder.run}
        >
          {ladder.disabledReason ?? ladder.actionLabel}
          {!ladder.disabledReason && <ArrowRight className="size-3" aria-hidden />}
        </Button>
      )}

      {!compact && ladder.canRewriteCopy && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-2xs text-muted-foreground"
          disabled={ladder.isBusy}
          onClick={ladder.rewriteCopy}
          title={uiText('replace_the_current_copy_with_a_fresh_generat_7e13437')}
        >
          <RotateCcw className="size-3" aria-hidden />
          {uiText('rewrite_272f25f')}
        </Button>
      )}
    </div>
  );
}

function ReusableThumb({ item }: { item: ReusableMediaItem }) {
  const uiText = useTranslations('organic');
  return (
    <div className="relative aspect-square overflow-hidden rounded-md border border-border/50 bg-muted/40">
      {item.kind === 'video' ? (
        <video
          src={`${item.url}#t=0.01`}
          preload="metadata"
          muted
          playsInline
          className="h-full w-full object-cover"
        />
      ) : (
        <Image src={item.url} alt="" fill unoptimized sizes="64px" className="object-cover" />
      )}
      {item.source === 'blueprint' && (
        <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1 py-0.5 text-center text-3xs font-semibold uppercase tracking-wide text-white">
          {uiText('blueprint_696f52e')}
        </span>
      )}
    </div>
  );
}

// The enrichment axis surfaced on the post-preview stepper: the media-stage pill,
// a glanceable inventory label ("3 images"), and a hover popover that previews the
// existing/reusable media plus reuse actions (browse the brand library/search, or
// realize from an existing blueprint). Reuse handlers are owned by the editor.
export function MediaEnrichmentSummary({
  draft,
  onReuseLibrary,
  onRealize,
  canRealize = false,
}: {
  draft: OrganicCalendarDraft;
  onReuseLibrary: () => void;
  onRealize?: () => void;
  canRealize?: boolean;
}) {
  const uiText = useTranslations('organic');
  const mediaStage = resolveDraftMediaStage(draft);
  const summary = React.useMemo(() => summarizeDraftMedia(draft, uiText), [draft, uiText]);
  // "Realize from blueprint" is a prior-stage reuse action — only meaningful when
  // a persisted blueprint exists to realize from.
  const showRealize =
    canRealize && mediaStage === 'storyboard_ready' && typeof onRealize === 'function';

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-3xs font-medium uppercase tracking-wider text-muted-foreground/50">
        {uiText('media_d357175')}
      </span>
      <MediaStagePill mediaStage={mediaStage} />
      <HoverCard openDelay={120} closeDelay={120}>
        <HoverCardTrigger
          render={
            <button
              type="button"
              aria-label={uiText('media_enrichment_details_0f8ce0e')}
              className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-1.5 py-0.5 text-3xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <span>{summary.label}</span>
              <Info className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
            </button>
          }
        />
        <HoverCardContent align="start" className="w-72 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {uiText('media_enrichment_1896f06')}
          </p>

          {summary.reusable.length > 0 ? (
            <div className="grid grid-cols-4 gap-1.5">
              {summary.reusable.slice(0, 8).map((item) => (
                <ReusableThumb key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <p className="rounded-md border border-dashed border-border/60 bg-muted/30 px-2 py-3 text-center text-2xs text-muted-foreground/70">
              {uiText('no_media_attached_yet_317dbfb')}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            {showRealize && (
              <button
                type="button"
                onClick={onRealize}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
              >
                <WandSparkles className="h-3.5 w-3.5" />
                {uiText('realize_from_blueprint_2a006d4')}
              </button>
            )}
            <button
              type="button"
              onClick={onReuseLibrary}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
            >
              <Library className="h-3.5 w-3.5" />
              {uiText('reuse_from_library_search_9214714')}
            </button>
          </div>
        </HoverCardContent>
      </HoverCard>
    </div>
  );
}
