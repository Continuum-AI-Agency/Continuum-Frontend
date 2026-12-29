'use client';

// The creative card in the Live chat (option A, "ficha", owner-approved 2026-12-28; mockups
// creative-screens/c4-a-ficha.png, c5-listas.png, c5-organico.png). It draws the engine's proposal
// for one project tab and offers the two approvals:
//
//   1 · Crear       `run` on the exact revision shown; one price, the engine's maximum
//   2 · Entregar    organic: "Programar" / "Publicar ahora" — the Backend sends `place`, then
//                   `schedule` / `publish` on the revision `place` answered with
//
// A chat frame (`ui.creative_proposal`) only points at the proposal: the card reads the project's
// workspace before it shows a price or an approve button, because the revision may have moved.
// Every decision goes through POST /api/live/projects/:id/decide, which re-reads first. A refusal
// comes back with the proposal read again (re-priced when the price moved) and the card says why,
// with the new price. "Programado" / "Publicado" is shown only once a read confirms it.
//
// `CreativeCardView` is the pure drawing (fixtures, the dev harness, tests); `LiveCreativeCard`
// wires it to the project routes.

import type {
  CreativeProposal,
  CreativeWorkspaceReason,
  LiveLocale,
  LiveProjectDecisionAction,
  PublishPlatform,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CircleAlert,
  Clock,
  Coins,
  Eye,
  Pencil,
  Spinner,
  SquareArrowOutUpRight,
  WandSparkles,
} from '@/components/icons';
import {
  liveProjectFailureOf,
  liveProjectKeys,
  liveProjectsApi,
  rereadProjectProposals,
  useDecideLiveProject,
  useLiveProjectProposal,
} from '@/lib/live/projects';
import { cn } from '@/lib/utils';
import { useLiveCanvasLocale } from '../shell/LiveLocaleProvider';
import { exButton, exStatus, type StatusTone } from '../execute/styles';
import {
  type CreativeCopy,
  creativeCopyFor,
  formatsText,
  PLATFORM_NAME,
  platformsText,
  ratiosText,
  timeText,
  whenText,
} from './copy';
import { canvasHrefOf, openCreativeAdjust } from './events';
import {
  type CreativeFicha,
  type CreativePhase,
  type CreativePreviewsHook,
  creativeActionsOf,
  creativeFichaOf,
  plannerHrefOf,
  sketchesOf,
} from './ficha';

export type CreativeCardPending = LiveProjectDecisionAction | 'reprice' | null;

export type CreativeCardRefusal = { reason: CreativeWorkspaceReason };

export type CreativeCardViewProps = {
  proposal: CreativeProposal;
  locale: LiveLocale;
  /** Where "Abrir en Canvas" goes; hidden when null. */
  canvasHref: string | null;
  pending?: CreativeCardPending;
  refusal?: CreativeCardRefusal | null;
  /** When a read confirmed the delivery (Programado / Publicado). */
  confirmedAt?: string | null;
  /** Free sketches (option B), when the read carries them: the card notes them (c4-b-boceto). */
  previews?: CreativePreviewsHook | null;
  /**
   * True until a read made after the card appeared: the proposal on hand may be an older revision,
   * so no price and no approve button are shown yet.
   */
  reading?: boolean;
  timeZone?: string;
  now?: Date;
  onDecide?: (action: LiveProjectDecisionAction) => void;
  onAdjust?: () => void;
  onReprice?: () => void;
};

const PHASE_TONE: Record<CreativePhase, StatusTone> = {
  review: 'pend',
  applying: 'prog',
  creating: 'prog',
  ready: 'hecho',
  placed: 'teal',
  delivered: 'prog',
  rejected: 'pend',
  failed: 'bloq',
};

