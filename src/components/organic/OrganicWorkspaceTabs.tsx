'use client';

import type { OrganicMetricPlatform } from '@continuum/contracts';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import React, { startTransition } from 'react';
import { CreativeWorkspaceProvider } from '@/components/organic/CreativeWorkspaceContext';
import { useGenerationJobsRealtime } from '@/components/organic/hooks/useGenerationJobsRealtime';
import {
  OpenPlannerDraftProvider,
  useWorkspaceOpenPlannerDraft,
} from '@/components/organic/openPlannerDraft';
import {
  NARROW_STUDIO_QUERY,
  OrganicStudioShell,
  StudioPaneToggles,
  useStudioLayoutController,
} from '@/components/organic/workspace/OrganicStudioShell';
import {
  DEFAULT_STUDIO_LAYOUT,
  type OrganicView,
  parseOrganicView,
  STUDIO_PANES,
  type StudioLayout,
  writeStudioUrlState,
} from '@/components/organic/workspace/workspaceLayout';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { intentProps } from '@/lib/intent';
import { prefetchMetricsDashboard } from '@/lib/prefetch/organic-metrics-cache';
import { cn } from '@/lib/utils';

// ViewTransition ships in the React canary build bundled by Next.js (experimental.viewTransition: true).
// Stable @types/react doesn't include it yet, so we pull it at runtime via cast.
const ViewTransition =
  (React as unknown as { ViewTransition?: React.ComponentType<{ children: React.ReactNode }> })
    .ViewTransition ??
  function ViewTransitionFallback({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
  };

type MetricsPrefetchParams = {
  brandId: string;
  integrationAccountId: string;
  platform: OrganicMetricPlatform;
};

type Props = {
  plannerSlot: React.ReactNode;
  metricsSlot: React.ReactNode;
  metricsPrefetchParams?: MetricsPrefetchParams;
  exploreSlot?: React.ReactNode;
  /** The Organic agent chat; it shares the studio with the canvas and the planner. */
  agentSlot?: React.ReactNode;
  reviewSlot?: React.ReactNode;
  stylesSlot?: React.ReactNode;
  rulesSlot?: React.ReactNode;
  brandId?: string | null;
  /** Panes resolved on the server from the URL and the remembered layout. */
  initialStudioLayout?: StudioLayout;
  /** A canvas room deep link (`roomId`), already proven to belong to this brand. */
  initialRoomId?: string | null;
  /** The canvas pane needs AI Studio; without it the studio offers chat and planner. */
  canvasAvailable?: boolean;
};

type SecondaryView = Exclude<OrganicView, 'studio'>;

const SECONDARY_LABELS = {
  metrics: 'workspaceMetrics',
  explore: 'workspaceExplore',
  review: 'workspaceReview',
  styles: 'workspaceStyles',
  rules: 'workspaceRules',
} as const satisfies Record<SecondaryView, string>;

export function OrganicWorkspaceTabs(props: Props) {
  const content = <OrganicWorkspace {...props} />;
  return props.brandId ? (
    <CreativeWorkspaceProvider brandId={props.brandId}>{content}</CreativeWorkspaceProvider>
  ) : (
    content
  );
}

function OrganicWorkspace({
  plannerSlot,
  metricsSlot,
  metricsPrefetchParams,
  exploreSlot,
  agentSlot,
  reviewSlot,
  stylesSlot,
  rulesSlot,
  brandId,
  initialStudioLayout = DEFAULT_STUDIO_LAYOUT,
  initialRoomId,
  canvasAvailable = true,
}: Props) {
  const uiText = useTranslations('organic');
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const urlView = parseOrganicView(searchParams);
  const [activeView, setActiveView] = React.useState<OrganicView>(urlView);
  const hasChat = agentSlot !== undefined;
  const availablePanes = React.useMemo(
    () =>
      STUDIO_PANES.filter(
        (pane) => (pane !== 'chat' || hasChat) && (pane !== 'canvas' || canvasAvailable),
      ),
    [canvasAvailable, hasChat],
  );
  const studio = useStudioLayoutController(initialStudioLayout, availablePanes);
  const { dispatch: dispatchLayout } = studio;
  const narrow = useMediaQuery(NARROW_STUDIO_QUERY);
  // Secondary tabs mount on first view, then stay alive so switching back never refetches.
  const [everShown, setEverShown] = React.useState<ReadonlySet<SecondaryView>>(
    () => new Set(urlView === 'studio' ? [] : [urlView]),
  );
  const markShown = React.useCallback((view: OrganicView) => {
    if (view === 'studio') return;
    setEverShown((shown) => (shown.has(view) ? shown : new Set([...shown, view])));
  }, []);

  React.useEffect(() => {
    if (activeView !== 'studio' || !metricsPrefetchParams) return;
    const { brandId, integrationAccountId, platform } = metricsPrefetchParams;
    if (!integrationAccountId) return;

    const idleHandle =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(() =>
            prefetchMetricsDashboard({ brandId, integrationAccountId, platform }),
          )
        : setTimeout(
            () => prefetchMetricsDashboard({ brandId, integrationAccountId, platform }),
            2000,
          );

    return () => {
      if (typeof cancelIdleCallback === 'function' && typeof idleHandle === 'number') {
        cancelIdleCallback(idleHandle);
      } else {
        clearTimeout(idleHandle as ReturnType<typeof setTimeout>);
      }
    };
  }, [activeView, metricsPrefetchParams]);

  // An in-app link to /organic?tab=… (a completion toast, the nav) lands here without a
  // remount: follow it, and let the old studio tabs focus their pane.
  React.useEffect(() => {
    setActiveView(urlView);
    markShown(urlView);
    if (tabParam === 'agent') dispatchLayout({ type: 'focus', pane: 'chat' });
    if (tabParam === 'planner') dispatchLayout({ type: 'focus', pane: 'planner' });
  }, [dispatchLayout, markShown, tabParam, urlView]);

  const showView = React.useCallback(
    (view: OrganicView) => {
      startTransition(() => {
        setActiveView(view);
        markShown(view);
        writeStudioUrlState({ view });
      });
    },
    [markShown],
  );

  // "Open this draft" is ONE behaviour (see openPlannerDraft): select it, show the
  // planner, record the deep link. Every surface under this provider — the chat in the
  // studio, the review queue — gets that exact behaviour.
  const showPlanner = React.useCallback(() => {
    showView('studio');
    dispatchLayout({ type: 'focus', pane: 'planner' });
  }, [dispatchLayout, showView]);
  const openPlannerDraft = useWorkspaceOpenPlannerDraft(showPlanner);

  // Realtime on organic.post_generation_jobs keeps the generation summaries fresh while
  // the workspace is open. The ticker itself lives in the header notification bell.
  const tickerBrandId = brandId ?? metricsPrefetchParams?.brandId ?? null;
  useGenerationJobsRealtime(tickerBrandId);

  const secondaryViews: SecondaryView[] = [
    'metrics',
    ...(exploreSlot !== undefined ? (['explore'] as const) : []),
    ...(reviewSlot !== undefined ? (['review'] as const) : []),
    ...(stylesSlot !== undefined ? (['styles'] as const) : []),
    ...(rulesSlot !== undefined ? (['rules'] as const) : []),
  ];
  const secondarySlots: Record<SecondaryView, React.ReactNode> = {
    metrics: metricsSlot,
    explore: exploreSlot,
    review: reviewSlot,
    styles: stylesSlot,
    rules: rulesSlot,
  };

  return (
    <OpenPlannerDraftProvider value={openPlannerDraft}>
      <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background">
        <div className="flex min-h-10 items-center justify-between gap-[var(--app-shell-gap)] border-b px-[var(--card-pad)] py-[var(--app-shell-pad-block)]">
          <h1 className="truncate text-sm font-semibold tracking-tight sm:text-base">
            {uiText('organic_89b8cb6')}
          </h1>

          {/* At phone width the tabs scroll inside their own strip: overflowing the header
            lets a focus or click scroll the whole workspace sideways under the planner. */}
          <div className="flex min-w-0 items-center gap-2">
            {activeView === 'studio' && brandId ? (
              <StudioPaneToggles
                controller={studio}
                narrow={narrow}
                onOpenChat={() => dispatchLayout({ type: 'focus', pane: 'chat' })}
              />
            ) : null}
            <nav
              className="inline-flex min-w-0 overflow-x-auto rounded-lg border bg-muted/40 p-0.5"
              aria-label={uiText('organic_workspace_d0b8421')}
            >
              {(['studio', ...secondaryViews] as OrganicView[]).map((view) => {
                const isActive = activeView === view;
                return (
                  <button
                    key={view}
                    type="button"
                    data-tour-id={view === 'metrics' ? 'organic-metrics-tab' : undefined}
                    // Rules mounts (hidden) on intent, so its chunk and rules load before the click.
                    {...(view === 'rules' ? intentProps(() => markShown('rules')) : {})}
                    onClick={() => showView(view)}
                    className={cn(
                      'h-7 shrink-0 rounded-md px-3 text-xs font-medium transition-colors sm:h-8 sm:px-3.5 sm:text-sm',
                      isActive
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                    aria-pressed={isActive}
                  >
                    {view === 'studio'
                      ? uiText('studioShell.tabStudio')
                      : uiText(SECONDARY_LABELS[view])}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        <ViewTransition>
          {/* Inline padding lives on each slot, not here: the metrics tab and the studio's
            panes are full-bleed and must not pay the shell gutter a second time. */}
          <div className="min-h-0 overflow-hidden py-[var(--app-shell-pad-block)]">
            {/* The studio is always mounted: the planner is the default surface, and a chat
              or canvas mid-task must survive a look at metrics. */}
            <div
              className="h-full w-full min-h-0 overflow-hidden"
              hidden={activeView !== 'studio'}
              data-tour-id="organic-studio"
            >
              {brandId ? (
                <OrganicStudioShell
                  brandId={brandId}
                  controller={studio}
                  chatSlot={agentSlot}
                  plannerSlot={plannerSlot}
                  initialRoomId={initialRoomId}
                />
              ) : (
                <div className="h-full w-full min-h-0 overflow-hidden px-[var(--card-pad)]">
                  {plannerSlot}
                </div>
              )}
            </div>
            {secondaryViews.map((view) =>
              everShown.has(view) ? (
                <div
                  key={view}
                  className={cn(
                    'h-full w-full min-h-0',
                    view === 'metrics'
                      ? 'overflow-hidden'
                      : view === 'explore'
                        ? 'overflow-y-auto px-[var(--card-pad)]'
                        : 'overflow-hidden px-[var(--card-pad)]',
                  )}
                  hidden={activeView !== view}
                >
                  {secondarySlots[view]}
                </div>
              ) : null,
            )}
          </div>
        </ViewTransition>
      </div>
    </OpenPlannerDraftProvider>
  );
}
