'use client';

import {
  type ApiRenderJob,
  type ApiRenderOutput,
  apiRenderVariableLabel,
  readableLayerName,
  type TemplateFontReadiness,
  type TemplateSourceSummary,
  templateDisplayName,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';
import { FactList } from '@/components/forge/FactList';
import {
  fileForFormat,
  type PreviewFormat,
  previewFormats,
} from '@/components/forge/FormatPreview';
import { forgeQueryKeys } from '@/components/forge/queryKeys';
import { RatioGlyph } from '@/components/forge/RatioGlyph';
import { thumbnailSrc } from '@/components/forge/renderOutputMedia';
import {
  Check,
  FingerprintPattern,
  GitCommitVertical,
  Pencil,
  Play,
  Plus,
  RectangleHorizontal,
  RotateCcwClock,
  Spinner,
  Type,
  Variable,
} from '@/components/icons';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import { VideoStill } from '@/components/media/VideoStill';
import { Button } from '@/components/ui/button';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Input } from '@/components/ui/input';
import type { UiLocale } from '@/i18n/config';
import type { TemplateVariablesResponse } from '@/lib/library/templateSources';
import { useLibraryStill } from '@/lib/media/libraryStills';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { cn } from '@/lib/utils';
import { TemplateMorph, TemplateWireframe } from './TemplateWireframe';

// One template as a card: its newest rendered frame, what it is called, and where it stands. The
// facts behind it — formats, variables, fonts, version and digest — wait in a hover card. Everything
// a person would have to decode — the upload's uuid filename, the render table, the workspace, the
// version hash — stays off its face.

export type TemplateStatus =
  | 'reading'
  | 'parsed'
  | 'read_only'
  | 'building'
  | 'draft'
  | 'ready'
  | 'needs_input'
  | 'failed';

export const TEMPLATE_STATUS: Record<
  TemplateStatus,
  {
    labelKey: keyof typeof import('../../../messages/forge/en.json');
    tone: 'success' | 'error' | 'warning' | 'info';
    group: 'ready' | 'drafts' | 'attention';
  }
> = {
  reading: { labelKey: 'opening_f4b13e93', tone: 'info', group: 'drafts' },
  parsed: { labelKey: 'ready_to_set_up_ba865ad5', tone: 'info', group: 'drafts' },
  read_only: { labelKey: 'cadReadOnly', tone: 'info', group: 'drafts' },
  building: { labelKey: 'setting_up_dbdf27e5', tone: 'info', group: 'drafts' },
  draft: { labelKey: 'draft_ebf12ef4', tone: 'warning', group: 'drafts' },
  ready: { labelKey: 'ready_5fa7aac5', tone: 'success', group: 'ready' },
  needs_input: { labelKey: 'needs_your_input_b677d376', tone: 'warning', group: 'attention' },
  failed: { labelKey: 'failed_031a8f0f', tone: 'error', group: 'attention' },
};

/**
 * Where a template stands, from the three facts that decide it.
 *
 * A template key is the only thing that means renderable — a forge run can say `published` against
 * a package the fleet never promoted and hand back a blank frame — so it outranks the run state.
 */
export function templateStatus(input: {
  family?: string;
  parseState: string;
  forgeState: string | null | undefined;
  templateKey: string | null;
}): TemplateStatus {
  if (input.templateKey) return 'ready';
  if (input.parseState === 'pending') return 'reading';
  if (input.parseState !== 'parsed') return 'failed';
  // Nothing renders a drawing yet, so "ready to set up" would promise a step that is not there.
  if (input.family === 'autocad') return 'read_only';
  switch (input.forgeState) {
    case null:
    case undefined:
      return 'parsed';
    case 'failed':
      return 'failed';
    case 'needs_input':
      return 'needs_input';
    case 'draft_ready':
    case 'review_ready':
      return 'draft';
    default:
      return 'building';
  }
}

export function sourceDisplayName(source: TemplateSourceSummary): string {
  return source.displayName ?? templateDisplayName(source.parse?.filename);
}

export function TemplateStatusPill({ status }: { status: TemplateStatus }) {
  const t = useUiTranslations('forge');
  const { labelKey, tone } = TEMPLATE_STATUS[status];
  return (
    <Pill aria-live="polite">
      <PillIndicator variant={tone} pulse={status === 'building' || status === 'reading'} />
      {t(labelKey)}
    </Pill>
  );
}

/** A scene the house owns and every brand may render; it cannot be renamed or removed here. */
export function HouseScenePill() {
  const t = useUiTranslations('forge');
  return (
    <Pill>
      <PillIndicator variant="info" />
      {t('houseScene')}
    </Pill>
  );
}

