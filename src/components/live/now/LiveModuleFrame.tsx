'use client';

// The frame every Live module renders in: who placed it (origin chip), what it answers (title),
// why it is here (reason), its honest state, and what the person can do with it (pin, lock,
// resize, refresh, remove). Under the header sits the Recipe (F03: the question and its chips, with
// undo, F07); the body is the archetype renderer (lane E's ArchetypeBody), which owns the envelope
// states; the frame only names them in a badge. Below the body: a source that stopped answering
// (F34) and at most one suggestion (F04). The whole frame glows when its statement changes (F07)
// or when a knowledge edit recomputed it (F32).
//
// V2: the body is LiveModuleBody (lane O's calendar, lane C's creatives, lane M's scenario and
// threshold), and a funnel missing its sales offers the CSV (F37). One way of writing for everyone
// (owner decision): every module draws as written, with no expert / client level and no client view.
//
// V3.1 (the demo's piece): a card is its title, its chart or figures, and one short "why" chip —
// no other prose. The header row holds the title, at most one state badge (the envelope's status,
// else "Transformado" on the turn a later question transformed it in place, else "Anterior"), and
// the source tag with its "N consultas" note. The "…" menu (shown on hover or focus) carries the
// Recipe — its question, still editable, then its chips (range, comparison, metric: "Ajustar") —
// pin / lock / refresh / size / remove, compare (F10) and the time of the read. The question and what the
// read is over (its window, ranking or basis) are the title's tooltip. A pending read is Live's one
// loading state (states/, drawn by the archetype body: shimmer and one friendly line, never a tool
// id) with a small busy mark by the title. A suggestion (F04) or a
// source that stopped answering (F34) is one short line with its action. The shelf draws a module
// as a chip that brings it back.
//
// The frame is a container (`@container`), so a module drawn in the rail, the focus or the
// headline adapts to the width it was given rather than to the viewport.
//
// Stage 4 (owner decision, "open canvas"): no border and no card at rest — a module is its title
// and its content, separated from the next by space. A very soft surface (--live-surface) comes up
// only on hover, focus or while one of its popovers is open (selection), together with its actions
// (window chips, origin, "Cambiar esto", the menu); on touch screens the actions stay. Continuum's
// violet marks only the module the latest turn placed (a dot before its title and its why chip).
// The body scrolls inside the cell; when it overflows it is a focusable, named region.
//
// Stage 6: under the title, one quiet line when it applies — Jaina's open suggestion on this module
// (a violet dot and "Suggested: …", the team's only). It reads the cache (the suggestions read is
// shared by every frame), so a fold re-renders it in no other frame.

