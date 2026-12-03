'use client';

// The frame every Live module renders in: who placed it (origin chip), what it answers (title),
// why it is here (reason), its honest state, and what the person can do with it (pin, lock,
// resize, refresh, remove). Under the header sits the Recipe (F03: the question and its chips, with
// undo, F07); the body is the archetype renderer (lane E's ArchetypeBody), which owns the envelope
// states; the frame only names them in a badge. Below the body: a source that stopped answering
// (F34) and at most one suggestion (F04). The whole frame glows when its statement changes (F07)
// or when a knowledge edit recomputed it (F32).
//
// V2: the title, reading sentence and body are drawn at the module's explanation level (F11,
// expert / client); the footer carries the module's share controls — the level, the client
// visibility (F40) and compare (F10). The body is LiveModuleBody (lane O's calendar, lane C's
// creatives, lane M's scenario and threshold), and a funnel missing its sales offers the CSV (F37).
//
// In the client view (F40) the frame keeps only the module explained for the client (origin, title,
// reading sentence, the read-only archetype body, its age): the menu, the Recipe, the suggestion,
// the connection notice, the funnel's CSV offer, the share controls, the lanes' interactive bodies
// and point-and-ask are the team's and step out.
//
// The frame is a container (`@container`), so a module drawn in the rail, the focus or the
// headline adapts to the width it was given rather than to the viewport.

import type { LiveModule, LiveModuleSuggestion, LiveOrigin, LiveSize } from '@continuum/contracts';
import {
  BookOpen,
  Bot,
  Eye,
  Lock,
  MoreHorizontal,
  Pin,
  Radio,
  RefreshCw,
  Sparkles,
  Sprout,
  Trash2,
  Unlock,
  User,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ComponentType } from 'react';
import { useArchetypeAction } from '@/components/live/archetypes/actions';
import { LiveSelectionContext } from '@/components/live/ask/context';
import { FunnelSalesOffer } from '@/components/live/funnel';
import { useKnowledgeHighlight } from '@/components/live/knowledge';
import {
  LIVE_RECIPE_CHAT_EVENT,
  RecipeBar,
  type RecipeChatNote,
  RecipeHighlight,
  useRecipeQuestion,
} from '@/components/live/recipe';
import {
  ExplainedModule,
  ModuleShareControls,
  useExplainLevels,
  useModuleExplain,
} from '@/components/live/share';
import { ModuleConnectionNotice, ModuleSuggestion } from '@/components/live/suggest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveOp, useRefreshLiveModule } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import type { LiveEffectiveState } from '../layout/solver';
import { useLiveContext } from '../shell/LiveContext';
import { LiveModuleBody } from './LiveModuleBody';

const ORIGIN_ICON: Record<LiveOrigin, ComponentType<{ className?: string }>> = {
  jaina: Sparkles,
  organic: Sprout,
  mcp: Bot,
  watchman: Eye,
  context: BookOpen,
  system: Radio,
  user: User,
};

const SIZES: readonly LiveSize[] = ['S', 'M', 'L', 'XL'];

export function LiveOriginChip({ origin }: { origin: LiveOrigin }) {
  const t = useTranslations('dashboard');
  const Icon = ORIGIN_ICON[origin];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-border/70 px-1.5 py-px text-[11px] leading-4 text-muted-foreground"
      data-testid="live-origin-chip"
      data-origin={origin}
    >
      <Icon className="size-3" aria-hidden="true" />
      {t(`live_origin_${origin}`)}
    </span>
  );
}

function StatusBadge({ module }: { module: LiveModule }) {
  const t = useTranslations('dashboard');
  const status = module.envelope.status;
  if (status === 'ready') return null;
  const variant = status === 'pending' ? 'teal' : status === 'missing' ? 'warning' : 'muted';
  return (
    <Badge variant={variant} className="h-4 px-1.5 text-[10px]" data-testid="live-status-badge">
      {t(`live_module_status_${status}`)}
    </Badge>
  );
}

function formatAsOf(asOf: string | undefined, locale: string): string | null {
  if (!asOf) return null;
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) return null;
  const sameDay = date.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(
    locale,
    sameDay ? { timeStyle: 'short' } : { dateStyle: 'medium' },
  ).format(date);
}

