'use client';

// Each Live tab's index (owner pick A, 2026-12-28) over real canvases drawn from invented data, for
// the mockup comparison (a1 Canales pagos, a3 Ahora, a4 Ejecutar, a5 a project tab, p1 the phone).
// The bar is the real one, wired as LiveShell wires it: AppTopBar, with LiveTabs and the open
// panel's tools (LiveHeader) portalled into its slot as one row. Under it, the real canvas
// (LiveCanvasView, which publishes what it lays out as the tab's index) or the real Ejecutar
// (ExecuteView), reading a React Query cache seeded with fixtures (no query fetches).
//
// Stand-ins, outside the compared region: the rail's icons and the chat column.
//
//   ?lang=es|en  ?tab=now|paid|organic|creative|execute|project
//   ?launches=none  Ejecutar with no open launch (its row goes grey and keeps its notice, a4)
//   Press the open tab to drop its index (the e2e and the screenshots do).

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { AppTopBar } from '@/components/dashboard-header';
import { galleryOpening } from '@/components/live/__gallery__/opening';
import { preloadArchetypes } from '@/components/live/archetypes/registry';
import { competitionFreshCountKey } from '@/components/live/competition/freshCount';
import { contextQueryKeys } from '@/components/live/context/api';
import { executeViews } from '@/components/live/execute/__fixtures__/executions';
import { ExecuteView } from '@/components/live/execute/ExecuteView';
import { executeQueryKeys } from '@/components/live/execute/keys';
import { LiveHeader } from '@/components/live/header/LiveHeader';
import { LiveTabsInHeader } from '@/components/live/header/LiveTabs';
import { inboxQueryKeys } from '@/components/live/inbox/api';
import { LiveCanvasView } from '@/components/live/now/LiveCanvasView';
import { scoutQueryKeys } from '@/components/live/scout/api';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { LiveFrameHarness } from '@/components/live/shell/LiveFrameHarness';
import { suggestQueryKeys } from '@/components/live/suggest/api';
import { BrandSwitcher } from '@/components/navigation/BrandSwitcher';
import { NotificationsBellView } from '@/components/notifications/NotificationsBell';
import { ActiveBrandProvider } from '@/components/providers/ActiveBrandProvider';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { ShellBillingProvider } from '@/lib/billing/shellBilling';
import { liveQueryKeys } from '@/lib/live/cache';
import '@/components/live/tokens.generated.css';
import {
  brandSummaries,
  nowResponse,
  TOPBAR_BILLING,
  TOPBAR_BRAND_ID,
  TOPBAR_BRAND_NAME,
  TOPBAR_LIGHTS,
  TOPBAR_NOW,
  TOPBAR_USER_ID,
  tabsFixture,
} from '../live-topbar/topbarFixtures';
import {
  historyActions,
  nowCanvas,
  paidCanvas,
  pendingActions,
  projectCanvas,
} from './tabIndexFixtures';

type HarnessTab = 'now' | 'paid' | 'organic' | 'creative' | 'execute' | 'project';
const TABS: readonly HarnessTab[] = ['now', 'paid', 'organic', 'creative', 'execute', 'project'];

/** The starters and one project tab; `mockup` names its saved panels after the starters. */
function canvasesOf(locale: 'es' | 'en') {
  const starters = tabsFixture('starters', locale);
  const project = {
    ...(tabsFixture('mockup', locale)[4] as (typeof starters)[number]),
    name: locale === 'es' ? 'Lanzamiento de temporada' : 'Season launch',
  };
  return [...starters, project];
}

function seededClient(locale: 'es' | 'en', withLaunches: boolean) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        enabled: false,
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
      },
      mutations: { retry: false },
    },
  });
  const list = canvasesOf(locale);
  client.setQueryData(liveQueryKeys.now(TOPBAR_BRAND_ID), nowResponse(null, list));
  client.setQueryData(liveQueryKeys.canvases(TOPBAR_BRAND_ID), { canvases: list });
  client.setQueryData(contextQueryKeys.meter(TOPBAR_BRAND_ID, locale), {
    meter: { score: 78, criteria: [] },
  });
  client.setQueryData(inboxQueryKeys.count(TOPBAR_BRAND_ID), { pending: 2, waiting: 0 });
  client.setQueryData(
    inboxQueryKeys.list(TOPBAR_BRAND_ID, 'pending'),
    pendingActions(TOPBAR_BRAND_ID),
  );
  client.setQueryData(inboxQueryKeys.list(TOPBAR_BRAND_ID, 'history'), historyActions());
  client.setQueryData(scoutQueryKeys.overnight(TOPBAR_BRAND_ID, locale), {
    since: TOPBAR_NOW.toISOString(),
    firstVisit: false,
    unread: false,
    findings: [],
  });
  client.setQueryData(suggestQueryKeys.health(TOPBAR_BRAND_ID), {
    lights: TOPBAR_LIGHTS,
    affectedModules: [],
  });
  client.setQueryData(competitionFreshCountKey(TOPBAR_BRAND_ID), {
    count: 0,
    since: TOPBAR_NOW.toISOString(),
  });
  const views = executeViews();
  for (const [view, response] of Object.entries(views)) {
    client.setQueryData(
      executeQueryKeys.list(TOPBAR_BRAND_ID, view as keyof typeof views),
      {
        ...response,
        executions: response.executions
          .filter((e) => withLaunches || e.category !== 'launch')
          .map((e) => ({ ...e, brandId: TOPBAR_BRAND_ID })),
      },
      { updatedAt: Date.now() },
    );
  }
  client.setQueryData(
    executeQueryKeys.count(TOPBAR_BRAND_ID),
    views.active.executions
      .filter((e) => withLaunches || e.category !== 'launch')
      .map(({ status, source }) => ({ status, source })),
  );
  return client;
}