import {
  type LiveModule,
  type LiveModuleSuggestion,
  type LiveOrigin,
  type LiveSize,
  liveModuleLayerOf,
  liveTouchedByLatestTurn,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { type ComponentType, memo, type ReactNode, Suspense, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Ellipsis,
  Eye,
  Lock,
  LockOpen,
  Pin,
  Radio,
  RefreshCw,
  Sparkles,
  Trash2,
  User,
  WandSparkles,
} from '@/components/icons';
import { useArchetypeCopy, useArchetypeLocale } from '@/components/live/archetypes/copy';
import { notUpdated } from '@/components/live/archetypes/heldRead';
import { notReadOf } from '@/components/live/archetypes/notRead';
import { readContextOf } from '@/components/live/archetypes/readContext';
import { useOverflows } from '@/components/live/archetypes/useOverflows';
import { askAboutModule } from '@/components/live/ask/selection';
import { CallPill } from '@/components/live/calllive/CallCards';
import { FunnelSalesOffer } from '@/components/live/funnel/FunnelToSale';
import { useKnowledgeHighlight } from '@/components/live/knowledge/highlight';
import { useRecipe, useRecipeQuestion } from '@/components/live/recipe/api';
import { LIVE_RECIPE_CHAT_EVENT, type RecipeChatNote } from '@/components/live/recipe/chatNote';
import { RecipeHighlight } from '@/components/live/recipe/RecipeHighlight';
import { useReaderWhen } from '@/components/live/readerClock';
import { ScoutModuleWatch, ScoutWatchMenuItem } from '@/components/live/scout/ScoutModuleWatch';
import { ModuleConnectionNotice } from '@/components/live/suggest/ModuleConnectionNotice';
import { ModuleSuggestion } from '@/components/live/suggest/ModuleSuggestion';
import { ModuleSuggestionMarker } from '@/components/live/suggestions/SuggestionsStrip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveOp, useRefreshLiveModule } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useEchoesSlotTitle, useInAhora } from '../ahora/AhoraParts';
import {
  CallModuleFoot,
  CallModulePill,
  CallModuleUnder,
  useCallModuleFailed,
} from '../calllive/CallCanvasContext';
import type { LiveEffectiveState } from '../layout/solver';
import { LIVE_TYPE } from '../layout/typeScale';
import { useLiveContext } from '../shell/LiveContext';
import { useRemoveModule } from '../shell/useRemoveModule';
import { ChangeThis } from './ChangeThis';
import { agedAsOf } from './frozenRead';
import { LiveModuleBody } from './LiveModuleBody';
import { lazyPart, preloadWhenIdle } from './lazyPart';
import { AddedByAgent, ModuleHistory } from './ModuleHistory';
import { COARSE_TAP } from './touchTarget';
import { switchesWindow, WindowChips } from './WindowChips';

// One Jaina (2026-12-20): a module the organic runtime placed is shown as Jaina's.
const ORIGIN_ICON: Record<LiveOrigin, ComponentType<{ className?: string }>> = {
  jaina: Sparkles,
  organic: Sparkles,
  mcp: Bot,
  watchman: Eye,
  context: BookOpen,
  system: Radio,
  user: User,
};

const SIZES: readonly LiveSize[] = ['S', 'M', 'L', 'XL'];

/** A module's actions: shown with its surface (hover, focus, an open popover); always on touch. */
const REVEAL =
  'opacity-0 transition-opacity duration-[var(--live-motion-enter)] ease-[var(--live-ease-enter)] group-hover/live-module:opacity-100 group-focus-within/live-module:opacity-100 group-has-[[data-popup-open]]/live-module:opacity-100 [@media(hover:none)]:opacity-100';

/**
 * Where the window chips sit: beside the title once the card is wide enough, under it below that.
 * Where a pointer hovers, the actions float over the header and take no room: 24rem. On a touch
 * screen they sit in the title's row at finger size (five chips ~248 px, then the origin chip,
 * "Cambiar esto" and "…": ~362 px), so they join the title only from 36rem and a phone's card
 * (361 px) keeps them under it instead of overflowing and squeezing the title to nothing.
 */
const WINDOW_CHIPS_BESIDE_TITLE =
  'hidden [@media(hover:hover)]:@[24rem]:inline-flex [@media(hover:none)]:@[36rem]:inline-flex';
const WINDOW_CHIPS_UNDER_TITLE =
  '[@media(hover:hover)]:@[24rem]:hidden [@media(hover:none)]:@[36rem]:hidden';

/**
 * The body's drawing fills the height the cell leaves it: the drawing's wrapper, the archetype body
 * under it and that body's own wrapper all take the column's height. A form (VisualCard) is a
 * column whose chart slot takes what its figure, its line and "Ver datos" leave, so the link is
 * always on screen; a renderer taller than the cell still scrolls in the body.
 */
const FILL =
  'min-h-0 flex-1 [&>[data-body-archetype]]:min-h-0 [&>[data-body-archetype]]:flex-1 [&>[data-body-archetype]>div]:h-full';

export function LiveOriginChip({
  origin,
  compact = false,
}: {
  origin: LiveOrigin;
  /** Icon only (the shelf's chips); the name stays for screen readers. */
  compact?: boolean;
}) {
  const t = useTranslations('dashboard');
  const Icon = ORIGIN_ICON[origin];
  const label = t(`live_origin_${origin}`);
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full text-[10.5px] leading-4 text-muted-foreground',
        // On a narrow card (a phone, the rail) the chip is its icon and the name is for screen
        // readers: the label ate ~80px of the title there. From 24rem up it reads in full.
        compact ? 'p-0' : 'bg-muted/70 px-1 py-px @[24rem]:px-1.5',
      )}
      title={label}
      data-testid="live-origin-chip"
      data-origin={origin}
    >
      <Icon className="size-3" aria-hidden="true" />
      <span className={compact ? 'sr-only' : 'sr-only @[24rem]:not-sr-only'}>{label}</span>
    </span>
  );
}

