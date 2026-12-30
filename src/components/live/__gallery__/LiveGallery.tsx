'use client';

// The Live gallery (dev only, /[locale]/live-gallery): every archetype in every state and every
// visual form, in English and Spanish, each in a fixed slot the size of a canvas cell, drawn by
// the real components (<ArchetypeBody/>, <VisualCard/>). It is the surface the visual safety net
// screenshots and audits (e2e/live-visual). Query params narrow it:
//   ?lang=en|es   one language (default both) · ?kind=archetype|form · ?state=<gallery state>
//   ?only=<substring of an item id> · ?kind=canvas  only the whole invented canvas (canvas.ts)
//   ?kind=chat  the chat answers, Jaina's and the Organic agent's (chat.ts) — only there: the
//   canvas draws the sections near the viewport, so anything added to the default page moves
//   which ones its screenshot holds
//   ?kind=opening  each base tab opening with its conclusion, proof and decision (opening.ts)
//   ?kind=wait&frame=0..3  the two-beat wait, one frame: chat and canvas side by side (opening.ts)
//   ?kind=ahora&scene=morning|afternoon|pill|paused|first-open|lacking|quiet  Ahora in its plan's
//   order (ahora.ts), at the width the canvas has beside the chat; `&plain=1` draws the same
//   canvas solved, as Now drew it before; on `paused`, `&payer=owner` is a team member who is not
//   the owner. The last three are boards found on real brands, rebuilt with invented data
//   ?kind=frame-pause  the Live frame paused for non-payment (S5): a tab that is not Ahora with the
//   frame's banner, beside Jaina's chat waiting; `&plain=1` is before, `&payer=owner` an admin

import { type LiveAhoraPlan, type LiveSize, splitChatAnswer } from '@continuum/contracts';
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { liveSuggestionsQueryKeys } from '@/lib/live/suggestions';
import { cn } from '@/lib/utils';
import { risenSlots } from '../ahora/layout';
import { LivePauseBanner } from '../ahora/PauseBanner';
import { LivePauseProvider } from '../ahora/paused';
import type { Ahora } from '../ahora/useAhora';
import { ArchetypeBody } from '../archetypes/ArchetypeBody';
import { LIVE_ARCHETYPES, preloadArchetypes } from '../archetypes/registry';
import { LiveSkyHost } from '../backdrop/LiveSky';
import { LIVE_BACKDROPS, type LiveBackdrop } from '../backdrop/liveBackdrop';
import { ChatAnswer, preloadChatActions } from '../composer/ChatAnswer';
import { FoldedAnswer } from '../composer/FoldedAnswer';
import { LiveChat } from '../composer/LiveChat';
import { shortAnswer } from '../composer/shortAnswer';
import {
  ConclusionUpdated,
  ProgressBuilt,
  progressShows,
  TurnProgress,
  withConclusion,
} from '../composer/TurnProgress';
import { formById, shapeOfModule, VisualCard } from '../forms';
import { inboxQueryKeys } from '../inbox/keys';
import { LiveCanvasView } from '../now/LiveCanvasView';
import { LiveModuleFrame } from '../now/LiveModuleFrame';
import { setActiveTurnProgress } from '../progress/store';
import { LIVE_BACKDROP_LAYER, LIVE_CANVAS_BACKDROP_HOST } from '../shell/frame';
import {
  createHarnessQueryClient,
  LIVE_HARNESS_BRAND_ID,
  LiveFrameHarness,
} from '../shell/LiveFrameHarness';
import {
  AHORA_PAUSE,
  AHORA_BOARD_SCENES,
  AHORA_SCENES,
  AHORA_TIME_ZONE,
  type AhoraScene,
  ahoraScene,
  ahoraSceneHistory,
  ahoraSceneInbox,
  pausedForPayment,
} from './ahora';
import { GALLERY_CANVAS_TURN, galleryCanvas, galleryCanvasId, galleryLede } from './canvas';
import { galleryChatAnswers } from './chat';
import type { GalleryLocale } from './fixtures';
import { type GalleryItem, galleryItems, OWN_PAGE_STATES } from './items';
import { GALLERY_OPENING_TABS, galleryOpening, galleryWait } from './opening';
import '../tokens.generated.css';