/** The open tab's page: a canvas that publishes its index, or Ejecutar. */
function TabBody({
  tab,
  canvasId,
  locale,
  client,
}: {
  tab: HarnessTab;
  canvasId: string | null;
  locale: 'es' | 'en';
  client: QueryClient;
}) {
  const content = useMemo(() => {
    if (tab === 'now') return { ...nowCanvas(locale, Date.now()), opening: null };
    if (tab === 'paid') {
      const { modules, opening } = paidCanvas(locale);
      return { modules, order: modules.map((m) => m.id), opening };
    }
    if (tab === 'organic' || tab === 'creative') {
      const { modules, opening } = galleryOpening(locale, tab);
      return { modules, order: modules.map((m) => m.id), opening };
    }
    if (tab === 'project') return { ...projectCanvas(locale), opening: null };
    return null;
  }, [tab, locale]);
  if (tab === 'execute') {
    return <ExecuteView brandId={TOPBAR_BRAND_ID} audience="agency" onAudienceChange={() => {}} />;
  }
  if (!content) return null;
  return (
    <LiveFrameHarness brandId={TOPBAR_BRAND_ID} client={client}>
      <LiveCanvasView
        key={canvasId ?? 'now'}
        layered
        scroll
        modules={content.modules}
        order={content.order}
        opening={content.opening}
        index={{ brandId: TOPBAR_BRAND_ID, tab: canvasId ?? 'now' }}
      />
    </LiveFrameHarness>
  );
}

function Harness() {
  const params = useSearchParams();
  const locale = params.get('lang') === 'en' ? 'en' : 'es';
  const [client] = useState(() => seededClient(locale, params.get('launches') !== 'none'));
  const canvases = useMemo(() => canvasesOf(locale), [locale]);
  const idOf = (tab: HarnessTab): string | null => {
    if (tab === 'paid') return canvases[0]?.id ?? null;
    if (tab === 'organic') return canvases[1]?.id ?? null;
    if (tab === 'creative') return canvases[2]?.id ?? null;
    if (tab === 'project') return canvases[3]?.id ?? null;
    return null;
  };
  const [tab, setTab] = useState<HarnessTab>(
    TABS.find((one) => one === params.get('tab')) ?? 'now',
  );
  const canvasId = idOf(tab);
  const openCanvas = (id: string | null) =>
    setTab(id === null ? 'now' : (TABS.find((one) => idOf(one) === id) ?? 'now'));

  return (
    <QueryClientProvider client={client}>
      <ActiveBrandProvider
        activeBrandId={TOPBAR_BRAND_ID}
        brandSummaries={brandSummaries(TOPBAR_BRAND_NAME)}
        user={null}
        permissions={[{ brand_profile_id: TOPBAR_BRAND_ID, role: 'owner' }]}
      >
        <ShellBillingProvider value={{ view: TOPBAR_BILLING, owner: true }}>
          <SidebarProvider defaultOpen={false} className="min-h-0">
            <LiveContextProvider
              value={{ brandId: TOPBAR_BRAND_ID, canvasId, canvasLocked: false }}
            >
              <div
                className="flex min-h-dvh w-full overflow-x-clip bg-[var(--live-chrome-app)] text-[var(--live-chrome-ink)] sm:h-dvh sm:overflow-hidden"
                data-testid="harness-frame"
                data-tab={tab}
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <AppTopBar
                    brand={<BrandSwitcher variant="bar" />}
                    bell={
                      <NotificationsBellView
                        open={false}
                        onOpenChange={() => undefined}
                        unreadCount={2}
                        running={0}
                      >
                        {null}
                      </NotificationsBellView>
                    }
                  />
                  <LiveTabsInHeader
                    onOpenCanvas={openCanvas}
                    onShowSessions={() => undefined}
                    onRemake={() => undefined}
                    onOpenExecute={() => setTab('execute')}
                    inExecute={tab === 'execute'}
                    executeAudience="agency"
                    canvases={canvases}
                    // As LiveShell does: the open panel's tools ride in the tabs' row (one bar).
                    tools={
                      <LiveHeader
                        brandId={TOPBAR_BRAND_ID}
                        userId={TOPBAR_USER_ID}
                        initialNow={nowResponse(null, [])}
                        onOpenCanvas={openCanvas}
                        chatOpen={false}
                        onChatOpenChange={() => undefined}
                        executeAudience="agency"
                        {...(tab === 'execute' ? { tab: 'execute' as const } : {})}
                      />
                    }
                  />
                  <div className="flex min-h-0 flex-1" data-testid="harness-body">
                    <div
                      aria-hidden="true"
                      className="w-[300px] shrink-0 border-r border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] max-lg:hidden"
                    />
                    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--live-canvas)] sm:overflow-y-auto">
                      <TabBody tab={tab} canvasId={canvasId} locale={locale} client={client} />
                    </div>
                  </div>
                </div>
              </div>
            </LiveContextProvider>
          </SidebarProvider>
        </ShellBillingProvider>
      </ActiveBrandProvider>
    </QueryClientProvider>
  );
}

export function LiveTabIndexHarness({
  messages,
}: {
  messages: Record<'es' | 'en', AbstractIntlMessages>;
}) {
  const params = useSearchParams();
  const locale = params.get('lang') === 'en' ? 'en' : 'es';
  // Drawn in the browser only, once the archetype renderers are in: no loading placeholder.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    let live = true;
    void preloadArchetypes().then(() => {
      if (live) setMounted(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const now = useMemo(() => new Date(), []);
  if (!mounted) return null;
  return (
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC" now={now}>
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </NextIntlClientProvider>
  );
}
