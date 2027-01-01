'use client';

// One canvas, drawn: the stream solver places its modules (the headline, then one section per
// turn, newest first) and every module renders in its frame. Used for Now and an opened saved
// canvas (the grid scrolls inside the stage), and for the modules one session produced (the page
// scrolls).
//
// Now has two layers (owner decision 2026-12-13): the shared BASE, the same for everyone on the
// brand, and below it the reader's PERSONAL layer, the answers to their own questions, which only
// they see. `layered` draws them as two streams in one scroller: the base first, then "Tus
// preguntas" with the personal modules, each in its own canvas order. The section is drawn only
// when the reader has personal modules, and a personal module landing never moves the base: the
// base is solved from its own modules alone.
//
// With `index`, each layer publishes what it laid out (its stream, modules and the section titles
// it drew) as the tab's index (../index): the tab bar lists the parts from it, with no read.
//
// With `ahora` (Now, when the Backend served Ahora's plan), the base is not solved: it is laid out
// in Ahora's order (../ahora/layout.ts), one titled section per slot, with each slot's menu beside
// its title, «Sin novedades» and what the reader took off after the last slot, and the pill
// «N novedades arriba» over the canvas. The personal layer («Tus preguntas») stays last.

import {
  type LiveLocale,
  type LiveModule,
  type LiveTabHeadline,
  liveAhoraSlot,
  liveModuleLayerOf,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid } from '@/components/icons';
import { comparePairing, useComparePairing } from '@/components/live/share/pairing';
import { liveCatalogArchetype } from '@/lib/live/catalogIndex';
import { cn } from '@/lib/utils';
import {
  AhoraLines,
  AhoraPill,
  AhoraSlotTools,
  ahoraLineId,
  InAhoraProvider,
} from '../ahora/AhoraParts';
import { type AhoraLine, ahoraLayout } from '../ahora/layout';
import { LivePauseBanner } from '../ahora/PauseBanner';
import { AhoraPauseSummary } from '../ahora/PauseSummary';
import { LivePauseProvider, useFramePause } from '../ahora/paused';
import { ahoraPlaceOf, ahoraToday } from '../ahora/places';
import { AhoraQuestions } from '../ahora/places/Questions';
import type { Ahora } from '../ahora/useAhora';
import { useCallCanvasSlots, useCallCells } from '../calllive/CallCanvasContext';
import { FormsProvider } from '../forms/FormsProvider';
import { contentSizeOf } from '../forms/size';
import { openingLabel } from '../index/copy';
import type { CanvasLayerIndex, TabIndexGroup } from '../index/model';
import { publishTabIndex, tabIndexKey } from '../index/store';
import { LiveGrid, liveSectionTitle } from '../layout/LiveGrid';
import { solveLiveStream, streamCount, streamOrder } from '../layout/solver';
import { LIVE_TYPE } from '../layout/typeScale';
import { OriginTally } from '../library/OriginTag';
import { groupRepeatedModules } from '../library/overload';
import { useWaitingParts, WaitingLabel, WaitingPartFrames } from '../progress/WaitingParts';
import { useLiveCanvasLocale } from '../shell/LiveLocaleProvider';
import { LiveEmpty, LiveShimmer } from '../states/LiveStates';
import { CanvasLede } from './CanvasLede';
import { LiveModuleFrame } from './LiveModuleFrame';
import { lazyPart, type Preloadable, preloadWhenIdle } from './lazyPart';
import { moduleBodyPartsToLoad } from './moduleBodies';
import { TabOpening } from './TabOpening';

// A compared pair (F10) is drawn only once someone compares: Compare is a chunk of its own.
const ComparePairPart = lazyPart('ComparePair', () =>
  import('@/components/live/share/Compare').then((loaded) => loaded.ComparePair),
);
preloadWhenIdle([ComparePairPart]);

/** The chunks these modules draw with that have not loaded yet: lane bodies and a compared pair. */
export function canvasPartsToLoad(modules: readonly LiveModule[]): Preloadable[] {
  const parts = moduleBodyPartsToLoad(modules);
  const paired = comparePairing(modules).modules.length < modules.length;
  if (paired && !ComparePairPart.loaded()) parts.push(ComparePairPart);
  return parts;
}