/** Canvas cells: S/M sit in the rail (4 of 12 columns), L/XL in the focus zone. */
const SLOT: Record<LiveSize, { width: number; height: number }> = {
  S: { width: 300, height: 288 },
  M: { width: 380, height: 288 },
  L: { width: 620, height: 352 },
  XL: { width: 820, height: 352 },
};

const LOCALES: readonly GalleryLocale[] = ['en', 'es'];

function formatAsOf(asOf: string | undefined, locale: GalleryLocale): string | null {
  if (!asOf) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(asOf),
  );
}

function ItemBody({ item }: { item: GalleryItem }) {
  const { module } = item;
  if (item.kind === 'archetype') return <ArchetypeBody module={module} />;
  const form = item.formId ? formById(item.formId) : undefined;
  const shape = shapeOfModule(module);
  if (!form || !shape) return <ArchetypeBody module={module} />;
  const Renderer = LIVE_ARCHETYPES[module.archetype];
  const data = module.envelope.status === 'ready' ? module.envelope.data : undefined;
  return (
    <div className="@container/body h-full min-w-0">
      <VisualCard
        dataView={<Renderer data={data} module={module} size={module.size} />}
        form={form}
        module={module}
        shape={shape}
        size={module.size}
      />
    </div>
  );
}

function GallerySlot({ item }: { item: GalleryItem }) {
  const t = useTranslations('dashboard');
  const slot = SLOT[item.module.size];
  const asOf = item.state === 'stale' ? formatAsOf(item.module.envelope.asOf, item.locale) : null;
  const label =
    item.kind === 'form'
      ? `${item.formId} · ${item.archetype}`
      : `${item.archetype} · ${item.state}`;
  // The real frame (read-only, in the harness); the gallery only chooses the body it draws.
  const renderBody = useCallback(() => <ItemBody item={item} />, [item]);
  return (
    <figure className="flex min-w-0 flex-col gap-1.5" data-gallery-item={item.id}>
      <figcaption className="flex min-w-0 items-baseline justify-between gap-2 font-mono text-[11px] text-muted-foreground">
        <span className="truncate">{label}</span>
        <span className="shrink-0">
          {asOf ? (
            <span data-gallery-as-of="">{t('live_module_as_of', { time: asOf })} · </span>
          ) : null}
          {item.module.size} · {item.locale}
        </span>
      </figcaption>
      <div
        className="[container-type:size] [container-name:piece]"
        style={{ width: slot.width, maxWidth: 'calc(100vw - 32px)', height: slot.height }}
      >
        <LiveModuleFrame module={item.module} renderBody={renderBody} state="active" />
      </div>
    </figure>
  );
}

/** A whole canvas, drawn by the real canvas view and frames in a read-only harness, with its lede
 *  (Jaina's suggestions) seeded into the cache: the harness is offline, nothing is read. */
/** The canvas as Now draws it; `backdrop` lays the canvas's backdrop (and its sky) behind it. */
function GalleryCanvas({
  locale,
  backdrop,
}: {
  locale: GalleryLocale;
  backdrop: LiveBackdrop | null;
}) {
  const { modules, order } = useMemo(() => galleryCanvas(locale), [locale]);
  const client = useQueryClient();
  const canvasId = galleryCanvasId(locale);
  useState(() => {
    const lede = galleryLede(locale, modules);
    // Held as never stale: the lede's own read must not reach for a Backend the gallery lacks.
    const updatedAt = Date.now() + 365 * 24 * 60 * 60_000;
    client.setQueryData(
      liveSuggestionsQueryKeys.list(LIVE_HARNESS_BRAND_ID, locale),
      lede.suggestions,
      { updatedAt },
    );
    return true;
  });
  const caption = `${locale}.canvas · ${modules.length}`;
  return (
    <figure
      className="flex w-full max-w-[1280px] min-w-0 flex-col gap-1.5"
      data-gallery-item={`${locale}.canvas`}
    >
      <figcaption className="font-mono text-[11px] text-muted-foreground">{caption}</figcaption>
      <LiveFrameHarness canvasTurn={GALLERY_CANVAS_TURN} client={client} shownCanvasId={canvasId}>
        {backdrop ? (
          <div className={cn('relative bg-background', LIVE_CANVAS_BACKDROP_HOST)}>
            <div aria-hidden="true" className={LIVE_BACKDROP_LAYER} data-live-backdrop={backdrop} />
            <LiveSkyHost backdrop={backdrop}>
              <div>
                <LiveCanvasView lede modules={modules} order={order} />
              </div>
            </LiveSkyHost>
          </div>
        ) : (
          <LiveCanvasView lede modules={modules} order={order} />
        )}
      </LiveFrameHarness>
    </figure>
  );
}