function StatusBadge({ module }: { module: LiveModule }) {
  const t = useTranslations('dashboard');
  const archetypeCopy = useArchetypeCopy();
  const status = module.envelope.status;
  if (status === 'ready') return null;
  // A read that did not land says so as the calls' board does (owner 2026-12-29).
  if (notReadOf(module.envelope))
    return (
      <CallPill testId="live-not-read-pill" tone="bad">
        {archetypeCopy.notRead}
      </CallPill>
    );
  const variant = status === 'pending' ? 'teal' : status === 'missing' ? 'warning' : 'muted';
  return (
    <Badge
      variant={variant}
      className="h-4 shrink-0 px-1.5 text-[10px]"
      data-testid="live-status-badge"
    >
      {t(`live_module_status_${status}`)}
    </Badge>
  );
}

/**
 * The demo's "why" chip is one short line. Modules stored before the Backend wrote it that way carry
 * "<who> leyó <tool · action> en este turno: <question>" (the question is already on the card, and the
 * tool name is internal): the chip keeps only where it came from. The full text stays in the tooltip.
 */
const LEGACY_EMIT_REASON = /^(.+?) (leyó|read) \S[\s\S]*? (en este turno|this turn):/;

/** The Organic agent is Jaina now (2026-12-20): a stored reason naming it is shown as hers. */
const ORGANIC_AGENT_NAME = /^(el agente org[aá]nico|the organic agent)$/i;

export function whyChip(reason: string): string {
  const legacy = LEGACY_EMIT_REASON.exec(reason);
  if (!legacy) return reason;
  const named = legacy[1] ?? '';
  const who = ORGANIC_AGENT_NAME.test(named)
    ? 'Jaina'
    : /^(El|The) /.test(named)
      ? named[0]?.toLowerCase() + named.slice(1)
      : named;
  return legacy[2] === 'leyó'
    ? `Por tu conversación con ${who}`
    : `From your conversation with ${who}`;
}

/** This module was another question a moment ago, and this is still the turn that changed it. */
function useMorphedFrom(module: LiveModule): string | null {
  const { canvasTurn } = useLiveContext();
  const from = module.spec.morphedFrom;
  if (!from || canvasTurn === undefined || module.turn < canvasTurn) return null;
  return from;
}

/** The demo's "Transformado" badge. */
function MorphedBadge({ from }: { from: string }) {
  const t = useTranslations('dashboard');
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-px text-[10.5px] font-semibold text-primary-foreground shadow-sm motion-safe:animate-in motion-safe:fade-in"
      title={t('live_module_morphed_from', { title: from })}
      data-testid="live-module-morphed"
    >
      <WandSparkles className="size-3" aria-hidden="true" />
      {t('live_module_morphed')}
    </span>
  );
}

/**
 * The header's one state badge: the envelope's status when it is not ready, else "Transformado" on
 * the turn a later question transformed the module. Nothing ages on the stream canvas.
 */
function StateBadge({ module }: { module: LiveModule }) {
  const morphedFrom = useMorphedFrom(module);
  if (module.envelope.status !== 'ready') return <StatusBadge module={module} />;
  if (morphedFrom) return <MorphedBadge from={morphedFrom} />;
  return <FrozenBadge module={module} />;
}

/**
 * A figure past its time keeps drawing and says the date it is from (owner 2026-12-29): a locked one
 * named as frozen, any other with its date (QE-24). A refresh that failed already says so, with the
 * same date, over the body.
 */