const PLATFORM_TONE: Partial<Record<PublishPlatform, string>> = {
  instagram:
    'bg-[var(--live-platform-meta-soft)] text-[var(--live-platform-meta-ink)] before:bg-[var(--live-platform-meta)]',
  facebook:
    'bg-[var(--live-platform-meta-soft)] text-[var(--live-platform-meta-ink)] before:bg-[var(--live-platform-meta)]',
  tiktok:
    'bg-[var(--live-platform-tiktok-soft)] text-[var(--live-platform-tiktok-ink)] before:bg-[var(--live-platform-tiktok)]',
  linkedin:
    'bg-[var(--live-platform-linkedin-soft)] text-[var(--live-platform-linkedin-ink)] before:bg-[var(--live-platform-linkedin)]',
};

const CARD =
  'grid gap-[8px] rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] p-[11px] text-[12.5px] text-[var(--live-chrome-ink)] shadow-[0_1px_2px_color-mix(in_srgb,var(--live-chrome-ink)_4%,transparent)]';
const EYEBROW = 'text-[10px] tracking-[0.07em] text-[var(--live-chrome-ink-muted)] uppercase';
const SPEC = 'grid gap-[5px] rounded-[8px] bg-[var(--live-chrome-side)] px-[10px] py-[8px]';
const ROW = 'grid grid-cols-[62px_minmax(0,1fr)] items-baseline gap-[8px] text-[12px] leading-[1.4]';
const ROW_LABEL = 'text-[11px] text-[var(--live-chrome-ink-muted)]';
const FACTS =
  'flex flex-wrap items-center gap-x-[12px] gap-y-[4px] text-[11.5px] text-[var(--live-chrome-ink-muted)] [&_svg]:size-[12px] [&_svg]:stroke-[1.75]';
const NOTE =
  'flex items-start gap-[7px] rounded-[8px] px-[9px] py-[7px] text-[11.5px] leading-[1.45] [&_svg]:mt-px [&_svg]:size-[14px] [&_svg]:flex-none [&_svg]:stroke-[1.75]';
const FOOT =
  'flex flex-wrap items-center gap-[6px] border-t border-[var(--live-chrome-line)] pt-[9px]';
const LINK =
  'ml-auto inline-flex items-center gap-[3px] text-[11.5px] font-medium text-[var(--live-chrome-accent-ink)] no-underline hover:underline [&_svg]:size-[12px] [&_svg]:stroke-[1.75]';
const BUTTON = 'h-[28px] px-[11px] text-[12px]';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={ROW}>
      <span className={ROW_LABEL}>{label}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

function Platforms({ platforms }: { platforms: PublishPlatform[] }) {
  return (
    <>
      {platforms.map((platform) => (
        <span
          key={platform}
          className={cn(
            'inline-flex h-[18px] items-center gap-[4px] whitespace-nowrap rounded-full px-[6px] text-[10.5px] font-semibold before:size-[6px] before:rounded-full before:content-[""]',
            PLATFORM_TONE[platform] ??
              'bg-[var(--live-chrome-neutral-soft)] text-[var(--live-chrome-ink)] before:bg-[var(--live-chrome-ink-muted)]',
          )}
        >
          {PLATFORM_NAME[platform]}
        </span>
      ))}
    </>
  );
}

const firstLine = (text: string) => text.split('\n')[0]?.trim() ?? '';

/**
 * "Cambia": the engine's edit review (label, then the first line of its summary per edit); else
 * the hook each variation's caption gives it, one line per variation with its formats; else what
 * is new and that it starts from a base.
 */