/** A name that turns into a field: pencil or double-click to edit, Enter saves, Esc or leaving cancels. */
export function InlineRename({
  value,
  onRename,
  className,
  iconOnly = false,
}: {
  value: string;
  onRename: (next: string) => void;
  className?: string;
  iconOnly?: boolean;
}) {
  const translateUi = useUiTranslations('forge');

  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const begin = () => {
    setText(value);
    setEditing(true);
  };

  if (editing) {
    return (
      <Input
        // biome-ignore lint/a11y/noAutofocus: the person just asked to edit this name
        autoFocus
        value={text}
        maxLength={120}
        aria-label={translateUi('rename_value0_bb7a240d', { value0: String(value) })}
        className={cn('relative z-10 h-8 pointer-events-auto', className)}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            setEditing(false);
          }
          if (event.key !== 'Enter') return;
          event.preventDefault();
          setEditing(false);
          const next = text.trim();
          if (next && next !== value) onRename(next);
        }}
      />
    );
  }

  return (
    <span
      className={cn(
        'group/rename pointer-events-auto relative z-10 inline-flex max-w-full items-center gap-1',
        className,
      )}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a shortcut beside the pencil button, which is the accessible path */}
      <span className={iconOnly ? 'sr-only' : 'truncate'} title={value} onDoubleClick={begin}>
        {value}
      </span>
      <button
        type="button"
        aria-label={translateUi('rename_value0_bb7a240d', { value0: String(value) })}
        onClick={begin}
        className={cn(
          'shrink-0 rounded p-0.5 text-muted-foreground transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/rename:opacity-100',
          !iconOnly && 'opacity-0',
        )}
      >
        <Pencil className="size-3.5" aria-hidden />
      </button>
    </span>
  );
}

function RatioChips({ ratios }: { ratios: string[] }) {
  const shown = ratios.slice(0, 4);
  return (
    <>
      {shown.map((ratio) => (
        <Pill key={ratio} variant="muted">
          {ratio}
        </Pill>
      ))}
      {ratios.length > shown.length ? (
        <Pill variant="muted">+{ratios.length - shown.length}</Pill>
      ) : null}
    </>
  );
}

export type CardRender = { job: ApiRenderJob; file: ApiRenderOutput };

/**
 * The picture a card shows: the newest finished render's file for the first format it rendered,
 * found by file name — the fleet lists a job's files in a new order every time, so position means
 * nothing. `jobs` is newest first.
 */
export function latestCardRender(
  jobs: readonly ApiRenderJob[],
  formats: readonly PreviewFormat[],
  /** Only this format's file — an output row shows its own comp, never a sibling's. */
  formatId?: string,
): CardRender | null {
  for (const job of jobs) {
    if (!formats.length) {
      // ponytail: a shared template carries no parse, so its formats are unknown. The first still
      // by NAME (never by position) keeps one ratio from job to job; give shared templates their
      // formats when the discover route carries them.
      const [file] = [...job.outputs].sort(
        (a, b) =>
          Number(a.kind !== 'image') - Number(b.kind !== 'image') ||
          a.fileName.localeCompare(b.fileName),
      );
      if (file) return { job, file };
      continue;
    }
    for (const format of formatId ? formats.filter((item) => item.id === formatId) : formats) {
      const file = fileForFormat(job.outputs, formats, format.id);
      if (file) return { job, file };
    }
  }
  return null;
}

/** The card's picture: the rendered file, else the drawing of the boxes with a word on why. */
export function CardPicture({
  brandId,
  name,
  render,
  emptyLabel,
  children,
}: {
  brandId: string;
  name: string;
  render: CardRender | null;
  /** Null while the renders are still being read: no claim either way. */
  emptyLabel: string | null;
  /** The wireframe, drawn when there is no file to show. */
  children: ReactNode;
}) {
  const translateUi = useUiTranslations('forge');

  const [broken, setBroken] = useState(false);
  const file = render?.file ?? null;
  // A still, never the full render: a video's poster or an image's 480p, else the Library copy's
  // poster or resize when the render's own rendition was never made.
  const own = file ? (file.kind === 'video' ? file.posterUrl : file.thumbnailUrl) : null;
  const libraryStill = useLibraryStill(brandId, own ? null : file?.assetId, 480);
  if (render && file && !broken) {
    // While the Library answers, the wireframe. With no smaller still, an image keeps its file and
    // a video its first frame (below); a video's file is never drawn as an <img>.
    const fallback = file.kind === 'image' ? thumbnailSrc(file) : null;
    const still =
      own ?? (file.assetId && libraryStill === undefined ? null : (libraryStill ?? fallback));
    if (still) {
      return (
        // biome-ignore lint/performance/noImgElement: a signed render URL, not a Next-optimisable asset
        <img
          src={still}
          alt={translateUi('value0_last_render_870d65ad', { value0: String(name) })}
          loading="lazy"
          decoding="async"
          className="size-full object-contain"
          onError={() => setBroken(true)}
        />
      );
    }
    // A video with no still rests as its wireframe: VideoStill's rule, no video before play.
    if (file.kind === 'video') {
      return (
        <VideoStill
          src={thumbnailSrc(file)}
          alt={translateUi('value0_last_render_870d65ad', { value0: String(name) })}
          placeholder={<div className="relative size-full">{children}</div>}
          className="size-full object-contain"
        />
      );
    }
  }
  const label = render ? translateUi('the_last_render_s_file_didn_t_load_326536c0') : emptyLabel;
  return (
    <div className="relative size-full">
      {children}
      {label ? (
        <span className="absolute bottom-2 left-2 rounded-sm bg-background/90 px-1.5 py-0.5 text-2xs text-muted-foreground">
          {label}
        </span>
      ) : null}
    </div>
  );
}