/** An answer in the Live chat, at the chat's width: the question, then the answer as drawn. */
function GalleryChat({ locale }: { locale: GalleryLocale }) {
  return (
    <>
      {galleryChatAnswers(locale).map((entry) => {
        const { body, ...lines } = splitChatAnswer(entry.answer);
        return (
          <figure
            className="flex min-w-0 flex-col gap-1.5"
            data-gallery-item={`${locale}.chat.${entry.id}`}
            key={entry.id}
          >
            <figcaption className="font-mono text-[11px] text-muted-foreground">
              chat · {entry.agent} · {locale}
            </figcaption>
            <div
              className={cn(
                'flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5',
                // The open fold sticks to the foot of the chat's scroller; here the card is that
                // scroller, so the button stays where the text puts it whatever the viewport.
                entry.fold && 'overflow-hidden',
              )}
              style={{ width: 400, maxWidth: 'calc(100vw - 32px)' }}
            >
              <p className="self-end rounded-xl rounded-br-sm bg-muted px-3 py-2 text-sm">
                {entry.question}
              </p>
              {entry.fold ? (
                <FoldedAnswer
                  {...lines}
                  brandId={LIVE_HARNESS_BRAND_ID}
                  defaultOpen={entry.fold === 'open'}
                  onAsk={() => undefined}
                  onBeside={() => undefined}
                  summary={shortAnswer(body)}
                  text={body}
                  turnKey={`gallery-${locale}-${entry.id}`}
                />
              ) : (
                <ChatAnswer
                  {...lines}
                  // The gallery draws the buttons live; a tap sends nothing.
                  onAsk={() => undefined}
                  brandId={LIVE_HARNESS_BRAND_ID}
                  text={body}
                  turnKey={`gallery-${locale}-${entry.id}`}
                />
              )}
            </div>
          </figure>
        );
      })}
    </>
  );
}

/** A base tab as it opens (4B): its conclusion, proof and decision over the tab's own modules. */
function GalleryOpenings({ locale }: { locale: GalleryLocale }) {
  return (
    <>
      {GALLERY_OPENING_TABS.map((tab) => (
        <GalleryOpening key={tab} locale={locale} tab={tab} />
      ))}
    </>
  );
}

function GalleryOpening({
  locale,
  tab,
}: {
  locale: GalleryLocale;
  tab: (typeof GALLERY_OPENING_TABS)[number];
}) {
  const { modules, opening } = useMemo(() => galleryOpening(locale, tab), [locale, tab]);
  const client = useQueryClient();
  return (
    <figure
      className="flex w-full max-w-[1280px] min-w-0 flex-col gap-1.5"
      data-gallery-item={`${locale}.opening.${tab}`}
    >
      <figcaption className="font-mono text-[11px] text-muted-foreground">
        opening · {tab} · {locale}
      </figcaption>
      <LiveFrameHarness client={client}>
        <LiveCanvasView modules={modules} opening={opening} order={modules.map((m) => m.id)} />
      </LiveFrameHarness>
    </figure>
  );
}

/** Ahora as the Now tab draws it: the scene's plan held, the pill when something would climb. */
const noSessionTab = () => undefined;

