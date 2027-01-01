'use client';

import { type ChatMediaRef, chatMediaRefKey, chatMediaRefSchema } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import React from 'react';
import {
  BookOpen,
  ChartLine,
  FileText,
  Image,
  Lightbulb,
  Sparkles,
  Target,
  TrendingUp,
  Video,
  Workflow,
} from '@/components/icons';
import type { AgentMentionReference } from '@/lib/agent-references';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import {
  type SignedChatMediaTile,
  useChatMediaTiles,
  useNearViewport,
} from '@/lib/media/chatMediaRefs';
import { translateControlLabel } from '@/lib/ui/controlLabels';
import { cn } from '@/lib/utils';
import { ChatPreview, SourcePreviewCard } from './ChatPreview';

const URL_SPLIT_RE = /(https?:\/\/[^\s<>"]+)/;

type MentionifiedTextProps = {
  text: string;
  references?: AgentMentionReference[];
  className?: string;
  linkClassName?: string;
  /** With a brand, Library chips show a signed ≤480 px still instead of the URL they were saved with. */
  brandId?: string | null;
};

function buildMentionSplitRe(references: AgentMentionReference[]): RegExp | null {
  if (!references.length) return null;
  const tokens = [...new Set(references.map((r) => `@${r.label.trim().replace(/\s+/g, ' ')}`))];
  tokens.sort((a, b) => b.length - a.length);
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(${escaped.join('|')})`);
}

function readMetaString(meta: Record<string, unknown> | undefined, key: string): string | null {
  const value = meta?.[key];
  return typeof value === 'string' && value.trim() ? value : null;
}

function readMetaNumber(meta: Record<string, unknown> | undefined, key: string): number | null {
  const value = meta?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function typeLabel(type: AgentMentionReference['type']): string {
  switch (type) {
    case 'media_asset':
      return 'Media';
    case 'canvas_node':
      return 'Canvas';
    case 'pipeline':
      return 'Pipeline';
    case 'skill':
      return 'Skill';
    case 'document':
      return 'Document';
    case 'trend':
      return 'Trend';
    case 'event':
      return 'Event';
    case 'question':
      return 'Question';
    case 'draft':
      return 'Draft';
    case 'campaign':
      return 'Campaign';
    case 'adset':
      return 'Ad set';
    case 'creative_insight':
      return "What's Working";
    case 'organic_insight':
      return 'Insight';
    case 'kpi':
      return 'Metric';
    case 'link':
      return 'Link';
    default:
      return 'Reference';
  }
}

function TypeIcon({
  type,
  className,
}: {
  type: AgentMentionReference['type'];
  className?: string;
}) {
  const cls = cn('size-3.5 shrink-0', className);
  switch (type) {
    case 'media_asset':
      return <Image className={cls} />;
    case 'canvas_node':
    case 'pipeline':
      return <Workflow className={cls} />;
    case 'skill':
      return <Sparkles className={cls} />;
    case 'document':
      return <BookOpen className={cls} />;
    case 'trend':
    case 'event':
      return <TrendingUp className={cls} />;
    case 'question':
      return <Lightbulb className={cls} />;
    case 'draft':
      return <FileText className={cls} />;
    case 'campaign':
    case 'adset':
      return <Target className={cls} />;
    case 'creative_insight':
    case 'organic_insight':
    case 'kpi':
      return <ChartLine className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

function previewFromReference(ref: AgentMentionReference): {
  url: string | null;
  kind: 'image' | 'video' | 'canvas' | null;
} {
  const meta = ref.metadata as Record<string, unknown> | undefined;
  const url =
    readMetaString(meta, 'previewUrl') ??
    readMetaString(meta, 'thumbnailUrl') ??
    readMetaString(meta, 'signedUrl') ??
    null;
  const rawKind =
    readMetaString(meta, 'previewKind') ??
    readMetaString(meta, 'kind') ??
    readMetaString(meta, 'outputKind');
  const kind =
    rawKind === 'video' ? 'video' : rawKind === 'canvas' ? 'canvas' : url ? 'image' : null;
  return { url, kind };
}

const VIDEO_FILE = /\.(mp4|mov|m4v|webm)(\?|#|$)/i;

/** A still for a video mention, so a chip in history never fetches the video to paint itself. */
function posterFromReference(ref: AgentMentionReference): string | null {
  const meta = ref.metadata as Record<string, unknown> | undefined;
  const poster = readMetaString(meta, 'posterUrl') ?? readMetaString(meta, 'thumbnailUrl');
  return poster && !VIDEO_FILE.test(poster) ? poster : null;
}

/**
 * The still a chip may show without a signed one: a thumbnail, never a video file and never the
 * preview, which can be the original.
 */
function stillFromReference(ref: AgentMentionReference): string | null {
  const meta = ref.metadata as Record<string, unknown> | undefined;
  const still = readMetaString(meta, 'thumbnailUrl');
  return still && !VIDEO_FILE.test(still) ? still : null;
}

/** A Library chip's ref, when it names a real asset: signed like a strip tile. */
function libraryRefOf(ref: AgentMentionReference): ChatMediaRef | null {
  if (ref.type !== 'media_asset') return null;
  const assetId = readMetaString(ref.metadata as Record<string, unknown>, 'assetId') ?? ref.id;
  const parsed = chatMediaRefSchema.safeParse({ type: 'library', assetId });
  return parsed.success ? parsed.data : null;
}

type ChipStills = {
  tiles: ReadonlyMap<string, SignedChatMediaTile>;
  recover: (key: string) => void;
} | null;

function isVisualReference(ref: AgentMentionReference): boolean {
  return ref.type === 'media_asset' || ref.type === 'canvas_node';
}

function MentionHoverBody({
  reference,
  still,
  onStillError,
}: {
  reference: AgentMentionReference;
  /** A Library chip's signed still (null: none yet); undefined for any other chip. */
  still?: string | null;
  onStillError?: () => void;
}) {
  const uiText = useTranslations('common');
  const numberLocale = intlNumberLocale(useLocale());
  const meta = (reference.metadata ?? {}) as Record<string, unknown>;
  const preview = previewFromReference(reference);
  const poster = preview.kind === 'video' ? (still ?? posterFromReference(reference)) : null;
  // A Library chip's saved URL lapses within the hour: its card shows the signed still or nothing.
  const imageUrl = preview.kind === 'video' ? null : still === undefined ? preview.url : still;
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const showMedia =
    preview.kind === 'video' ? Boolean(preview.url) : Boolean(imageUrl && imageUrl !== failedUrl);
  const description =
    readMetaString(meta, 'description') ??
    readMetaString(meta, 'text') ??
    readMetaString(meta, 'recommendation') ??
    readMetaString(meta, 'performanceSummary') ??
    readMetaString(meta, 'relevanceToBrand') ??
    readMetaString(meta, 'captionPreview') ??
    readMetaString(meta, 'summary');
  const context =
    reference.type === 'draft'
      ? [
          readMetaString(meta, 'dateLabel') ?? readMetaString(meta, 'dayId'),
          readMetaString(meta, 'timeLabel'),
          Array.isArray(meta.platforms)
            ? meta.platforms.filter((p) => typeof p === 'string').join(', ')
            : null,
          readMetaString(meta, 'format'),
          readMetaString(meta, 'status'),
        ]
      : reference.type === 'canvas_node'
        ? [readMetaString(meta, 'nodeType'), readMetaString(meta, 'outputKind')]
        : [];
  const detail = context.filter(Boolean).join(' · ');
  const recommendation = readMetaString(meta, 'recommendation');
  const metricKey = readMetaString(meta, 'metricKey') ?? readMetaString(meta, 'metric');
  const metricLabel = readMetaString(meta, 'metricLabel');
  const value = readMetaNumber(meta, 'value');
  const delta = readMetaNumber(meta, 'delta') ?? readMetaNumber(meta, 'percentageChange');
  const platform = readMetaString(meta, 'platform');
  const category = readMetaString(meta, 'category');
  const severity = readMetaString(meta, 'severity');
  const kind = readMetaString(meta, 'kind');
  const surface = readMetaString(meta, 'surface');
  const intent = readMetaString(meta, 'intent');
  const tags = Array.isArray(meta.tags)
    ? (meta.tags as unknown[]).filter((t): t is string => typeof t === 'string').slice(0, 8)
    : [];
  const exemplarSnippets = Array.isArray(meta.exemplarSnippets)
    ? (meta.exemplarSnippets as unknown[])
        .filter((t): t is string => typeof t === 'string')
        .slice(0, 4)
    : [];
  const exemplarPermalinks = Array.isArray(meta.exemplarPermalinks)
    ? (meta.exemplarPermalinks as unknown[])
        .filter((t): t is string => typeof t === 'string' && t.startsWith('http'))
        .slice(0, 4)
    : [];
  const exemplarThumbnails = Array.isArray(meta.exemplarThumbnails)
    ? (meta.exemplarThumbnails as unknown[])
        .filter((t): t is string => typeof t === 'string')
        .slice(0, 4)
    : [];

  return (
    <div className="flex flex-col gap-2.5">
      {showMedia ? (
        <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-muted">
          {preview.kind === 'video' ? (
            // This body mounts only once the card opens on hover, so these bytes follow a hover.
            // With a poster it fetches none even then.
            <video
              src={preview.url ?? undefined}
              poster={poster ?? undefined}
              muted
              playsInline
              preload={poster ? 'none' : 'metadata'}
              className="h-full w-full object-cover"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- arbitrary signed/CDN URLs
            <img
              src={imageUrl ?? undefined}
              alt=""
              className="h-full w-full object-cover"
              onError={() => {
                setFailedUrl(imageUrl);
                onStillError?.();
              }}
            />
          )}
        </div>
      ) : null}

      {exemplarThumbnails.length > 0 ? (
        <div className="flex gap-1.5 overflow-x-auto">
          {exemplarThumbnails.map((thumb, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${thumb}-${i}`}
              src={thumb}
              alt=""
              className="size-12 shrink-0 rounded-md border border-border/60 object-cover"
            />
          ))}
        </div>
      ) : null}

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium leading-snug text-foreground">
            {reference.label}
          </p>
          <p className="mt-0.5 text-2xs uppercase tracking-wide text-muted-foreground">
            {translateControlLabel(typeLabel(reference.type), uiText)}
            {kind ? ` · ${kind}` : null}
            {category ? ` · ${category}` : null}
          </p>
        </div>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <TypeIcon type={reference.type} />
        </span>
      </div>

      {detail && <p className="text-xs font-medium">{detail}</p>}
      {description ? (
        <p className="line-clamp-4 text-xs leading-relaxed text-muted-foreground">{description}</p>
      ) : null}

      {recommendation && recommendation !== description ? (
        <p className="line-clamp-3 rounded-md bg-muted/60 px-2 py-1.5 text-xs leading-relaxed text-foreground/90">
          {recommendation}
        </p>
      ) : null}

      {/* KPI / metric snapshot */}
      {(reference.type === 'kpi' || metricKey || value != null || delta != null) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {intent === 'optimize_for' ? (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-2xs font-medium text-primary">
              {uiText('m_435817655d')}
            </span>
          ) : null}
          {metricLabel || metricKey ? (
            <span className="font-medium text-foreground">{metricLabel ?? metricKey}</span>
          ) : null}
          {value != null ? (
            <span className="tabular-nums text-muted-foreground">
              {value.toLocaleString(numberLocale)}
            </span>
          ) : null}
          {delta != null ? (
            <span
              className={cn(
                'tabular-nums',
                delta >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400',
              )}
            >
              {delta >= 0 ? '+' : ''}
              {delta.toFixed(1)}%
            </span>
          ) : null}
          {platform ? <span className="text-muted-foreground capitalize">{platform}</span> : null}
        </div>
      )}

      {/* What's Working / insight chips */}
      <div className="flex flex-wrap gap-1.5">
        {severity ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-2xs uppercase text-muted-foreground">
            {severity}
          </span>
        ) : null}
        {surface ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-2xs uppercase text-muted-foreground">
            {surface}
          </span>
        ) : null}
        {tags.map((tag) => (
          <span
            key={tag}
            className="rounded-md bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground"
          >
            {tag}
          </span>
        ))}
      </div>

      {exemplarSnippets.length > 0 ? (
        <div className="space-y-1 border-t border-border/60 pt-2">
          <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            {uiText('m_3ea03a4229')}
          </p>
          {exemplarSnippets.map((snippet, i) => (
            <p key={`${snippet}-${i}`} className="line-clamp-2 text-xs text-muted-foreground">
              “{snippet}”
              {exemplarPermalinks[i] ? (
                <>
                  {' '}
                  <a
                    href={exemplarPermalinks[i]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-500 underline-offset-2 hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {uiText('open_2348f99')}
                  </a>
                </>
              ) : null}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function InlineMention({
  reference,
  fallbackLabel,
  stills,
}: {
  reference?: AgentMentionReference;
  fallbackLabel: string;
  stills: ChipStills;
}) {
  const tUi = useTranslations('common');

  const label = reference?.label ?? fallbackLabel.replace(/^@/, '');
  const preview = reference ? previewFromReference(reference) : { url: null, kind: null };
  const visual = reference ? isVisualReference(reference) : false;
  const libraryRef = reference ? libraryRefOf(reference) : null;
  const libraryKey = libraryRef ? chatMediaRefKey(libraryRef) : null;
  // A chip lives in history. A Library chip shows its signed still (fresh, ≤480 px, a video's
  // poster); any other chip shows a thumbnail or its glyph, never a video file and never the
  // original: a <video> here fetched every video ever mentioned in the thread before anyone
  // hovered.
  const thumbUrl =
    stills && libraryKey
      ? (stills.tiles.get(libraryKey)?.thumbUrl ?? null)
      : !reference
        ? null
        : preview.kind === 'video'
          ? posterFromReference(reference)
          : stillFromReference(reference);
  // A lapsed URL is the glyph, not a broken image; a signed one is re-signed once first.
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const showInlineThumb = Boolean(visual && thumbUrl && thumbUrl !== failedUrl);

  const trigger = (
    <span className={cn('mention-inline', showInlineThumb && 'mention-inline--media')}>
      {showInlineThumb && thumbUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed/CDN URLs
        <img
          src={thumbUrl}
          alt=""
          className="mention-inline__thumb"
          onError={() => {
            setFailedUrl(thumbUrl);
            if (stills && libraryKey) stills.recover(libraryKey);
          }}
        />
      ) : reference ? (
        <span className="mention-inline__icon" aria-hidden>
          {preview.kind === 'video' ? (
            <Video className="size-3" />
          ) : (
            <TypeIcon type={reference.type} className="size-3" />
          )}
        </span>
      ) : null}
      <span className="mention-inline__label">{label}</span>
    </span>
  );

  if (!reference) return trigger;

  return (
    <ChatPreview
      openDelay={160}
      closeDelay={100}
      className="w-80 max-w-[calc(100vw-1.5rem)] [overflow-wrap:anywhere]"
      trigger={
        <button
          type="button"
          className="inline-flex min-w-0 max-w-full rounded-sm border-0 bg-transparent p-0 text-left align-baseline focus-visible:outline-2 focus-visible:outline-primary [&_.mention-inline]:max-w-full"
          data-reference-id={reference.id}
          aria-label={`${translateControlLabel(typeLabel(reference.type), tUi)}: ${label}`}
        >
          {trigger}
        </button>
      }
    >
      <MentionHoverBody
        reference={reference}
        still={stills && libraryKey ? thumbUrl : undefined}
        onStillError={stills && libraryKey ? () => stills.recover(libraryKey) : undefined}
      />
    </ChatPreview>
  );
}

/** A link in a turn: previewed (host, path, security) on hover, focus or a first tap. */
function SourceLink({ href, className }: { href: string; className?: string }) {
  return (
    <ChatPreview
      trigger={
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'break-all text-sky-500 underline underline-offset-2 hover:text-sky-400 focus-visible:outline-2 focus-visible:outline-primary',
            className,
          )}
          onClick={(event) => event.stopPropagation()}
        >
          {href}
        </a>
      }
    >
      <SourcePreviewCard href={href} />
    </ChatPreview>
  );
}

export function MentionifiedText({
  text,
  references,
  className,
  linkClassName,
  brandId,
}: MentionifiedTextProps) {
  const libraryRefs = React.useMemo(
    () =>
      (references ?? []).flatMap((ref) => {
        const library = libraryRefOf(ref);
        return library ? [library] : [];
      }),
    [references],
  );
  // Every chip of the message in one sign, once it nears the viewport, together with every
  // message that comes into view with it.
  const signs = Boolean(brandId && libraryRefs.length > 0);
  const [observe, near] = useNearViewport();
  const { tiles, recover } = useChatMediaTiles(brandId, libraryRefs, { enabled: near });
  const stills: ChipStills = brandId ? { tiles, recover } : null;

  // The text token is a label. Identically titled drafts and nodes retain their
  // own IDs because the composer serializes references in document order.
  const byToken = new Map<string, AgentMentionReference[]>();
  for (const ref of references ?? []) {
    const token = `@${ref.label.trim().replace(/\s+/g, ' ')}`;
    const group = byToken.get(token);
    if (group) group.push(ref);
    else byToken.set(token, [ref]);
  }

  const mentionSplitRe = React.useMemo(
    () => (references?.length ? buildMentionSplitRe(references) : null),
    [references],
  );

  const urlParts = React.useMemo(() => text.split(URL_SPLIT_RE), [text]);

  return (
    <span ref={signs ? observe : undefined} className={className}>
      {urlParts.flatMap((part, urlIdx) => {
        if (urlIdx % 2 === 1) {
          return <SourceLink key={`u${urlIdx}`} href={part} className={linkClassName} />;
        }

        if (!mentionSplitRe) return [part];

        return part.split(mentionSplitRe).map((seg, mIdx) => {
          if (mIdx % 2 !== 1) return seg;
          const group = byToken.get(seg);
          const ref = group && group.length > 1 ? group.shift() : group?.[0];
          return (
            <InlineMention
              key={`u${urlIdx}m${mIdx}`}
              reference={ref}
              fallbackLabel={seg}
              stills={stills}
            />
          );
        });
      })}
    </span>
  );
}