function changesOf(copy: CreativeCopy, f: CreativeFicha): { main: string; lines: string[] } | null {
  if (f.edits.length)
    return {
      main: f.edits.map((edit) => edit.label).join(' · '),
      lines: f.edits.flatMap((edit) => (firstLine(edit.summary) ? [firstLine(edit.summary)] : [])),
    };
  const hooked = f.variations.filter((v) => v.hook).length;
  if (hooked)
    return {
      main: copy.hooks(hooked, f.variations.length),
      lines: f.variations.map((v) =>
        [
          f.variations.length > 1 ? String(v.index) : null,
          v.hook ? `“${v.hook}”` : null,
          v.formats.length ? ratiosText(copy, v.formats) : null,
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    };
  const fresh = copy.output(f.output);
  if (!fresh) return null;
  return { main: f.base ? `${fresh} ${copy.fromBase}` : fresh, lines: [] };
}

/** When the posts go out: the first time, "desde el …" when the slots name several. */
function whenOf(copy: CreativeCopy, f: CreativeFicha, locale: LiveLocale, timeZone?: string): string | null {
  const d = f.destination;
  if (!d?.scheduledAt) return null;
  const when = whenText(locale, d.scheduledAt, timeZone);
  return d.dates > 1 ? `${copy.fromWhen(when)} · ${copy.slots(d.slots)}` : when;
}

/** A delivered card is titled by its hook: one, or the first and how many more. */
function deliveredTitle(copy: CreativeCopy, f: CreativeFicha): string | null {
  const hooks = f.destination?.hooks ?? [];
  if (!hooks.length) return null;
  return hooks.length === 1 ? `“${hooks[0]}”` : `“${hooks[0]}” ${copy.moreHooks(hooks.length - 1)}`;
}

function eyebrowOf(copy: CreativeCopy, f: CreativeFicha): string {
  if (f.phase === 'delivered' && f.destination)
    return copy.eyebrow.delivered(platformsText(copy, f.destination.platforms));
  if (f.phase === 'ready' || f.phase === 'placed')
    return f.destination ? copy.eyebrow.deliver : copy.eyebrow.closed;
  return copy.eyebrow.create;
}

export function CreativeCardView({
  proposal,
  locale,
  canvasHref,
  pending = null,
  refusal = null,
  confirmedAt = null,
  previews = null,
  reading = false,
  timeZone,
  now,
  onDecide,
  onAdjust,
  onReprice,
}: CreativeCardViewProps) {
  const copy = creativeCopyFor(locale);
  const f = creativeFichaOf(proposal, now);
  const actions = creativeActionsOf(f);
  const busy = pending !== null;
  const credits = f.price?.credits ?? null;
  const pill =
    f.phase === 'delivered' && f.delivery === 'published' ? copy.published : copy.phase[f.phase];
  const changes = changesOf(copy, f);
  const when = whenOf(copy, f, locale, timeZone);
  const delivered = f.phase === 'delivered';
  const quoted = f.destination?.caption ? `“${f.destination.caption}”` : null;
  const moreTexts = (f.destination?.captions ?? 0) > 1 ? copy.moreTexts((f.destination?.captions ?? 1) - 1) : null;
  const titled = delivered ? deliveredTitle(copy, f) : null;
  const sketches = sketchesOf(previews);

  const openCanvas = canvasHref ? (
    <a className={LINK} href={canvasHref} data-testid="creative-card-open-canvas">
      {copy.openCanvas}
      <SquareArrowOutUpRight aria-hidden="true" />
    </a>
  ) : null;
  // Once a slot is a planner draft, the planner opens on it (owner, 28 Dec: three ways in).
  const plannerHref = plannerHrefOf(f.plannerDraft);
  const openPlanner = plannerHref ? (
    <a className={LINK} href={plannerHref} data-testid="creative-card-open-planner">
      {copy.openPlanner}
      <ArrowRight aria-hidden="true" />
    </a>
  ) : null;

  return (
    <div
      className={CARD}
      data-testid="creative-card"
      data-proposal-id={f.id}
      data-revision={f.revision}
      data-phase={f.phase}
    >
      <div className="flex items-center gap-[6px]">
        <span className={EYEBROW}>{eyebrowOf(copy, f)}</span>
        <span className="flex-1" />
        <span className={exStatus(PHASE_TONE[f.phase])} data-testid="creative-card-pill">
          {pill}
        </span>
      </div>

      <b className="text-[14px] leading-[1.35] font-semibold" data-testid="creative-card-title">
        {titled
          ? titled
          : f.phase === 'ready' || f.phase === 'placed'
            ? copy.readyTitle(f.output)
            : f.title}
      </b>

      {(f.phase === 'ready' || f.phase === 'placed' || delivered) && f.destination ? (
        <div className="flex flex-wrap items-center gap-[5px] text-[11.5px] text-[var(--live-chrome-ink-muted)]">
          <Platforms platforms={f.destination.platforms} />
          {when ? <span>{when}</span> : null}
        </div>
      ) : null}

      {f.phase === 'review' && f.base ? (
        <div className="grid grid-cols-[46px_minmax(0,1fr)] items-center gap-[9px]" data-testid="creative-card-base">
          <span
            aria-hidden="true"
            className="grid aspect-[4/5] place-items-center rounded-[6px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-side)] text-[var(--live-chrome-ink-faint)] [&_svg]:size-[16px]"
          >
            <WandSparkles />
          </span>
          <div className="text-[12px] leading-[1.4]">
            <div className="font-semibold">{f.base.label ?? copy.base}</div>
            {f.base.summary ? (
              <div className="line-clamp-2 text-[var(--live-chrome-ink-muted)]">{f.base.summary}</div>
            ) : null}
          </div>
        </div>
      ) : null}

      {f.phase === 'review' || f.phase === 'applying' ? (
        <div className={SPEC} data-testid="creative-card-spec">
          {changes ? (
            <Row label={copy.row.changes}>
              <span data-testid="creative-card-changes">{changes.main}</span>
              {changes.lines.length ? (
                <span className="mt-[2px] grid gap-[1px] text-[11.5px] text-[var(--live-chrome-ink-muted)]" data-testid="creative-card-variations">
                  {changes.lines.map((line) => (
                    <span key={line} className="truncate" title={line}>
                      {line}
                    </span>
                  ))}
                </span>
              ) : null}
            </Row>
          ) : null}
          {f.formats.length ? <Row label={copy.row.formats}>{formatsText(copy, f.formats)}</Row> : null}
          <Row label={copy.row.destination}>
            {f.destination ? (
              <span className="inline-flex flex-wrap items-center gap-[5px]">
                <Platforms platforms={f.destination.platforms} />
                {when ? <span>{when}</span> : null}
                {f.destination.updatesDraft ? (
                  <span className="text-[var(--live-chrome-ink-muted)]">· {copy.updatesDraft}</span>
                ) : null}
              </span>
            ) : (
              copy.noDestination
            )}
          </Row>
        </div>
      ) : null}

      {(f.phase === 'ready' || f.phase === 'placed') && quoted ? (
        <div className={SPEC}>
          <Row label={copy.row.text}>
            <span className="line-clamp-3">{quoted}</span>
            {moreTexts ? <span className="text-[var(--live-chrome-ink-muted)]">{moreTexts}</span> : null}
          </Row>
        </div>
      ) : null}

      {f.phase === 'review' && reading ? (
        <div className={FACTS} data-testid="creative-card-reading">
          <span className="inline-flex items-center gap-[4px]">
            <Spinner aria-hidden="true" className="animate-spin" />
            {copy.reading}
          </span>
        </div>
      ) : null}

      {f.phase === 'review' && !reading ? (
        <div className={FACTS} data-testid="creative-card-price">
          {f.price === null ? (
            <span className="inline-flex items-center gap-[4px]">
              <Coins aria-hidden="true" />
              <b className="font-semibold text-[var(--live-chrome-ink)]">{copy.free}</b>
            </span>
          ) : (
            <span className="inline-flex items-center gap-[4px]">
              <Coins aria-hidden="true" />
              <b className="font-semibold text-[var(--live-chrome-ink)]">{copy.creditsMax(f.price.credits)}</b>
              {!f.price.bounded ? <span>· {copy.priceUnbounded}</span> : null}
              {f.price.bounded && f.price.expired ? <span>· {copy.priceExpired}</span> : null}
            </span>
          )}
          {copy.output(f.output, false) ? <span>{copy.output(f.output, false)}</span> : null}
        </div>
      ) : null}

      {f.phase === 'creating' || f.phase === 'applying' ? (
        <div className="flex items-center gap-[8px] text-[12.5px] text-[var(--live-chrome-ink-muted)]" data-testid="creative-card-creating">
          <Spinner aria-hidden="true" className="size-[13px] animate-spin text-[var(--live-chrome-accent)]" />
          {f.phase === 'applying' ? copy.applying : copy.creating(copy.output(f.output, false))}
        </div>
      ) : null}

      {f.phase === 'ready' || f.phase === 'placed' || delivered ? (
        <div className={FACTS}>
          {delivered && confirmedAt ? (
            <span className="inline-flex items-center gap-[4px]" data-testid="creative-card-confirmed">
              <Eye aria-hidden="true" />
              {copy.confirmed(timeText(locale, confirmedAt, timeZone))}
            </span>
          ) : f.phase === 'placed' ? (
            <span className="inline-flex items-center gap-[4px]">
              <Check aria-hidden="true" />
              {copy.inPlanner}
            </span>
          ) : !delivered ? (
            <span className="inline-flex items-center gap-[4px]">
              <Check aria-hidden="true" />
              {copy.approved(credits)}
            </span>
          ) : null}
        </div>
      ) : null}

      {sketches && f.phase === 'review' ? (
        <div
          className={cn(NOTE, 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]')}
          data-testid="creative-card-sketches"
        >
          <Eye aria-hidden="true" />
          <span>
            {sketches.drawn ? copy.sketches(sketches.provisional) : null}
            {sketches.skippedVideos ? (
              <span
                className={cn('text-[var(--live-chrome-ink-muted)]', sketches.drawn && 'mt-[2px] block')}
                data-testid="creative-card-skipped-videos"
              >
                {copy.skippedVideos(sketches.skippedVideos)}
              </span>
            ) : null}
          </span>
        </div>
      ) : null}

      {f.reviewNotes > 0 && f.phase === 'review' ? (
        <div className={cn(NOTE, 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-chrome-warn)]')}>
          <CircleAlert aria-hidden="true" />
          <span>{copy.reviewNotes(f.reviewNotes)}</span>
        </div>
      ) : null}

      {refusal ? (
        <div
          className={cn(NOTE, 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]')}
          role="status"
          data-testid="creative-card-refusal"
          data-reason={refusal.reason}
        >
          <CircleAlert aria-hidden="true" />
          <span>{copy.refusal(refusal.reason, refusal.reason === 'price_changed' ? credits : null)}</span>
        </div>
      ) : null}

      {f.failure ? (
        <div
          className={cn(NOTE, 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]')}
          data-testid="creative-card-failure"
        >
          <CircleAlert aria-hidden="true" />
          <span>{copy.failure[f.failure]}</span>
        </div>
      ) : null}

      {f.phase === 'rejected' ? (
        <p className="m-0 text-[11.5px] text-[var(--live-chrome-ink-muted)]">{copy.rejected}</p>
      ) : null}

      <div className={FOOT}>
        {f.phase === 'review' && !reading && f.price && (!f.price.bounded || f.price.expired) ? (
          <button
            type="button"
            className={exButton('pri', BUTTON)}
            onClick={onReprice}
            disabled={busy || !onReprice}
            data-testid="creative-card-reprice"
          >
            <Clock aria-hidden="true" />
            {copy.reprice}
          </button>
        ) : null}
        {actions.create && !reading ? (
          <button
            type="button"
            className={exButton('pri', BUTTON)}
            onClick={() => onDecide?.('run')}
            disabled={busy || !onDecide}
            data-testid="creative-card-create"
          >
            {pending === 'run' ? (
              <Spinner aria-hidden="true" className="animate-spin" />
            ) : (
              <WandSparkles aria-hidden="true" />
            )}
            {copy.create(credits)}
          </button>
        ) : null}
        {f.phase === 'review' ? (
          <button
            type="button"
            className={exButton('plain', BUTTON)}
            onClick={onAdjust}
            disabled={busy || !onAdjust}
            data-testid="creative-card-adjust"
          >
            <Pencil aria-hidden="true" />
            {copy.adjust}
          </button>
        ) : null}
        {actions.deliver && !reading ? (
          <>
            <button
              type="button"
              className={exButton('pri', BUTTON)}
              onClick={() => onDecide?.('schedule')}
              disabled={busy || !onDecide}
              data-testid="creative-card-schedule"
            >
              {pending === 'schedule' ? (
                <Spinner aria-hidden="true" className="animate-spin" />
              ) : (
                <Clock aria-hidden="true" />
              )}
              {copy.schedule}
            </button>
            <button
              type="button"
              className={exButton('plain', BUTTON)}
              onClick={() => onDecide?.('publish')}
              disabled={busy || !onDecide}
              data-testid="creative-card-publish"
            >
              {pending === 'publish' ? (
                <Spinner aria-hidden="true" className="animate-spin" />
              ) : (
                <ArrowRight aria-hidden="true" />
              )}
              {copy.publishNow}
            </button>
          </>
        ) : null}
        {openPlanner}
        {openCanvas}
      </div>
    </div>
  );
}

/**
 * The card for one project tab, wired to the project routes: reads the project's proposal, sends
 * the person's decision on the revision shown, and re-reads after it so a delivery is shown as
 * confirmed only from a read. Renders nothing until the project has a proposal.
 */
export function LiveCreativeCard({
  brandId,
  canvasId,
  sessionId,
  fallbackLocale = 'es',
}: {
  brandId: string;
  canvasId: string;
  /** The Jaina conversation (organic session) the proposal belongs to, when the chat knows it. */
  sessionId: string | null;
  fallbackLocale?: LiveLocale;
}) {
  const locale = useLiveCanvasLocale(fallbackLocale);
  const queryClient = useQueryClient();
  const read = useLiveProjectProposal(brandId, canvasId, sessionId);
  const decide = useDecideLiveProject(brandId, canvasId);
  const [pending, setPending] = useState<CreativeCardPending>(null);
  const [refusal, setRefusal] = useState<CreativeCardRefusal | null>(null);
  const [confirmedAt, setConfirmedAt] = useState<string | null>(null);
  const answer = read.data;
  const proposal = answer?.proposal ?? null;
  if (!answer || !proposal) return null;
  const session = answer.sessionId ?? proposal.sessionId;

  const onDecide = async (action: LiveProjectDecisionAction) => {
    setPending(action);
    setRefusal(null);
    try {
      const result = await decide.mutateAsync({
        sessionId: session,
        decision: { id: proposal.id, revision: proposal.revision, action },
      });
      if (result.outcome === 'refused' && result.reason) setRefusal({ reason: result.reason });
      // "Aplicado" only after a read: read the project's proposal again before saying it is done.
      const reread = await liveProjectsApi.proposal(brandId, canvasId, {
        sessionId: result.sessionId,
      });
      const key = liveProjectKeys.proposal(brandId, canvasId, sessionId);
      queryClient.setQueryData(key, reread);
      void rereadProjectProposals(queryClient, brandId, canvasId, key);
      if (reread.proposal?.status === 'delivered') setConfirmedAt(new Date().toISOString());
    } catch (error) {
      setRefusal({ reason: liveProjectFailureOf(error).error });
    } finally {
      setPending(null);
    }
  };

  const onReprice = async () => {
    setPending('reprice');
    setRefusal(null);
    try {
      const fresh = await liveProjectsApi.proposal(brandId, canvasId, {
        sessionId: session,
        reprice: true,
      });
      const key = liveProjectKeys.proposal(brandId, canvasId, sessionId);
      queryClient.setQueryData(key, fresh);
      void rereadProjectProposals(queryClient, brandId, canvasId, key);
    } catch (error) {
      setRefusal({ reason: liveProjectFailureOf(error).error });
    } finally {
      setPending(null);
    }
  };

  return (
    <CreativeCardView
      proposal={proposal}
      locale={locale}
      canvasHref={canvasHrefOf(answer.project.roomId, session)}
      pending={pending}
      refusal={refusal}
      confirmedAt={confirmedAt}
      reading={!read.isFetchedAfterMount || read.isRefetchError}
      onDecide={(action) => void onDecide(action)}
      onAdjust={() =>
        openCreativeAdjust({
          canvasId,
          proposalId: proposal.id,
          revision: proposal.revision,
          title: proposal.input.title,
        })
      }
      onReprice={() => void onReprice()}
    />
  );
}