function ModuleMenu({ module, compact = false }: { module: LiveModule; compact?: boolean }) {
  const t = useTranslations('dashboard');
  const { brandId, canvasId, canvasLocked } = useLiveContext();
  const toast = useToastContext();
  const op = useLiveOp(brandId);
  const refresh = useRefreshLiveModule(brandId);
  const failed = () => toast?.show({ title: t('live_module_failed'), variant: 'error' });
  const run = (input: Parameters<typeof op.mutate>[0]) => op.mutate(input, { onError: failed });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(
              'text-muted-foreground opacity-70 group-hover/live-module:opacity-100',
              // The shelf card's tighter padding leaves no room for the pull-out: the touch hit
              // area would reach past the card's edge.
              !compact && '-mr-1.5',
            )}
            aria-label={t('live_module_menu')}
          />
        }
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem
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
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={canvasLocked}
          onClick={() =>
            run({
              canvasId,
              op: { op: 'lock', moduleId: module.id, patch: { locked: !module.locked } },
            })
          }
        >
          {module.locked ? <Unlock /> : <Lock />}
          {module.locked ? t('live_module_unlock') : t('live_module_lock')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={module.locked || refresh.isPending}
          onClick={() => refresh.mutate(module.id, { onError: failed })}
        >
          <RefreshCw className={cn(refresh.isPending && 'animate-spin')} />
          {t('live_module_refresh')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={module.size}
          onValueChange={(size) =>
            run({
              canvasId,
              op: { op: 'update', moduleId: module.id, patch: { size: size as LiveSize } },
            })
          }
        >
          {SIZES.map((size) => (
            <DropdownMenuRadioItem key={size} value={size} disabled={canvasLocked}>
              {size}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={canvasLocked || module.locked}
          onClick={() => run({ canvasId, op: { op: 'remove', moduleId: module.id } })}
        >
          <Trash2 />
          {t('live_module_remove')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
  const act = useArchetypeAction(module);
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
          act({ label: text, kind: 'ask', value: response.text || text });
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
      onError: () => act({ label: text, kind: 'ask', value: text }),
    });
  };
}

type LiveModuleFrameProps = {
  module: LiveModule;
  state: LiveEffectiveState;
  /** `shelf` draws the compact card the shelf row holds. */
  variant?: 'full' | 'shelf';
};

export function LiveModuleFrame({ module, state, variant = 'full' }: LiveModuleFrameProps) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const { brandId, canvasLocked, onOpenSession } = useLiveContext();
  const applySuggestion = useApplySuggestion(module);
  const asOf = formatAsOf(module.envelope.asOf, locale);
  const sessionRef = module.sessionRef;
  const full = variant === 'full';
  const shown = useModuleExplain(module).explained.module;
  const recomputed = useKnowledgeHighlight(module.id);
  const { clientView } = useExplainLevels();
  const agency = !clientView;

  return (
    <RecipeHighlight module={module}>
      <article
        className={cn(
          // relative + overflow-x-clip: whatever a body lays out past its frame (an absolutely placed
          // label inside a horizontal scroller, a chart's hidden tooltip) is held by the frame and
          // never widens the page, while vertical overflow stays visible.
          '@container group/live-module relative flex h-full min-w-0 flex-col overflow-x-clip rounded-xl border border-border/70 bg-card text-card-foreground transition-[opacity,box-shadow] duration-300',
          'hover:border-border hover:shadow-sm',
          state === 'aging' && 'opacity-75',
          variant === 'shelf' && 'bg-muted/30',
          recomputed && 'ring-2 ring-primary/60',
        )}
        data-testid="live-module"
        data-module-id={module.id}
        data-module-type={module.type}
        data-archetype={module.archetype}
        data-state={state}
        data-envelope={module.envelope.status}
        data-knowledge-recomputed={recomputed ? 'true' : undefined}
        data-client-view={clientView ? 'true' : undefined}
        aria-label={shown.title}
      >
        <header
          className={cn(
            'flex items-start gap-2 px-4 pt-3',
            variant === 'shelf' && 'px-3 pt-2.5 pb-2.5',
          )}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {sessionRef && onOpenSession && agency ? (
                <button
                  type="button"
                  className="rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  onClick={() => onOpenSession(sessionRef)}
                  title={t('live_module_open_session')}
                >
                  <LiveOriginChip origin={module.origin} />
                </button>
              ) : (
                <LiveOriginChip origin={module.origin} />
              )}
              <StatusBadge module={module} />
              {module.pinned ? (
                <Pin
                  className="size-3 text-muted-foreground"
                  aria-label={t('live_module_pinned')}
                />
              ) : null}
              {module.locked ? (
                <Lock
                  className="size-3 text-muted-foreground"
                  aria-label={t('live_module_locked')}
                />
              ) : null}
              {state === 'aging' ? (
                <span className="text-[11px] text-muted-foreground">{t('live_module_aging')}</span>
              ) : null}
            </div>
            <h3
              className={cn(
                'truncate font-medium tracking-tight text-foreground',
                variant === 'shelf' ? 'text-[13px]' : 'text-sm',
              )}
            >
              {shown.title}
            </h3>
            {shown.reason ? (
              <p
                className={cn(
                  'text-xs leading-snug text-muted-foreground',
                  variant === 'shelf' ? 'line-clamp-1' : 'line-clamp-2',
                )}
                data-testid="live-module-reason"
              >
                {shown.reason}
              </p>
            ) : null}
          </div>
          {agency ? <ModuleMenu module={module} compact={variant === 'shelf'} /> : null}
        </header>
        {full && agency && module.archetype !== 'executable_form' ? (
          <div className="px-4 pt-2 empty:hidden">
            <RecipeBar module={module} locked={canvasLocked} />
          </div>
        ) : null}
        {full && agency ? (
          <div className="min-h-0 flex-1 px-4 pt-3 pb-4" data-testid="live-module-body">
            <ExplainedModule
              module={module}
              showHeader={false}
              renderBody={(atLevel) => <LiveModuleBody module={atLevel} brandId={brandId} />}
            />
            <FunnelSalesOffer brandId={brandId} module={module} />
          </div>
        ) : null}
        {full && clientView ? (
          // The read-only archetype body, with nothing to point at: the chat is the team's.
          <div className="min-h-0 flex-1 px-4 pt-3 pb-4" data-testid="live-module-body">
            <LiveSelectionContext.Provider value={null}>
              <ExplainedModule module={module} showHeader={false} />
            </LiveSelectionContext.Provider>
          </div>
        ) : null}
        {full && agency ? (
          <div className="flex flex-col gap-2 px-4 pb-3 empty:hidden">
            <ModuleConnectionNotice brandId={brandId} module={module} />
            <ModuleSuggestion brandId={brandId} module={module} onApply={applySuggestion} />
          </div>
        ) : null}
        {full ? (
          <footer className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border/50 px-4 py-1.5 empty:hidden">
            {asOf ? (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {t('live_module_as_of', { time: asOf })}
              </span>
            ) : null}
            {agency ? (
              <ModuleShareControls brandId={brandId} module={module} className="ml-auto" />
            ) : null}
          </footer>
        ) : null}
      </article>
    </RecipeHighlight>
  );
}