function FrozenBadge({ module }: { module: LiveModule }) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const asOf = agedAsOf(module, Date.now());
  // On the reader's clock, once hydrated: the server draws in UTC (React's hydration error 418).
  const when = useReaderWhen(asOf ?? undefined, locale);
  if (!when || (!module.locked && notUpdated(module.envelope))) return null;
  const words = module.locked ? copy.frozen(when) : copy.aged(when);
  return (
    <Badge
      variant="muted"
      className="h-4 min-w-0 shrink truncate px-1.5 text-[10px]"
      data-testid={module.locked ? 'live-module-frozen' : 'live-module-aged'}
      title={words}
    >
      {/* A bare text node in the centred flex badge clips at both ends; a span ellipsizes. */}
      <span className="min-w-0 truncate">{words}</span>
    </Badge>
  );
}

/**
 * The title's tooltip: the title, the Recipe's question (it is off the card; the menu edits it),
 * what the read is over, and — on the compact headline, which has no why chip — the reason.
 */
function titleTooltip(parts: ReadonlyArray<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part?.trim())).join('\n');
}

/** "N consultas": one module that folds several tool calls of one question. */
function MergedNote({ module }: { module: LiveModule }) {
  const t = useTranslations('dashboard');
  const calls = module.spec.mergedCalls;
  if (!calls || calls < 2) return null;
  return (
    <span
      className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums"
      data-testid="live-module-merged"
    >
      {t('live_module_merged_calls', { count: calls })}
    </span>
  );
}

/** One formatter per locale and kind: every frame on the canvas formats its read time on paint,
 *  and building an Intl.DateTimeFormat costs far more than a format. */
const AS_OF_FORMATS = new Map<string, Intl.DateTimeFormat>();
function asOfFormat(locale: string, sameDay: boolean): Intl.DateTimeFormat {
  const key = `${locale}|${sameDay}`;
  let format = AS_OF_FORMATS.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(
      locale,
      sameDay ? { timeStyle: 'short' } : { dateStyle: 'medium' },
    );
    AS_OF_FORMATS.set(key, format);
  }
  return format;
}

function formatAsOf(asOf: string | undefined, locale: string): string | null {
  if (!asOf) return null;
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) return null;
  const sameDay = date.toDateString() === new Date().toDateString();
  return asOfFormat(locale, sameDay).format(date);
}

const MENU_ITEM =
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground';

/**
 * The module's "…" menu, shown on hover or focus: pin, lock, refresh, size,
 * remove, and (V3.1, moved from the always-visible footer) compare and the time the read is from.
 */
// Compare (F10) is drawn only in the open menu: its chunk loads on a reach for the menu, or idle.
const ShareControlsPart = lazyPart('ModuleShareControls', () =>
  import('@/components/live/share/ModuleShareControls').then(
    (loaded) => loaded.ModuleShareControls,
  ),
);
preloadWhenIdle([ShareControlsPart]);
const reachForMenu = () => void ShareControlsPart.preload().catch(() => undefined);