function GalleryAhora({
  locale,
  scene,
  plain,
  payer,
}: {
  locale: GalleryLocale;
  scene: AhoraScene;
  plain: boolean;
  payer: 'you' | 'owner';
}) {
  const drawn = useMemo(() => ahoraScene(scene, locale), [scene, locale]);
  const [held, setHeld] = useState<LiveAhoraPlan>(drawn.shown);
  const client = useQueryClient();
  useState(() => {
    // The approval queue «Lo que espera de ti» reads and what it already decided, held as never
    // stale: the harness reads nothing.
    const updatedAt = Date.now() + 365 * 24 * 60 * 60_000;
    client.setQueryData(
      inboxQueryKeys.list(LIVE_HARNESS_BRAND_ID, 'pending'),
      ahoraSceneInbox(scene, locale),
      { updatedAt },
    );
    client.setQueryData(
      inboxQueryKeys.list(LIVE_HARNESS_BRAND_ID, 'history'),
      ahoraSceneHistory(scene, locale),
      { updatedAt },
    );
    client.setQueryData(inboxQueryKeys.sync(LIVE_HARNESS_BRAND_ID), { changed: 0 }, { updatedAt });
    return true;
  });
  const ahora: Ahora = {
    shown: held,
    live: drawn.live,
    risen: held === drawn.live ? [] : risenSlots(held, drawn.live),
    adopt: () => setHeld(drawn.live),
    arrange: () => undefined,
    arranging: false,
    pause:
      scene === 'paused'
        ? { ...AHORA_PAUSE, payer, canAsk: payer === 'owner', timeZone: AHORA_TIME_ZONE }
        : null,
    // The real boards: Scout read the night and found nothing, as it did on them.
    ...((AHORA_BOARD_SCENES as readonly string[]).includes(scene)
      ? { scoutNight: { findings: [], quiet: true } }
      : {}),
  };
  return (
    <figure
      className="flex min-w-0 flex-col gap-1.5"
      data-gallery-item={`${locale}.ahora.${scene}${plain ? '.plain' : ''}`}
      style={{ width: 948, maxWidth: 'calc(100vw - 32px)' }}
    >
      <figcaption className="font-mono text-[11px] text-muted-foreground">
        ahora · {scene} · {locale}
        {plain ? ' · before' : ''}
      </figcaption>
      {/* A question opens its conversation in the shell; here there is no Sessions tab to open. */}
      <LiveFrameHarness client={client} onOpenSession={noSessionTab}>
        <LiveCanvasView
          layered
          lede
          modules={drawn.modules}
          order={drawn.order}
          ahora={plain ? null : ahora}
        />
      </LiveFrameHarness>
    </figure>
  );
}

const TAB_TYPES = new Set([
  'home-goal',
  'home-pacing',
  'paid-account-read',
  'opt-portfolios',
  'organic-top-posts',
  'creative-dna',
]);

/**
 * The Live frame paused for non-payment (S5): what LiveShell draws on a tab that is not Ahora — the
 * frame's banner over the tab's canvas — beside Jaina's chat, which waits. `plain` is before: the
 * banner lived on Ahora only and the chat asked as always.
 */
function GalleryFramePause({
  locale,
  plain,
  payer,
}: {
  locale: GalleryLocale;
  plain: boolean;
  payer: 'you' | 'owner';
}) {
  // A tab of paid reads, as the Backend serves them to a locked brand, before and after alike: what
  // changed is the frame's banner and the chat.
  const tab = useMemo(
    () =>
      galleryCanvas(locale)
        .modules.filter((module) => TAB_TYPES.has(module.type))
        .map((module) => pausedForPayment(module, locale)),
    [locale],
  );
  const client = useQueryClient();
  const pause = plain
    ? null
    : { ...AHORA_PAUSE, payer, canAsk: payer === 'owner', timeZone: AHORA_TIME_ZONE };
  return (
    <figure
      className="flex w-full max-w-[1320px] min-w-0 flex-col gap-1.5"
      data-gallery-item={`${locale}.frame-pause${plain ? '.plain' : ''}`}
    >
      <figcaption className="font-mono text-[11px] text-muted-foreground">
        frame · paused · {payer} · {locale}
        {plain ? ' · before' : ''}
      </figcaption>
      <LiveFrameHarness client={client}>
        <LivePauseProvider value={pause}>
          <div className="flex h-[760px] min-w-0 overflow-hidden rounded-xl border border-border bg-background">
            <div
              className="flex w-[360px] shrink-0 flex-col border-border border-r pt-3"
              data-gallery-chat
            >
              <LiveChat
                adAccountId={null}
                brandId={LIVE_HARNESS_BRAND_ID}
                brandName="Studio"
                className="min-h-0 flex-1"
                userId={null}
              />
            </div>
            <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
              {pause ? (
                <LivePauseBanner
                  className="relative mx-4 mt-4 shrink-0 md:mx-6"
                  locale={locale}
                  pause={pause}
                />
              ) : null}
              <div className="min-h-0 flex-1 overflow-hidden">
                <LiveCanvasView layered modules={tab} order={tab.map((module) => module.id)} />
              </div>
            </main>
          </div>
        </LivePauseProvider>
      </LiveFrameHarness>
    </figure>
  );
}

