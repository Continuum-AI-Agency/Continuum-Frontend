'use client';

// The ficha pane (option A, owner-approved 2026-12-28; mockup creative-screens/c4-a-ficha.png,
// right side): a project tab's body, drawn live from the engine's proposal. It is not a Live
// module: nothing is stored on the canvas row, no archetype, nothing an agent places. It reads the
// project's proposal through the same route as the chat card and is read again whenever a card
// decides (lib/live/projects.ts rereadProjectProposals), so it never shows the state before.
//
// Columns: the base, then one per variation with its formats, its image (option B's sketch when
// the read carries one, else a grey tile, marked "Foto provisional" until the run makes the
// piece), what it changes and the hook its caption gives it. What the proposal cannot say (earlier
// proposals in the room, the brand palette, and in an older proposal what stays or whether the
// photo changes) is left out, never written in; FICHA_GAPS (../ficha.ts) is the one list of it. "Referencias" shows only the brand logo the
// shell already signed. Decisions stay on the chat card.

import type {
  CreativeProposal,
  CreativeSketches,
  LiveLocale,
  LiveProject,
  LiveProjectCampaign,
} from '@continuum/contracts';
import { SquareArrowOutUpRight } from '@/components/icons';
import { useOptionalActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { campaignStateOf } from '@/lib/live/projectCampaign';
import { useLiveProjectProposal } from '@/lib/live/projects';
import { useLiveCanvasLocale } from '../../shell/LiveLocaleProvider';
import { LiveShimmer } from '../../states/LiveStates';
import { BaseThumb, useCreativeBaseUrl } from '../BaseThumb';
import { CreativeSketchTile } from '../CreativeSketchTile';
import {
  type CreativeCopy,
  creativeCopyFor,
  dateText,
  keepsText,
  platformsText,
  ratiosText,
  whenText,
} from '../copy';
import { canvasHrefOf } from '../events';
import {
  type CreativeFicha,
  type CreativeVariation,
  creativeFichaOf,
  plannerHrefOf,
  sketchesOf,
} from '../ficha';

const EYEBROW = 'text-[11px] font-medium tracking-[0.07em] text-[var(--live-chrome-ink-muted)] uppercase';
const LINK =
  'inline-flex items-center gap-[4px] text-[12.5px] font-medium text-[var(--live-chrome-accent-ink)] no-underline hover:underline [&_svg]:size-[13px] [&_svg]:stroke-[1.75]';
const TILE =
  'relative m-0 aspect-[4/5] overflow-hidden rounded-[10px] border border-[var(--live-chrome-line)]';
const TAG =
  'absolute top-[8px] left-[8px] rounded-[5px] bg-[var(--live-chrome-app)] px-[6px] py-[2px] text-[10px] leading-[1.5] font-semibold text-[var(--live-chrome-ink)]';
// A neutral hatch for a photo nobody has made yet: tokens only, light and dark.
const HATCH =
  'bg-[repeating-linear-gradient(135deg,var(--live-chrome-neutral-soft)_0_10px,color-mix(in_srgb,var(--live-chrome-line)_70%,var(--live-chrome-neutral-soft))_10px_20px)]';

export type CreativeProjectPaneViewProps = {
  project: Pick<LiveProject, 'name' | 'roomId'>;
  proposal: CreativeProposal | null;
  locale: LiveLocale;
  /** Where "Abrir en Canvas" goes. */
  canvasHref: string;
  /** The base's signed Library link; an icon stands in without it. */
  baseUrl?: string | null;
  /** The plan that added the pieces to the campaign, as last read. */
  campaign?: LiveProjectCampaign | null;
  /** Free sketches (option B) of an open proposal. */
  previews?: CreativeSketches | null;
  /** The brand logo the shell already signed; "Referencias" is left out without it. */
  logoUrl?: string | null;
  loading?: boolean;
  timeZone?: string;
  now?: Date;
};

function titleOf(copy: CreativeCopy, f: CreativeFicha, locale: LiveLocale, timeZone?: string): string {
  const n = Math.max(f.variations.length, 1);
  const platforms = f.destination ? platformsText(copy, f.destination.platforms) : '';
  switch (f.phase) {
    case 'review':
      return copy.pane.title.review(n);
    case 'applying':
    case 'creating':
      return copy.pane.title.creating(n);
    case 'ready':
    case 'placed':
      return copy.pane.title.ready(n);
    case 'delivered':
      // Sent to Ejecutar: the line under the title says where its plan is.
      if (f.campaign) return f.title;
      if (f.delivery === 'published' || !f.destination?.scheduledAt)
        return copy.pane.title.published(platforms);
      return copy.pane.title.scheduled(whenText(locale, f.destination.scheduledAt, timeZone));
    case 'rejected':
      return copy.pane.title.rejected;
    case 'failed':
      return copy.pane.title.failed;
  }
}

function subOf(
  copy: CreativeCopy,
  f: CreativeFicha,
  campaign: LiveProjectCampaign | null,
): string | null {
  switch (f.phase) {
    case 'review':
      return copy.pane.sub.review;
    case 'applying':
    case 'creating':
      return copy.pane.sub.creating;
    case 'ready':
    case 'placed':
      if (f.failure) return copy.failure[f.failure];
      return f.campaign ? copy.pane.sub.readyCampaign : copy.pane.sub.ready;
    case 'delivered':
      if (f.campaign) return copy.campaign.status(campaignStateOf(campaign));
      return f.destination ? copy.pane.sub.delivered(platformsText(copy, f.destination.platforms)) : null;
    case 'rejected':
      return copy.rejected;
    case 'failed':
      return f.failure ? copy.failure[f.failure] : null;
  }
}

/** The variation's sketch: the first of its pieces option B drew, in the order they are named. */
function sketchOf(previews: CreativeSketches | null | undefined, variation: CreativeVariation) {
  if (previews?.status !== 'ready') return null;
  for (const ref of variation.refs) {
    const hit = previews.items.find((item) => item.ref === ref);
    if (hit) return hit;
  }
  return null;
}

function Column({
  label,
  detail,
  children,
  testId,
}: {
  label: string;
  detail?: string | null;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <section className="grid min-w-0 content-start gap-[9px]" data-testid={testId}>
      <h3 className={EYEBROW}>
        {label}
        {detail ? <span className="font-normal normal-case tracking-normal"> · {detail}</span> : null}
      </h3>
      {children}
    </section>
  );
}

/**
 * No sketch to show. Before the run the photo is a stand-in, and the tile says so; once the run
 * made the pieces, the read still has no picture of them (FICHA_GAPS output_preview), so the
 * tile stays blank rather than call a finished photo provisional.
 */
function PlaceholderTile({ copy, made }: { copy: CreativeCopy; made: boolean }) {
  return (
    <figure className={`${TILE} ${HATCH}`} data-testid="creative-pane-placeholder" data-made={made}>
      {made ? null : <span className={TAG}>{copy.provisionalPhoto}</span>}
    </figure>
  );
}

const MADE: ReadonlySet<CreativeFicha['phase']> = new Set(['ready', 'placed', 'delivered']);

export function CreativeProjectPaneView({
  project,
  proposal,
  locale,
  canvasHref,
  baseUrl = null,
  campaign = null,
  previews = null,
  logoUrl = null,
  loading = false,
  timeZone,
  now,
}: CreativeProjectPaneViewProps) {
  const copy = creativeCopyFor(locale);
  const openCanvas = (
    <a className={LINK} href={canvasHref} data-testid="creative-pane-open-canvas">
      {copy.openCanvas}
      <SquareArrowOutUpRight aria-hidden="true" />
    </a>
  );
  // Once a slot is a planner draft, the planner opens on it (owner, 28 Dec: three ways in).
  const plannerHref = proposal ? plannerHrefOf(creativeFichaOf(proposal, now).plannerDraft) : null;
  const header = (
    <div className="flex items-center gap-[12px]">
      <span className={EYEBROW}>{copy.pane.eyebrow(project.name)}</span>
      <span className="flex-1" />
      {plannerHref ? (
        <a className={LINK} href={plannerHref} data-testid="creative-pane-open-planner">
          {copy.openPlanner}
        </a>
      ) : null}
      {openCanvas}
    </div>
  );

  if (!proposal) {
    return (
      <div className="grid content-start gap-[14px] p-[24px]" data-testid="creative-pane" data-state={loading ? 'loading' : 'empty'}>
        {header}
        {loading ? (
          <LiveShimmer className="h-[320px] w-full" />
        ) : (
          <div className="grid gap-[6px]" data-testid="creative-pane-empty">
            <h2 className="m-0 text-[22px] leading-[1.25] font-semibold">{copy.pane.emptyTitle}</h2>
            <p className="m-0 text-[13px] text-[var(--live-chrome-ink-muted)]">{copy.pane.emptyBody}</p>
          </div>
        )}
      </div>
    );
  }

  const f = creativeFichaOf(proposal, now);
  const sub = subOf(copy, f, campaign);
  const skippedVideos = sketchesOf(previews)?.skippedVideos ?? 0;
  return (
    <div
      className="grid content-start gap-[22px] p-[24px] text-[var(--live-chrome-ink)]"
      data-testid="creative-pane"
      data-state={f.phase}
      data-revision={f.revision}
    >
      <div className="grid gap-[6px]">
        {header}
        <h2 className="m-0 text-[26px] leading-[1.2] font-semibold tracking-[-0.01em]" data-testid="creative-pane-title">
          {titleOf(copy, f, locale, timeZone)}
        </h2>
        {sub ? (
          <p className="m-0 text-[13px] text-[var(--live-chrome-ink-muted)]" data-testid="creative-pane-sub">
            {sub}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-[22px]" data-testid="creative-pane-columns">
        {f.base ? (
          <Column label={copy.pane.base} testId="creative-pane-base">
            <figure
              className={`${TILE} grid place-items-center bg-[var(--live-chrome-side)] text-[var(--live-chrome-ink-faint)] [&_svg]:size-[22px]`}
              aria-hidden="true"
            >
              <BaseThumb url={baseUrl} media={f.base.media} />
            </figure>
            <p className="m-0 text-[12.5px] leading-[1.45]">
              {f.base.label ?? copy.base}
              {f.base.summary ? (
                <span className="block text-[var(--live-chrome-ink-muted)]">{f.base.summary.split('\n')[0]}</span>
              ) : null}
              {f.base.date ? (
                <span className="block text-[var(--live-chrome-ink-muted)]">
                  {dateText(locale, f.base.date, timeZone)}
                </span>
              ) : null}
            </p>
            {f.keeps.length ? (
              <p className="m-0 text-[12.5px] leading-[1.45]" data-testid="creative-pane-keeps">
                <span className="text-[var(--live-chrome-ink-muted)]">{copy.row.keeps}</span>{' '}
                {keepsText(copy, f.keeps)}
              </p>
            ) : null}
          </Column>
        ) : null}
        {f.variations.map((variation) => {
          const sketch = sketchOf(previews, variation);
          return (
            <Column
              key={variation.refs[0] ?? variation.index}
              label={copy.pane.variation(variation.index)}
              detail={variation.formats.length ? ratiosText(copy, variation.formats) : null}
              testId="creative-pane-variation"
            >
              {sketch ? (
                <CreativeSketchTile sketch={sketch} locale={locale} />
              ) : (
                <PlaceholderTile copy={copy} made={MADE.has(f.phase)} />
              )}
              {variation.changes?.map((change) => (
                <p
                  key={`${change.kind}:${change.text}`}
                  className="m-0 text-[12.5px] leading-[1.45]"
                  data-testid="creative-pane-change"
                >
                  <span className="text-[var(--live-chrome-ink-muted)]">{copy.change[change.kind]}</span>{' '}
                  {change.text}
                </p>
              ))}
              {variation.hook && !variation.changes ? (
                <p className="m-0 text-[12.5px] leading-[1.45]" data-testid="creative-pane-hook">
                  <span className="text-[var(--live-chrome-ink-muted)]">{copy.pane.hook}</span>{' '}
                  <b className="font-semibold">“{variation.hook}”</b>
                </p>
              ) : null}
            </Column>
          );
        })}
      </div>

      {skippedVideos ? (
        <p className="m-0 -mt-[8px] text-[12px] text-[var(--live-chrome-ink-muted)]" data-testid="creative-pane-skipped-videos">
          {copy.skippedVideos(skippedVideos)}
        </p>
      ) : null}

      {logoUrl ? (
        <div className="flex flex-wrap items-center gap-[14px] border-t border-[var(--live-chrome-line)] pt-[14px]" data-testid="creative-pane-references">
          <span className={EYEBROW}>{copy.pane.references}</span>
          <span className="inline-flex items-center gap-[6px] text-[12.5px]">
            {/* biome-ignore lint/performance/noImgElement: the shell's short-lived signed logo URL */}
            <img src={logoUrl} alt="" className="size-[22px] rounded-[5px] object-cover" />
            {copy.pane.logo}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A project tab's body: the project's proposal, read like the chat card reads it (the newest
 * conversation that filed one in the room), polled while it creates.
 */
export function CreativeProjectPane({
  brandId,
  project,
  fallbackLocale = 'es',
}: {
  brandId: string;
  project: LiveProject;
  fallbackLocale?: LiveLocale;
}) {
  const locale = useLiveCanvasLocale(fallbackLocale);
  const read = useLiveProjectProposal(brandId, project.canvasId, null);
  const brands = useOptionalActiveBrandContext();
  const logoUrl = brands?.brandSummaries.find((brand) => brand.id === brandId)?.logoUrl ?? null;
  const answer = read.data;
  const baseUrl = useCreativeBaseUrl(brandId, answer?.proposal?.input.base);
  return (
    <CreativeProjectPaneView
      project={project}
      proposal={answer?.proposal ?? null}
      locale={locale}
      canvasHref={answer?.openUrl ?? canvasHrefOf(project.roomId)}
      baseUrl={baseUrl}
      campaign={answer?.campaign ?? null}
      previews={answer?.previews ?? null}
      logoUrl={logoUrl}
      loading={read.isLoading}
    />
  );
}