function ModuleMenu({ module }: { module: LiveModule }) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const { brandId, canvasId, canvasLocked } = useLiveContext();
  const toast = useToastContext();
  const op = useLiveOp(brandId);
  const refresh = useRefreshLiveModule(brandId);
  // Removing offers Undo (a toast), the same revive the chat's turn Undo relies on.
  const removeModule = useRemoveModule();
  const [open, setOpen] = useState(false);
  // On Ahora a shared module is pinned per person, from its slot's menu (AhoraSlotMenu).
  const pinsHere = !useInAhora() || liveModuleLayerOf(module) === 'personal';
  const failed = () => toast?.show({ title: t('live_module_failed'), variant: 'error' });
  const run = (input: Parameters<typeof op.mutate>[0]) => {
    op.mutate(input, { onError: failed });
    setOpen(false);
  };
  const asOf = formatAsOf(module.envelope.asOf, locale);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className={cn(
              'shrink-0 text-muted-foreground transition-opacity',
              // Shown on hover or focus, as the demo's pieces; always on touch screens and while open.
              'opacity-0 group-hover/live-module:opacity-100 group-focus-within/live-module:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 [@media(hover:none)]:opacity-100',
            )}
            aria-label={t('live_module_menu')}
            data-testid="live-module-menu"
            onPointerEnter={reachForMenu}
            onFocus={reachForMenu}
          />
        }
      >
        <Ellipsis className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-1.5" data-testid="live-module-menu-content">
        {pinsHere ? (
          <button
            type="button"
            className={MENU_ITEM}
            disabled={canvasLocked}
            onClick={() =>
              run({
                canvasId,
                op: { op: 'pin', moduleId: module.id, patch: { pinned: !module.pinned } },
              })
            }
          >
            <Pin />
            {module.pinned ? t('live_module_unpin') : t('live_module_pin')}
          </button>
        ) : null}
        <button
          type="button"
          className={MENU_ITEM}
          disabled={canvasLocked}
          onClick={() =>
            run({
              canvasId,
              op: { op: 'lock', moduleId: module.id, patch: { locked: !module.locked } },
            })
          }
        >
          {module.locked ? <LockOpen /> : <Lock />}
          {module.locked ? t('live_module_unlock') : t('live_module_lock')}
        </button>
        <button
          type="button"
          className={MENU_ITEM}
          disabled={module.locked || refresh.isPending}
          onClick={() => {
            refresh.mutate(module.id, { onError: failed });
            setOpen(false);
          }}
        >
          <RefreshCw className={cn(refresh.isPending && 'animate-spin')} />
          {t('live_module_refresh')}
        </button>
        <fieldset className="m-0 flex flex-wrap items-center gap-1 border-0 px-2 py-1.5">
          <legend className="sr-only">{t('live_module_size')}</legend>
          <span aria-hidden="true" className="mr-auto text-xs text-muted-foreground">
            {t('live_module_size')}
          </span>
          {SIZES.map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={module.size === size}
              disabled={canvasLocked}
              onClick={() =>
                run({ canvasId, op: { op: 'update', moduleId: module.id, patch: { size } } })
              }
              className={cn(
                'h-6 min-w-7 rounded-md border px-1.5 text-xs font-medium disabled:opacity-50',
                COARSE_TAP,
                module.size === size
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:border-primary/60',
              )}
            >
              {size}
            </button>
          ))}
        </fieldset>
        <ScoutWatchMenuItem module={module} className={MENU_ITEM} onChosen={() => setOpen(false)} />
        <button
          type="button"
          className={cn(MENU_ITEM, 'text-destructive [&_svg]:text-destructive')}
          disabled={canvasLocked || module.locked}
          onClick={() => {
            removeModule(module);
            setOpen(false);
          }}
        >
          <Trash2 />
          {t('live_module_remove')}
        </button>
        <ModuleHistory module={module} />
        <div className="mt-1 flex flex-col gap-2 border-t border-border/70 px-2 pt-2 pb-1">
          <Suspense fallback={null}>
            <ShareControlsPart.Component brandId={brandId} module={module} />
          </Suspense>
          {asOf ? (
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {t('live_module_as_of', { time: asOf })}
            </span>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * F04 — applying a module's suggestion. Another catalog type is placed beside the module; the same
 * type is re-asked through the Recipe (a matched rewrite transforms the module in place and leaves
 * its chat line). Whatever the Recipe cannot match goes to the chat as the suggestion's question.
 */
function useApplySuggestion(module: LiveModule) {
  const t = useTranslations('dashboard');
  const locale = useLocale().startsWith('es') ? 'es' : 'en';
  const { brandId, canvasId } = useLiveContext();
  const toast = useToastContext();
  const op = useLiveOp(brandId);
  const question = useRecipeQuestion(brandId, module.id, locale);
  return (suggestion: LiveModuleSuggestion) => {
    const text = suggestion.apply.question[locale];
    const failed = () => toast?.show({ title: t('live_module_failed'), variant: 'error' });
    if (suggestion.apply.type && suggestion.apply.type !== module.type) {
      op.mutate(
        {
          canvasId,
          op: {
            op: 'place',
            module: {
              type: suggestion.apply.type,
              params: suggestion.apply.params,
              reason: suggestion.reason[locale],
            },
          },
        },
        { onError: failed },
      );
      return;
    }
    question.mutate(text, {
      onSuccess: (response) => {
        if (!response.change) {
          askAboutModule(module, response.text || text, locale);
          return;
        }
        const detail: RecipeChatNote = {
          moduleId: module.id,
          brandId,
          kind: 'changed',
          note: response.change.chatNote,
        };
        window.dispatchEvent(new CustomEvent(LIVE_RECIPE_CHAT_EVENT, { detail }));
      },
      onError: () => askAboutModule(module, text, locale),
    });
  };
}

type LiveModuleFrameProps = {
  module: LiveModule;
  state: LiveEffectiveState;
  /** `headline` is the compact piece on top. */
  variant?: 'full' | 'headline';
  /** Draws the body instead of the canvas's own (the dev gallery's forms); the frame stays real. */
  renderBody?: (module: LiveModule) => ReactNode;
};

/**
 * The same module when it is the same object, or a copy with the same fields (the layout hands a
 * compared pair's original as a copy widened to L on every pass). A realtime fold replaces only the
 * module it changed, so it re-renders one frame, not the canvas.
 */
function sameModule(a: LiveModule, b: LiveModule): boolean {
  if (a === b) return true;
  const keys = Object.keys(a) as (keyof LiveModule)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && a[key] === b[key])
  );
}