/** The parse narrowed to one delivery composition, so a drawing shows only that output's boxes. */
export function parseOfComp(
  parse: NonNullable<TemplateSourceSummary['parse']>,
  comp: string,
): NonNullable<TemplateSourceSummary['parse']> {
  return {
    ...parse,
    comps: parse.comps.filter((item) => item.name === comp || !item.isDelivery),
    ratios: parse.ratios.flatMap((entry) =>
      entry.comps.includes(comp) ? [{ ...entry, comps: [comp] }] : [],
    ),
  };
}

/**
 * A gallery row's hover: its best picture — the newest finished render, else the drawing of its
 * boxes — over whatever facts the caller has. The drawing reads its own latest frame by key, and
 * that read waits for the hover, because hover content mounts only when it opens.
 */
export function TemplateHoverPreview({
  brandId,
  name,
  templateKey,
  parse,
  ratios,
  renders,
  emptyLabel,
  comp,
  children,
}: {
  brandId: string;
  name: string;
  templateKey: string | null;
  parse: TemplateSourceSummary['parse'] | null;
  ratios: readonly string[];
  renders: readonly ApiRenderJob[];
  emptyLabel: string | null;
  /** One delivery composition of the template: its own file, else its own drawing. */
  comp?: string;
  children?: ReactNode;
}) {
  const formats = useMemo(
    () => previewFormats({ parse: parse ?? undefined, ratios }),
    [parse, ratios],
  );
  const formatId = comp ? formats.find((format) => format.label === comp)?.id : undefined;
  const render = comp
    ? formatId
      ? latestCardRender(renders, formats, formatId)
      : null
    : latestCardRender(renders, formats);
  const drawn = comp && parse ? parseOfComp(parse, comp) : parse;
  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-[4/3] overflow-hidden rounded-md border bg-muted/40">
        <CardPicture
          key={render?.file.url ?? 'none'}
          brandId={brandId}
          name={name}
          render={render}
          emptyLabel={emptyLabel}
        >
          <TemplateWireframe
            brandId={brandId}
            // An output's drawing is its own boxes; the template's latest frame may be a sibling's.
            templateKey={comp ? null : templateKey}
            parse={drawn}
            className="size-full p-3"
          />
        </CardPicture>
      </div>
      {children}
    </div>
  );
}

// The ledger's reading of a version (templateVersion.ts): a source revision and the day it was used.
const shortDate = (value: string, locale: UiLocale = 'en') =>
  new Date(value).toLocaleDateString(locale, { month: 'short', day: 'numeric' });

/**
 * What a card knows, on hover: read from the gallery's list and whatever this page already has in
 * its cache — never a fetch of its own. Named-variable and missing-font counts need the template's
 * own reads, so they appear once the template has been opened.
 */