type LiveCanvasViewProps = {
  modules: readonly LiveModule[];
  /** The canvas order (`canvas.moduleIds`): its first module is the headline. */
  order?: readonly string[];
  emptyTitle?: string;
  emptyBody?: string;
  /** The canvas fills a stage and scrolls inside it (Now); otherwise the page scrolls. */
  scroll?: boolean;
  /** A whole canvas (Now, an opened one): its filter line and Jaina's suggestions under the brief. */
  lede?: boolean;
  /** Draw the shared base, then the reader's personal layer under its own label (Now). */
  layered?: boolean;
  /** A base tab's conclusion (4B): the page opens with it instead of a headline module. */
  opening?: LiveTabHeadline | null;
  /** Publishes what the canvas draws as this tab's index (`now` or a saved panel's id). */
  index?: { brandId: string; tab: string };
  /** Ahora's plan (Now): the base is laid out in its order instead of solved. */
  ahora?: Ahora | null;
};

/** Which part of a tab's index a layer is, and the layer's own title. */
type LayerIndex = { brandId: string; tab: string; part: 'base' | 'personal'; label?: string };

type Layers = {
  base: LiveModule[];
  baseOrder: string[] | undefined;
  personal: LiveModule[];
  personalOrder: string[] | undefined;
};

/** Splits a canvas into its base and personal layers, each keeping the canvas order. */
export function splitLayers(modules: readonly LiveModule[], order?: readonly string[]): Layers {
  const base: LiveModule[] = [];
  const personal: LiveModule[] = [];
  for (const module of modules) {
    (liveModuleLayerOf(module) === 'personal' ? personal : base).push(module);
  }
  const idsOf = (list: readonly LiveModule[]) => new Set(list.map((module) => module.id));
  const baseIds = idsOf(base);
  const personalIds = idsOf(personal);
  return {
    base,
    baseOrder: order?.filter((id) => baseIds.has(id)),
    personal,
    personalOrder: order?.filter((id) => personalIds.has(id)),
  };
}

export function LiveCanvasView({
  modules,
  order,
  emptyTitle,
  emptyBody,
  scroll = false,
  lede = false,
  layered = false,
  opening = null,
  index,
  ahora = null,
}: LiveCanvasViewProps) {
  const t = useTranslations('dashboard');
  const layers = useMemo(
    () => (layered ? splitLayers(modules, order) : null),
    [layered, modules, order],
  );
  // Many MCP calls of one kind fold into their newest module (display only, library/overload.ts).
  const [unfolded, setUnfolded] = useState(false);
  const folding = useMemo(() => (layers ? groupRepeatedModules(layers.personal) : null), [layers]);
  const live = (list: readonly LiveModule[]) => list.some((module) => module.state !== 'removed');
  // The answer being written (5A): its parts on their way hold their places in the reader's layer.
  const waiting = useWaitingParts(modules);
  const pageLocale = useLocale();
  const canvasLocale = useLiveCanvasLocale(
    pageLocale.toLowerCase().startsWith('es') ? 'es' : 'en',
  ) satisfies LiveLocale;
  // On Ahora the reader's questions are one list (approved S1/S2/S5): each row opens its
  // conversation. Without Ahora's plan they are drawn as modules, as before.
  const personal =
    layers && ahora ? (
      <AhoraQuestions
        at={ahora.live.at}
        index={index ? { ...index, label: t('live_now_layer_personal') } : undefined}
        locale={canvasLocale}
        modules={layers.personal.filter((module) => module.state !== 'removed')}
        order={layers.personalOrder}
        timeZone={ahora.live.timeZone}
      />
    ) : layers && (live(layers.personal) || (waiting?.stands.length ?? 0) > 0) ? (
      <section
        aria-label={t('live_now_layer_personal')}
        className="flex min-w-0 flex-col gap-6"
        data-testid="live-now-personal-layer"
      >
        <h2
          className={cn(LIVE_TYPE.note, 'px-3.5 uppercase tracking-wide')}
          data-testid="live-now-personal-label"
        >
          {t('live_now_layer_personal')}
          {waiting ? <WaitingLabel left={waiting.left} /> : null}
        </h2>
        <OriginTally
          className="px-3.5"
          modules={layers.personal}
          hidden={folding?.hidden ?? 0}
          expanded={unfolded}
          onToggle={() => setUnfolded((now) => !now)}
        />
        {live(layers.personal) ? (
          <CanvasLayer
            modules={unfolded || !folding ? layers.personal : folding.visible}
            order={layers.personalOrder}
            index={
              index
                ? { ...index, part: 'personal', label: t('live_now_layer_personal') }
                : undefined
            }
          />
        ) : null}
        {waiting ? <WaitingPartFrames parts={waiting.stands} /> : null}
      </section>
    ) : undefined;

  return (
    <CanvasLayer
      modules={layers ? layers.base : modules}
      order={layers ? layers.baseOrder : order}
      emptyTitle={emptyTitle}
      emptyBody={emptyBody}
      scroll={scroll}
      lede={lede}
      after={personal}
      opening={opening}
      index={index ? { ...index, part: 'base' } : undefined}
      ahora={layers ? ahora : null}
    />
  );
}