/** One frame of the two-beat wait (5A): the chat's turn beside the canvas's layer for it. */
function GalleryWait({ locale, frame }: { locale: GalleryLocale; frame: number }) {
  const { question, frames, modules } = useMemo(() => galleryWait(locale), [locale]);
  const shown = frames[Math.min(Math.max(frame, 0), frames.length - 1)];
  const client = useQueryClient();
  useEffect(() => {
    setActiveTurnProgress(shown?.streaming ? shown.progress : null);
    return () => setActiveTurnProgress(null);
  }, [shown]);
  if (!shown) return null;
  const onCanvas = modules.filter((module) => shown.landed.includes(module.type));
  const { text, updated } = withConclusion(shown.text, shown.progress);
  const { body, ...lines } = splitChatAnswer(text);
  return (
    <figure
      className="flex w-full max-w-[1320px] min-w-0 flex-col gap-1.5"
      data-gallery-item={`${locale}.wait.${frame}`}
    >
      <figcaption className="font-mono text-[11px] text-muted-foreground">
        wait · frame {frame} · {(shown.progress.atMs / 1000).toFixed(1)} s · {locale}
      </figcaption>
      <div className="flex min-w-0 flex-col-reverse items-start gap-4 lg:flex-row">
        <div className="min-w-0 flex-1">
          <LiveFrameHarness client={client}>
            <LiveCanvasView
              layered
              modules={onCanvas}
              order={onCanvas.map((module) => module.id)}
            />
          </LiveFrameHarness>
        </div>
        <div
          className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5"
          style={{ width: 400, maxWidth: 'calc(100vw - 32px)' }}
        >
          <p className="self-end rounded-xl rounded-br-sm bg-muted px-3 py-2 text-sm">{question}</p>
          <ProgressBuilt progress={shown.progress} />
          <ChatAnswer
            {...lines}
            brandId={LIVE_HARNESS_BRAND_ID}
            mode={shown.streaming ? 'streaming' : undefined}
            onAsk={() => undefined}
            text={body}
            turnKey={`gallery-wait-${locale}-${frame}`}
          />
          {updated ? <ConclusionUpdated /> : null}
          {progressShows(shown.progress) ? (
            <TurnProgress progress={shown.progress} working={shown.streaming} />
          ) : null}
        </div>
      </div>
    </figure>
  );
}