export function TemplateFacts({
  brandId,
  source,
  lastRender,
  emptyLabel,
}: {
  brandId: string;
  source: TemplateSourceSummary;
  lastRender: ApiRenderJob | undefined;
  emptyLabel: string | null;
}) {
  const currentUiLocale = useUiLocale();

  const translateUi = useUiTranslations('forge');

  const queryClient = useQueryClient();
  const variables = queryClient.getQueryData<TemplateVariablesResponse>(
    forgeQueryKeys.templateVariables(brandId, source.assetId, source.versionId),
  )?.variables;
  const fonts = queryClient.getQueryData<TemplateFontReadiness>(
    forgeQueryKeys.templateFonts(brandId, source.assetId, source.versionId),
  );
  const variableCount = variables?.length ?? source.slotCount ?? 0;
  const unnamed =
    variables?.filter((variable) => {
      const label = apiRenderVariableLabel(variable);
      return readableLayerName(label) !== label;
    }).length ?? 0;
  const fontCount = fonts?.fonts.length ?? source.fonts.length;
  const missing = fonts?.fonts.filter((font) => !font.held).length ?? 0;
  const revisionNumber = lastRender?.templateSource?.versionNumber;
  const revision =
    lastRender && revisionNumber
      ? `Rev ${revisionNumber} · ${shortDate(lastRender.createdAt, currentUiLocale)}`
      : '—';

  return (
    <div className="flex flex-col gap-2">
      <p className="truncate text-sm font-medium">{sourceDisplayName(source)}</p>
      <FactList
        facts={[
          {
            icon: RectangleHorizontal,
            label: translateUi('formats_9f01769a'),
            value: source.ratios.length ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {source.ratios.map((ratio) => (
                  <span
                    key={ratio}
                    className="inline-flex items-center gap-1 font-mono tabular-nums"
                  >
                    <RatioGlyph ratio={ratio} className="text-muted-foreground" />
                    {ratio}
                  </span>
                ))}
              </span>
            ) : (
              '—'
            ),
          },
          {
            icon: Variable,
            label: translateUi('variables_02db55ba'),
            numeric: true,
            value: unnamed ? `${variableCount} · ${unnamed} unnamed` : variableCount,
          },
          {
            icon: Type,
            label: translateUi('fonts_3680fcad'),
            numeric: true,
            value: missing ? `${fontCount} · ${missing} missing` : fontCount,
          },
          {
            icon: RotateCcwClock,
            label: translateUi('last_render_8b8dc7d8'),
            numeric: true,
            value: lastRender
              ? formatRelativeTime(
                  lastRender.finishedAt ?? lastRender.updatedAt,
                  undefined,
                  currentUiLocale,
                )
              : (emptyLabel ?? '…'),
          },
          { icon: GitCommitVertical, label: translateUi('version_dd167905'), value: revision },
          {
            icon: FingerprintPattern,
            label: translateUi('digest_6e2f80bf'),
            value: source.aepSha256 ? (
              <span className="break-all font-mono text-2xs">{source.aepSha256}</span>
            ) : (
              'Not published'
            ),
          },
        ]}
      />
    </div>
  );
}