/** A folded or taken-off slot as a row of the tab's index: grey, and it takes the reader to its line. */
function lineGroup(key: string, label: string, lines: readonly AhoraLine[]): TabIndexGroup {
  return {
    key,
    label,
    count: null,
    collapsible: false,
    rows: lines.map((line) => {
      const type = liveAhoraSlot(line.id)?.members[0];
      return {
        key: `${key}:${line.id}`,
        target: { kind: 'element', id: ahoraLineId(line.id) },
        title: line.title,
        icon: (type && liveCatalogArchetype(type)) || 'narrative',
        state: 'empty',
        trail: null,
        ...(line.note ? { emptyNote: line.note } : {}),
      };
    }),
  };
}

/**
 * The modules as the layout sees them: one reading again (pending: a refresh, a window switch, the
 * read that reconciles a canvas painted from the browser) is laid out with the last answer it drew,
 * so its cell keeps the size and the place that answer gave it and nothing on the canvas jumps.
 * The frame still draws the module as it is (its body holds the last read, archetypes/heldRead).
 */
export function layoutModulesOf(
  modules: readonly LiveModule[],
  lastReady: ReadonlyMap<string, LiveModule>,
): LiveModule[] {
  return modules.map((module) => {
    if (module.envelope.status !== 'pending') return module;
    const last = lastReady.get(module.id);
    return last && last.type === module.type && last.envelope.status === 'ready'
      ? { ...module, envelope: last.envelope }
      : module;
  });
}

function useLayoutModules(modules: readonly LiveModule[]): LiveModule[] {
  const lastReady = useRef(new Map<string, LiveModule>());
  // Read during render, written after commit (as ArchetypeBody holds its last read).
  const layout = useMemo(() => layoutModulesOf(modules, lastReady.current), [modules]);
  useEffect(() => {
    const held = lastReady.current;
    const present = new Set(modules.map((module) => module.id));
    for (const id of held.keys()) if (!present.has(id)) held.delete(id);
    for (const module of modules)
      if (module.envelope.status === 'ready') held.set(module.id, module);
  }, [modules]);
  return layout;
}