function LocaleSection({
  locale,
  messages,
  filter,
  canvas,
  chat,
  opening = false,
  wait = null,
  ahora = null,
  framePause = false,
  plain = false,
  payer = 'you',
  backdrop,
}: {
  locale: GalleryLocale;
  messages: AbstractIntlMessages;
  filter: (item: GalleryItem) => boolean;
  canvas: boolean;
  chat: boolean;
  opening?: boolean;
  wait?: number | null;
  ahora?: AhoraScene | null;
  framePause?: boolean;
  plain?: boolean;
  payer?: 'you' | 'owner';
  backdrop: LiveBackdrop | null;
}) {
  const { items, uncoveredForms } = useMemo(() => galleryItems(locale), [locale]);
  const shown = items.filter(filter);
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <section
        aria-label={`Live gallery (${locale})`}
        className="flex flex-col gap-4"
        data-gallery-locale={locale}
        lang={locale}
      >
        <h2 className="font-semibold text-foreground text-lg">
          {locale === 'es' ? 'Español' : 'English'} · {shown.length}
        </h2>
        {uncoveredForms.length > 0 ? (
          <p className="text-destructive text-sm" data-gallery-uncovered={uncoveredForms.join(',')}>
            No fixture fits: {uncoveredForms.join(', ')}
          </p>
        ) : null}
        <div className="flex flex-wrap items-start gap-4">
          {shown.map((item) => (
            <GallerySlot item={item} key={item.id} />
          ))}
        </div>
        {canvas ? <GalleryCanvas backdrop={backdrop} locale={locale} /> : null}
        {chat ? (
          <div className="flex flex-wrap items-start gap-4">
            <GalleryChat locale={locale} />
          </div>
        ) : null}
        {opening ? <GalleryOpenings locale={locale} /> : null}
        {wait !== null ? <GalleryWait frame={wait} locale={locale} /> : null}
        {ahora ? <GalleryAhora locale={locale} payer={payer} plain={plain} scene={ahora} /> : null}
        {framePause ? <GalleryFramePause locale={locale} payer={payer} plain={plain} /> : null}
      </section>
    </NextIntlClientProvider>
  );
}

export function LiveGallery({
  messages,
}: {
  messages: Record<GalleryLocale, AbstractIntlMessages>;
}) {
  const params = useSearchParams();
  // Executable forms preview through React Query mutations, as they do on the canvas; queries wait
  // to be asked, so a drawn frame reads nothing from the network.
  const [queryClient] = useState(createHarnessQueryClient);
  // Drawn in the browser only: relative times ("2 hours ago") read the clock, and the specs freeze
  // the browser's clock, so a server render would disagree with the first client paint.
  const [mounted, setMounted] = useState(false);
  // Heavy renderers load lazily on the canvas; the gallery waits for all of them, so a screenshot
  // never catches a loading placeholder.
  useEffect(() => {
    let live = true;
    void Promise.all([preloadArchetypes(), preloadChatActions()]).then(() => {
      if (live) setMounted(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const lang = params.get('lang');
  const kind = params.get('kind');
  const state = params.get('state');
  const only = params.get('only');
  // `?backdrop=stars` draws the canvas over a backdrop, as "…" › Fondo would.
  const backdrop = LIVE_BACKDROPS.find((one) => one === params.get('backdrop')) ?? null;
  const canvas = (!kind || kind === 'canvas') && !state && (!only || 'canvas'.includes(only));
  const chat = kind === 'chat';
  const opening = kind === 'opening';
  const wait = kind === 'wait' ? Number(params.get('frame') ?? 0) : null;
  const ahora =
    kind === 'ahora'
      ? (AHORA_SCENES.find((scene) => scene === params.get('scene')) ?? 'morning')
      : null;
  const framePause = kind === 'frame-pause';
  const plain = params.get('plain') === '1';
  const payer = params.get('payer') === 'owner' ? 'owner' : 'you';
  const filter = (item: GalleryItem) =>
    (!kind || item.kind === kind) &&
    (state ? item.state === state : !OWN_PAGE_STATES.has(item.state)) &&
    (!only || item.id.includes(only));
  const locales = LOCALES.filter((locale) => !lang || locale === lang);
  if (!mounted) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <LiveFrameHarness client={queryClient}>
        <main
          className="flex min-h-screen flex-col gap-10 bg-background p-4 text-foreground sm:p-6"
          data-testid="live-gallery"
        >
          <h1 className="font-semibold text-xl">Live gallery</h1>
          {locales.map((locale) => (
            <LocaleSection
              canvas={canvas}
              backdrop={backdrop}
              chat={chat}
              filter={filter}
              opening={opening}
              wait={wait}
              ahora={ahora}
              framePause={framePause}
              plain={plain}
              payer={payer}
              key={locale}
              locale={locale}
              messages={messages[locale]}
            />
          ))}
        </main>
      </LiveFrameHarness>
    </QueryClientProvider>
  );
}