export function TemplateCard({
  brandId,
  source,
  renders,
  emptyLabel,
  onOpen,
  onRename,
}: {
  brandId: string;
  source: TemplateSourceSummary;
  /** This template's finished renders from the gallery's one list, newest first. */
  renders: readonly ApiRenderJob[];
  /** What a card with no render says: null while the list is loading. */
  emptyLabel: string | null;
  onOpen: () => void;
  onRename: (title: string) => void;
}) {
  const translateUi = useUiTranslations('forge');

  const name = sourceDisplayName(source);
  const status = templateStatus(source);
  const formats = useMemo(
    () => previewFormats({ parse: source.parse, ratios: source.ratios }),
    [source.parse, source.ratios],
  );
  const render = latestCardRender(renders, formats);
  return (
    <article className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/40">
      {/* The whole card opens the detail and, held, shows its facts; the rename controls sit above
          this layer. */}
      <HoverCard openDelay={400} closeDelay={80}>
        <HoverCardTrigger
          render={
            <button
              type="button"
              aria-label={translateUi('open_value0_3dfbdb80', { value0: String(name) })}
              onClick={onOpen}
              className="absolute inset-0 z-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          }
        />
        <HoverCardContent side="right" align="start" className="w-80 p-3">
          <TemplateFacts
            brandId={brandId}
            source={source}
            lastRender={renders[0]}
            emptyLabel={emptyLabel}
          />
        </HoverCardContent>
      </HoverCard>
      <TemplateMorph id={source.assetId}>
        <div className="pointer-events-none aspect-[4/3] border-b bg-muted/40">
          <CardPicture
            key={render?.file.url ?? 'none'}
            brandId={brandId}
            name={name}
            render={render}
            emptyLabel={emptyLabel}
          >
            <TemplateWireframe
              brandId={brandId}
              templateKey={source.templateKey}
              parse={source.parse}
              className="h-full w-full p-4"
            />
          </CardPicture>
        </div>
      </TemplateMorph>
      <div className="pointer-events-none flex min-w-0 flex-col gap-2 p-3">
        {source.house ? (
          <p className="truncate text-sm font-medium" title={name}>
            {name}
          </p>
        ) : (
          <InlineRename value={name} onRename={onRename} className="text-sm font-medium" />
        )}
        <div className="flex flex-wrap items-center gap-1">
          <TemplateStatusPill status={status} />
          {source.house ? <HouseScenePill /> : null}
          <RatioChips ratios={source.ratios} />
          {source.slotCount ? (
            <span className="text-2xs text-muted-foreground">
              {translateUi('templateVariableCount', { count: source.slotCount })}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** A template someone else built into the shared workspace, which this brand can add. */
export type SharedTemplate = {
  templateKey: string;
  name: string;
  displayName?: string | null;
  draft: boolean;
  granted: boolean;
  updatedAt: string | null;
  /** The binding this template lives in. Always set — adoption and rendering both need it. */
  workspaceId: string;
  sourceAssetId?: string | null;
};

/**
 * What tells two shared templates apart. `templateKey` alone does not: it is a NocoBase row id,
 * unique only within a sub-app, so a brand bound to two of them can hold the same id twice.
 */
export function sharedTemplateId(template: SharedTemplate): string {
  return `${template.workspaceId}:${template.templateKey}`;
}

export function SharedTemplateCard({
  brandId,
  template,
  brandName,
  renders,
  emptyLabel,
  busy,
  onOpen,
  onToggle,
  onRender,
}: {
  brandId: string;
  template: SharedTemplate;
  brandName?: string;
  renders: readonly ApiRenderJob[];
  emptyLabel: string | null;
  busy: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onRender?: () => void;
}) {
  const translateUi = useUiTranslations('forge');

  const name = template.displayName ?? templateDisplayName(template.name);
  const brand = brandName ?? translateUi('currentBrandFallback');
  const render = latestCardRender(renders, []);
  return (
    <article className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/40">
      {/* The whole card opens the detail; the Use / Remove / Render controls sit above this layer. */}
      <button
        type="button"
        aria-label={translateUi('open_value0_3dfbdb80', { value0: String(name) })}
        onClick={onOpen}
        className="absolute inset-0 z-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="pointer-events-none aspect-[4/3] border-b bg-muted/40">
        <CardPicture
          key={render?.file.url ?? 'none'}
          brandId={brandId}
          name={name}
          render={render}
          emptyLabel={emptyLabel}
        >
          <TemplateWireframe
            brandId={brandId}
            templateKey={template.granted ? template.templateKey : null}
            parse={null}
            className="size-full p-4"
          />
        </CardPicture>
      </div>
      <div className="pointer-events-none flex min-w-0 flex-col gap-2 p-3">
        <p className="truncate text-sm font-medium" title={name}>
          {name}
        </p>
        <div className="flex flex-wrap items-center gap-1">
          <TemplateStatusPill status={template.draft ? 'draft' : 'ready'} />
          <span className="text-2xs text-muted-foreground">
            {translateUi('shared_with_you_b447129c')}
          </span>
        </div>
        {/* Using one is a permission, not a copy: a grant this brand can take back. */}
        <div className="pointer-events-auto relative z-10 flex flex-wrap items-center gap-x-2 gap-y-1">
          {template.granted ? (
            <>
              <span className="inline-flex items-center gap-1 text-xs">
                {translateUi('in_8bc1d53c')} {brand}
                <Check className="size-3.5 text-success" aria-hidden />
              </span>
              <span aria-hidden className="text-xs text-muted-foreground">
                ·
              </span>
              <Button
                type="button"
                variant="link"
                size="xs"
                className="h-auto gap-1 px-0 text-xs"
                aria-label={translateUi('remove_value0_from_value1_a5b978b5', {
                  value0: String(name),
                  value1: String(brand),
                })}
                disabled={busy}
                onClick={onToggle}
              >
                {busy ? <Spinner className="size-3 animate-spin" aria-hidden /> : null}{' '}
                {translateUi('remove_c3812fc4')}
              </Button>
              {!template.draft && onRender ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="ml-auto gap-1.5"
                  onClick={onRender}
                >
                  <Play className="size-3.5" aria-hidden /> {translateUi('render_6d89eb7d')}
                </Button>
              ) : null}
            </>
          ) : (
            <Button type="button" size="sm" className="gap-1.5" disabled={busy} onClick={onToggle}>
              {busy ? (
                <Spinner className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Plus className="size-3.5" aria-hidden />
              )}{' '}
              {translateUi('use_in_792c9a3f')} {brand}
            </Button>
          )}
        </div>
        <p className="text-2xs text-muted-foreground">
          {translateUi('sharedTemplatePermission', { brandName: brand })}
        </p>
      </div>
    </article>
  );
}