/** One stream of modules drawn on the open canvas; `after` follows it in the same scroller. */
function CanvasLayer({
  modules,
  order,
  emptyTitle,
  emptyBody,
  scroll = false,
  lede = false,
  after,
  opening = null,
  index,
  ahora = null,
}: Omit<LiveCanvasViewProps, 'layered' | 'index'> & { after?: ReactNode; index?: LayerIndex }) {
  const t = useTranslations('dashboard');
  const pageLocale = useLocale();
  const locale = useLiveCanvasLocale(
    pageLocale.toLowerCase().startsWith('es') ? 'es' : 'en',
  ) satisfies LiveLocale;
  // A call's board (calllive): its header in the lede's place, its proposals after the last band,
  // and no headline piece, so the board reads as the grid the call is looking at. A card about a
  // module on the board is drawn in its own cell right after that module (screen 12).
  const call = useCallCanvasSlots();
  // A compared copy (F10) is drawn with its original as one pair.
  const pairing = useComparePairing(modules);
  // A pair draws two sides in its original's slot, so that slot is at least L wide.
  const laidOut = useMemo(
    () =>
      pairing.modules.map((module) =>
        pairing.pairOf(module.id) && (module.size === 'S' || module.size === 'M')
          ? { ...module, size: 'L' as const }
          : module,
      ),
    [pairing],
  );
  const forLayout = useLayoutModules(laidOut);
  // Paused for non-payment (S5): Now's own read when it has one, else the Live frame's.
  const framePause = useFramePause();
  const pause = ahora ? ahora.pause : (framePause ?? null);
  const arranged = useMemo(
    () =>
      ahora
        ? ahoraLayout({
            shown: ahora.shown,
            live: ahora.live,
            modules: forLayout,
            locale,
            contentOf: contentSizeOf,
            paused: Boolean(pause),
            scoutQuiet: Boolean(ahora.scoutNight?.quiet),
          })
        : null,
    [ahora, forLayout, locale, pause],
  );
  const inAhora = useMemo(
    () => ({ on: Boolean(ahora), echoes: arranged?.echoes ?? new Set<string>() }),
    [ahora, arranged],
  );
  const cells = useCallCells(forLayout, call?.cells);
  const drawn = useMemo(
    () => (cells.extra.length > 0 ? [...laidOut, ...cells.extra] : laidOut),
    [laidOut, cells],
  );
  const drawnById = useMemo(() => new Map(drawn.map((module) => [module.id, module])), [drawn]);
  const ahoraDay = useMemo(
    () =>
      ahora
        ? {
            today: ahoraToday(ahora.live),
            timeZone: ahora.live.timeZone,
            now: Number.isNaN(Date.parse(ahora.live.at)) ? null : Date.parse(ahora.live.at),
          }
        : null,
    [ahora],
  );
  // A paired original keeps the width its pair needs: its content alone would size it smaller.
  const stream = useMemo(
    () =>
      arranged?.stream ??
      solveLiveStream(
        cells.extra.length > 0 ? [...forLayout, ...cells.extra] : forLayout,
        order,
        (module) => (pairing.pairOf(module.id) ? null : contentSizeOf(module)),
        { headline: !opening && !call, beside: cells.beside },
      ),
    [arranged, forLayout, order, pairing, opening, call, cells],
  );
  // Forms avoid repeats in the order a person reads the canvas: headline, then newest first.
  const readingOrder = useMemo(() => {
    const byId = new Map(laidOut.map((module) => [module.id, module]));
    return streamOrder(stream).flatMap((id) => byId.get(id) ?? []);
  }, [laidOut, stream]);

  // The tab's index reads what this layer laid out, as it laid it out (a reference, no copy).
  const sectionLabels = useMemo(
    () =>
      Object.fromEntries(
        stream.sections.map((section) => [section.key, liveSectionTitle(t, section)]),
      ),
    [stream, t],
  );
  const indexBrand = index?.brandId;
  const indexTab = index?.tab;
  const indexPart = index?.part;
  const indexLabel = index?.label;
  const openingName = opening
    ? openingLabel(opening.locale, opening.status === 'answer' && Boolean(opening.decision))
    : null;
  const quietLabel = t('live_ahora_quiet_title');
  const hiddenLabel = t('live_ahora_hidden_title');
  const pausedLabel = t('live_ahora_paused_title');
  const lineGroups = useMemo(
    () =>
      arranged
        ? [
            lineGroup('ahora-paused', pausedLabel, arranged.paused),
            lineGroup('ahora-quiet', quietLabel, arranged.quiet),
            lineGroup('ahora-hidden', hiddenLabel, arranged.hidden),
          ]
        : null,
    [arranged, quietLabel, hiddenLabel, pausedLabel],
  );
  useEffect(() => {
    if (!indexBrand || !indexTab || !indexPart) return;
    const published: CanvasLayerIndex = {
      stream,
      modules: laidOut,
      sectionLabels,
      ...(indexLabel ? { label: indexLabel } : {}),
      opening: openingName ? { label: openingName } : null,
      ...(lineGroups ? { groups: lineGroups } : {}),
    };
    return publishTabIndex(tabIndexKey(indexBrand, indexTab), indexPart, published);
  }, [
    indexBrand,
    indexTab,
    indexPart,
    indexLabel,
    stream,
    laidOut,
    sectionLabels,
    openingName,
    lineGroups,
  ]);

  // Ahora: what follows its slots (folded, taken off), then the reader's questions.
  const tail =
    ahora && arranged ? (
      <>
        <AhoraLines
          ahora={ahora}
          hidden={arranged.hidden}
          locale={locale}
          pause={pause}
          paused={arranged.paused}
          quiet={arranged.quiet}
        />
        {after}
      </>
    ) : (
      after
    );

  const placed = streamCount(stream);
  if (placed === 0 && !tail && !opening && !call) {
    return (
      <LiveEmpty
        className={cn('py-16', scroll && 'm-4 md:absolute md:inset-0 md:m-6')}
        data-testid="live-empty"
        icon={<LayoutGrid />}
        message={emptyBody ?? t('live_now_empty_body')}
        title={emptyTitle ?? t('live_now_empty_title')}
      />
    );
  }

  return (
    // Each module on the canvas draws with its own visual form (forms/choose).
    <InAhoraProvider value={inAhora}>
      <LivePauseProvider value={pause}>
        <FormsProvider modules={readingOrder}>
          <LiveGrid
            // The Live frame draws the banner on every tab; drawn without a frame (the gallery, a
            // test), Ahora draws it itself.
            banner={
              pause && (framePause === undefined || (ahora && pause.summary)) ? (
                <>
                  {framePause === undefined ? (
                    <LivePauseBanner locale={locale} pause={pause} />
                  ) : null}
                  {/* S5's summary opens Ahora while paused: what waits, from stored counts. */}
                  {ahora && pause.summary ? (
                    <AhoraPauseSummary
                      className="mt-4"
                      locale={locale}
                      now={ahoraDay?.now ?? null}
                      summary={pause.summary}
                      today={ahoraDay?.today ?? null}
                    />
                  ) : null}
                </>
              ) : undefined
            }
            stream={stream}
            modules={drawn}
            scroll={scroll}
            lede={call ? call.lede : lede ? <CanvasLede scout={!ahora} /> : undefined}
            top={ahora ? <AhoraPill ahora={ahora} /> : undefined}
            dense={Boolean(ahora)}
            renderSection={
              ahora
                ? (section, tools) =>
                    ahoraPlaceOf({
                      section,
                      byId: drawnById,
                      locale,
                      day: ahoraDay,
                      tools,
                      scoutNight: ahora.scoutNight?.findings,
                    })
                : undefined
            }
            sectionTools={
              ahora
                ? (section) =>
                    section.slot ? (
                      <AhoraSlotTools
                        ahora={ahora}
                        slot={section.slot}
                        title={section.title ?? section.slot}
                      />
                    ) : null
                : undefined
            }
            after={
              call ? (
                <>
                  {tail}
                  {call.after(cells.placed)}
                </>
              ) : (
                tail
              )
            }
            opening={opening ? <TabOpening headline={opening} modules={modules} /> : undefined}
            renderModule={(module, { headline }) => {
              const cell = cells.cells.get(module.id);
              if (cell) return cell.node;
              const pair = pairing.pairOf(module.id);
              return pair ? (
                // A cell has a fixed height: the pair scrolls inside it, as a module body does.
                <div className="h-full min-h-0 overflow-y-auto">
                  <Suspense
                    fallback={
                      <div aria-hidden="true" data-testid="live-archetype-loading">
                        <LiveShimmer className="h-full min-h-36 w-full" />
                      </div>
                    }
                  >
                    <ComparePairPart.Component
                      original={pair.original}
                      copy={pair.copy}
                      link={pair.link}
                    />
                  </Suspense>
                </div>
              ) : (
                <LiveModuleFrame
                  module={module}
                  state="active"
                  variant={headline ? 'headline' : 'full'}
                />
              );
            }}
          />
        </FormsProvider>
      </LivePauseProvider>
    </InAhoraProvider>
  );
}