export const LiveModuleFrame = memo(
  function LiveModuleFrame({ module, state, variant = 'full', renderBody }: LiveModuleFrameProps) {
    return (
      <ModuleFrame
        module={module}
        state={state}
        headline={variant === 'headline'}
        renderBody={renderBody}
      />
    );
  },
  (prev, next) =>
    prev.state === next.state &&
    prev.variant === next.variant &&
    prev.renderBody === next.renderBody &&
    sameModule(prev.module, next.module),
);

function ModuleFrame({
  module,
  state,
  headline,
  renderBody,
}: {
  module: LiveModule;
  state: LiveEffectiveState;
  headline: boolean;
  renderBody?: (module: LiveModule) => ReactNode;
}) {
  const t = useTranslations('dashboard');
  const { brandId, onOpenSession, canvasTurn, canvasLocked, offline } = useLiveContext();
  const applySuggestion = useApplySuggestion(module);
  const sessionRef = module.sessionRef;
  const recomputed = useKnowledgeHighlight(module.id);
  const pending = module.envelope.status === 'pending';
  // What the latest question placed or changed wears Continuum's purple, so the eye finds what
  // moved; the next agent turn hands the border on.
  const touched = canvasTurn !== undefined && liveTouchedByLatestTurn(module, canvasTurn);
  const locale = useLocale().startsWith('es') ? 'es' : 'en';
  const hasRecipe = module.archetype !== 'executable_form';
  // The Recipe is read when the person reaches for the card (hover, focus, or "Cambiar esto"
  // opening), never on mount: a 50-module canvas opens without 50 Recipe requests. The same query
  // the menu's Recipe reads (one request, shared by the cache).
  const [reached, setReached] = useState(false);
  const reach = reached ? undefined : () => setReached(true);
  const recipe = useRecipe(brandId, module.id, locale, hasRecipe && reached);
  const body = useRef<HTMLDivElement>(null);
  // A call's failed read draws its own line instead of the frame's body (calllive/CallCanvasContext).
  const callFailed = useCallModuleFailed(module.id);
  const bodyScrolls = useOverflows(body);
  // In Ahora, a title that only repeats its slot's («Anoche» under «Anoche») is said once.
  const echoed = useEchoesSlotTitle(module.id) && !headline;
  // On Ahora a shared module sits flush with the page's edge, as its places do (approved S1/S2);
  // a personal one, a project tab and the chat keep the card's inset.
  const inset = useInAhora() && liveModuleLayerOf(module) !== 'personal' ? 'px-0' : 'px-3.5';
  const tooltip = titleTooltip([
    module.title,
    hasRecipe ? recipe.data?.question[locale] : null,
    readContextOf(module),
    headline ? module.reason : null,
  ]);

  return (
    <RecipeHighlight module={module} className="rounded-[var(--live-radius-lg)]">
      <article
        className={cn(
          // The frame is a container, so a body adapts to the piece it was given. Its height is
          // the cell's: only the body scrolls, never the canvas.
          '@container group/live-module relative flex h-full min-w-0 flex-col overflow-hidden rounded-[var(--live-radius-lg)] text-[var(--live-ink)]',
          'transition-[background-color,box-shadow] duration-[var(--live-motion-enter)] ease-[var(--live-ease-enter)]',
          pending
            ? 'bg-[color-mix(in_oklab,var(--live-sunken)_45%,transparent)]'
            : 'bg-transparent hover:bg-[var(--live-surface)] focus-within:bg-[var(--live-surface)] has-[[data-popup-open]]:bg-[var(--live-surface)]',
          recomputed && 'ring-2 ring-[var(--live-primary)]/60',
        )}
        data-testid="live-module"
        data-module-id={module.id}
        data-module-type={module.type}
        data-archetype={module.archetype}
        data-state={state}
        data-envelope={module.envelope.status}
        data-variant={headline ? 'headline' : 'full'}
        data-knowledge-recomputed={recomputed ? 'true' : undefined}
        data-touched={touched ? 'true' : undefined}
        aria-busy={pending || undefined}
        aria-label={module.title}
        onPointerEnter={hasRecipe ? reach : undefined}
        onFocus={hasRecipe ? reach : undefined}
      >
        <header className={cn('flex min-w-0 items-center gap-1.5 pt-3', inset)}>
          {pending ? (
            <span
              className="size-3 shrink-0 animate-spin rounded-full border-2 border-primary/20 border-t-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : null}
          {touched && !pending ? (
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-[var(--live-primary)]"
              data-testid="live-module-latest-dot"
            />
          ) : null}
          <h3
            className={cn(
              // One line where a pointer can hover (its tooltip names it whole); on a touch
              // screen, whose actions always show, it may take two.
              'min-w-0 truncate [@media(hover:none)]:line-clamp-2 [@media(hover:none)]:whitespace-normal',
              headline
                ? cn(LIVE_TYPE.note, 'font-medium uppercase tracking-wide')
                : LIVE_TYPE.module,
              echoed && 'sr-only',
            )}
            title={tooltip}
            data-testid="live-module-title"
          >
            {module.title}
          </h3>
          {callFailed ? null : <StateBadge module={module} />}
          <CallModulePill moduleId={module.id} />
          {touched ? <span className="sr-only">{t('live_module_touched')}</span> : null}
          {module.pinned ? (
            <Pin
              className="size-3 shrink-0 text-muted-foreground"
              aria-label={t('live_module_pinned')}
            />
          ) : null}
          {module.locked ? (
            <Lock
              className="size-3 shrink-0 text-muted-foreground"
              aria-label={t('live_module_locked')}
            />
          ) : null}
          <span className="ml-auto flex shrink-0 items-center gap-1 empty:hidden">
            <MergedNote module={module} />
          </span>
          {/* The actions show with the surface (hover, focus, an open popover): where a pointer
              can hover they float over the header's end, so at rest they take no room from the
              title; on a touch screen they always show and sit in line. */}
          <span
            className={cn(
              'flex shrink-0 items-center gap-1 [@media(hover:none)]:ml-auto',
              '[@media(hover:hover)]:absolute [@media(hover:hover)]:top-2.5 [@media(hover:hover)]:right-2.5 [@media(hover:hover)]:z-10 [@media(hover:hover)]:rounded-full [@media(hover:hover)]:bg-[var(--live-surface)] [@media(hover:hover)]:pl-2',
              '[@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:group-hover/live-module:pointer-events-auto [@media(hover:hover)]:group-focus-within/live-module:pointer-events-auto [@media(hover:hover)]:group-has-[[data-popup-open]]/live-module:pointer-events-auto',
              REVEAL,
            )}
            data-testid="live-module-actions"
          >
            {!headline ? (
              <WindowChips
                className={cn(WINDOW_CHIPS_BESIDE_TITLE, REVEAL)}
                disabled={canvasLocked || module.locked}
                module={module}
              />
            ) : null}
            {sessionRef && onOpenSession ? (
              <button
                type="button"
                className={cn(
                  'rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  REVEAL,
                )}
                onClick={() => onOpenSession(sessionRef)}
                title={t('live_module_open_session')}
              >
                <LiveOriginChip origin={module.origin} />
              </button>
            ) : (
              <span className={REVEAL}>
                <LiveOriginChip origin={module.origin} />
              </span>
            )}
            {hasRecipe ? (
              <ChangeThis
                module={module}
                recipe={recipe.data ? 'held' : recipe.isPending ? 'reading' : 'none'}
                onReach={reach}
              />
            ) : null}
            <ModuleMenu module={module} />
          </span>
        </header>
        <CallModuleUnder moduleId={module.id} />
        <div className={cn('flex min-w-0 flex-col gap-0.5 pt-1 empty:hidden', inset)}>
          <ModuleSuggestionMarker brandId={brandId} enabled={!offline} moduleId={module.id} />
          <ScoutModuleWatch module={module} />
        </div>
        {/* A narrow card has no room for the window beside its title: it sits under it. */}
        {!headline && switchesWindow(module) ? (
          <div className={cn('flex pt-1.5', inset, WINDOW_CHIPS_UNDER_TITLE, REVEAL)}>
            <WindowChips disabled={canvasLocked || module.locked} module={module} />
          </div>
        ) : null}
        {callFailed ? null : (
          <div
            className={cn(
              // A column, so what the module draws takes the cell's height (FILL): a form's chart
              // sizes to what is left after its figure, its line and "Ver datos", never past it.
              inset,
              'flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pt-2 focus-visible:outline-2 focus-visible:outline-[var(--live-primary)] focus-visible:-outline-offset-2',
              module.reason && !headline ? 'pb-1' : 'pb-3',
            )}
            data-testid="live-module-body"
            ref={body}
            // A body taller than its cell scrolls: it is a named region a keyboard can reach.
            {...(bodyScrolls
              ? {
                  tabIndex: 0,
                  role: 'region',
                  'aria-label': t('live_module_body_region', { title: module.title }),
                }
              : {})}
          >
            <div className={cn('flex min-w-0 flex-col gap-2', FILL)}>
              {renderBody ? (
                renderBody(module)
              ) : (
                <LiveModuleBody module={module} brandId={brandId} />
              )}
            </div>
            {/* The offer is one line (its title and its button) under the drawing: as the
              funnel's own panel it would take the chart's height. */}
            <div className="shrink-0 empty:hidden [&>div]:mt-2 [&>div]:flex-row [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-x-3 [&>div]:py-1.5">
              <FunnelSalesOffer brandId={brandId} module={module} />
            </div>
            <div className="flex shrink-0 flex-col gap-1.5 pt-2 empty:hidden">
              <ModuleConnectionNotice brandId={brandId} module={module} />
              <ModuleSuggestion brandId={brandId} module={module} onApply={applySuggestion} />
            </div>
          </div>
        )}
        <CallModuleFoot moduleId={module.id} />
        {/* The headline is compact (the demo's one or two lines): its reason stays on its title. */}
        {module.reason && !headline ? (
          <div className="mx-3 mt-1 mb-2.5 flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p
              className={cn(
                'inline-flex min-w-0 max-w-full items-center gap-1.5 self-start rounded-full px-2 py-0.5 text-[11px]',
                touched
                  ? 'bg-[color-mix(in_oklab,var(--live-primary)_12%,transparent)] text-[var(--live-primary)]'
                  : 'text-[var(--live-ink-muted)]',
              )}
              title={module.reason}
              data-testid="live-module-reason"
            >
              <Sparkles className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{whyChip(module.reason)}</span>
            </p>
            <AddedByAgent module={module} />
          </div>
        ) : null}
      </article>
    </RecipeHighlight>
  );
}
