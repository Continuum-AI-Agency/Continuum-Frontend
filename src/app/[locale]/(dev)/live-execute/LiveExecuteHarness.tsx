'use client';

// Ejecutar drawn from invented data, for e2e/live-execute (the mockup comparison and the overlap
// audit). Everything in the frame is real: the app header (AppTopBar) with the brand switcher and
// the bell, the panel tabs with "Ejecutar" open and its count, bar 2, and the tab body
// (ExecuteView), all reading a React Query cache seeded with the fixtures (no query fetches).
// Stand-in: the rail. The view is the reader's role (src/lib/live/clientView.ts): `agencia` an
// owner, `cliente` a member with the client role, `vista-previa` an owner previewing the client view
// (Live's preview banner on top).
//
//   ?lang=es|en  ?view=agencia|cliente|vista-previa  ?state=empty|not_deployed
//   ?frame=mockup  draws the mockup's frame (1288px wide, border, radius) instead of the viewport

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { AppTopBar } from '@/components/dashboard-header';
import {
  Bot,
  CalendarDays,
  ChartColumn,
  Eye,
  FileText,
  Frame,
  Gauge,
  Hammer,
  Images,
  MessageSquare,
  Radio,
  Settings,
  Workflow,
} from '@/components/icons';
import { competitionFreshCountKey } from '@/components/live/competition/freshCount';
import { contextQueryKeys } from '@/components/live/context/api';
import {
  EXECUTE_NOW,
  executeViews,
  listResponse,
} from '@/components/live/execute/__fixtures__/executions';
import { ExecuteView } from '@/components/live/execute/ExecuteView';
import { executeQueryKeys } from '@/components/live/execute/keys';
import type { Audience } from '@/components/live/execute/model';
import { LiveHeader } from '@/components/live/header/LiveHeader';
import { LiveTabsInHeader } from '@/components/live/header/LiveTabs';
import { TOPBAR_COUNT_DOT } from '@/components/live/header/topbarStyles';
import { inboxQueryKeys } from '@/components/live/inbox/api';
import { ClientPreviewBanner } from '@/components/live/shell/ClientPreviewBanner';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { BrandSwitcher, brandMonogram } from '@/components/navigation/BrandSwitcher';
import { NotificationsBellView } from '@/components/notifications/NotificationsBell';
import { ActiveBrandProvider } from '@/components/providers/ActiveBrandProvider';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { ApiError } from '@/lib/api/errors';
import { ShellBillingProvider } from '@/lib/billing/shellBilling';
import { liveQueryKeys } from '@/lib/live/cache';
import { cn } from '@/lib/utils';
import '@/components/live/tokens.generated.css';
import {
  brandSummaries,
  nowResponse,
  TOPBAR_BILLING,
  TOPBAR_BRAND_ID,
  TOPBAR_BRAND_NAME,
  tabsFixture,
} from '../live-topbar/topbarFixtures';

type HarnessState = 'full' | 'empty' | 'not_deployed';

/** The e2e audit's view switch (e2e/live-execute): `detail` is 'client' or 'agency'. */
const HARNESS_VIEW_EVENT = 'live:execute-audience';

function seededClient(locale: 'es' | 'en', state: HarnessState) {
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
  const list = tabsFixture('starters', locale);
  client.setQueryData(liveQueryKeys.now(TOPBAR_BRAND_ID), nowResponse(null, list));
  client.setQueryData(liveQueryKeys.canvases(TOPBAR_BRAND_ID), { canvases: list });
  client.setQueryData(contextQueryKeys.meter(TOPBAR_BRAND_ID, locale), {
    meter: { score: 78, criteria: [] },
  });
  client.setQueryData(inboxQueryKeys.count(TOPBAR_BRAND_ID), { pending: 0 });
  client.setQueryData(competitionFreshCountKey(TOPBAR_BRAND_ID), {
    count: 0,
    since: EXECUTE_NOW.toISOString(),
  });
  if (state === 'not_deployed') {
    // Every view answered 503 not_deployed, as before the migration is applied.
    const refused = new ApiError('not deployed', 503, undefined, {
      error: 'not_deployed',
      message: 'not deployed',
    });
    for (const view of ['active', 'history', 'week', 'blockers'] as const) {
      client
        .getQueryCache()
        .build(client, { queryKey: executeQueryKeys.list(TOPBAR_BRAND_ID, view) })
        .setState({ status: 'error', error: refused, fetchStatus: 'idle' });
    }
    return client;
  }
  const views =
    state === 'empty'
      ? {
          active: listResponse('active', []),
          history: listResponse('history', []),
          week: listResponse('week', []),
          blockers: listResponse('blockers', []),
        }
      : executeViews();
  for (const [view, response] of Object.entries(views)) {
    const rebranded = {
      ...response,
      executions: response.executions.map((e) => ({ ...e, brandId: TOPBAR_BRAND_ID })),
    };
    client.setQueryData(
      executeQueryKeys.list(TOPBAR_BRAND_ID, view as keyof typeof views),
      rebranded,
      // Read "now" (the e2e run freezes the clock): never stale, so nothing refetches.
      { updatedAt: Date.now() },
    );
  }
  client.setQueryData(
    executeQueryKeys.count(TOPBAR_BRAND_ID),
    views.active.executions.map(({ status, source }) => ({ status, source })),
  );
  return client;
}

/** The rail beside the bars: a stand-in with the mockup's icons. */
function RailStandIn({ monogram }: { monogram: string }) {
  const item =
    'relative grid h-[30px] w-[32px] place-items-center rounded-[7px] text-[var(--live-chrome-ink-muted)] [&_svg]:size-4 [&_svg]:stroke-[1.75]';
  const icons = [
    Radio,
    Workflow,
    null,
    Bot,
    ChartColumn,
    CalendarDays,
    MessageSquare,
    null,
    Gauge,
    Bot,
    FileText,
    null,
    Frame,
    Images,
    Eye,
  ];
  return (
    <div
      className="flex w-[49px] shrink-0 flex-col items-center gap-[4px] border-r border-[var(--live-chrome-line)] bg-[var(--sidebar)] py-[10px] max-[980px]:hidden"
      data-testid="harness-rail"
    >
      <div className="sticky top-[10px] flex flex-col items-center gap-[4px]">
        <div className="mb-[8px] grid size-[28px] place-items-center rounded-[8px] bg-[var(--live-chrome-accent)] text-[11px] font-bold text-white">
          {monogram}
        </div>
        {icons.map((Icon, index) =>
          Icon ? (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed stand-in list
              key={index}
              className={cn(
                item,
                index === 0 &&
                  'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
              )}
            >
              <Icon aria-hidden="true" />
            </div>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed stand-in list
            <div key={index} className="h-[10px]" />
          ),
        )}
        <div className={item}>
          <Hammer aria-hidden="true" />
          <span className={TOPBAR_COUNT_DOT}>2</span>
        </div>
        <div className="h-[20px]" />
        <div className={item}>
          <Settings aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

function Harness() {
  const params = useSearchParams();
  const locale = params.get('lang') === 'en' ? 'en' : 'es';
  const state: HarnessState =
    params.get('state') === 'empty'
      ? 'empty'
      : params.get('state') === 'not_deployed'
        ? 'not_deployed'
        : 'full';
  const mockupFrame = params.get('frame') === 'mockup';
  const [client] = useState(() => seededClient(locale, state));
  const asked = params.get('view');
  const [audience, setAudience] = useState<Audience>(
    asked === 'cliente' || asked === 'vista-previa' ? 'client' : 'agency',
  );
  const previewing = asked === 'vista-previa';
  // The e2e audit flips the view without a reload (one load per width, theme and language).
  useEffect(() => {
    const flip = (event: Event) =>
      setAudience((event as CustomEvent<Audience>).detail === 'client' ? 'client' : 'agency');
    window.addEventListener(HARNESS_VIEW_EVENT, flip);
    return () => window.removeEventListener(HARNESS_VIEW_EVENT, flip);
  }, []);

  return (
    <QueryClientProvider client={client}>
      <ActiveBrandProvider
        activeBrandId={TOPBAR_BRAND_ID}
        brandSummaries={brandSummaries(TOPBAR_BRAND_NAME)}
        user={null}
        permissions={[
          {
            brand_profile_id: TOPBAR_BRAND_ID,
            role: audience === 'client' && !previewing ? 'client' : 'owner',
          },
        ]}
      >
        <ShellBillingProvider value={{ view: TOPBAR_BILLING, owner: true }}>
          <SidebarProvider defaultOpen={false} className="min-h-0">
            <LiveContextProvider
              value={{ brandId: TOPBAR_BRAND_ID, canvasId: null, canvasLocked: false, audience }}
            >
              <div
                className={cn(
                  'flex bg-[var(--live-chrome-app)] text-[var(--live-chrome-ink)]',
                  mockupFrame
                    ? 'relative w-[1288px] overflow-hidden rounded-[14px] border border-[var(--live-chrome-line)]'
                    : 'min-h-dvh w-full overflow-x-clip',
                )}
                data-testid="harness-frame"
                data-view={audience}
              >
                <RailStandIn monogram={brandMonogram(TOPBAR_BRAND_NAME)} />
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
                    onOpenCanvas={() => undefined}
                    onShowSessions={() => undefined}
                    onRemake={() => undefined}
                    onOpenExecute={() => undefined}
                    inExecute
                    executeAudience={audience}
                    canvases={tabsFixture('mockup', locale)}
                  />
                  <LiveHeader
                    brandId={TOPBAR_BRAND_ID}
                    initialNow={nowResponse(null, [])}
                    onOpenCanvas={() => undefined}
                    chatOpen={false}
                    onChatOpenChange={() => undefined}
                    tab="execute"
                    executeAudience={audience}
                    executeUpdatedAt={EXECUTE_NOW.getTime() - 4 * 60_000}
                  />
                  <div
                    className="flex min-h-0 flex-1 bg-[radial-gradient(#e6e4ee_1px,transparent_1px)] [background-size:16px_16px] dark:bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)]"
                    data-testid="harness-body"
                  >
                    <div className="flex min-w-0 flex-1 flex-col">
                      {previewing ? (
                        <ClientPreviewBanner
                          className="relative mx-4 mt-4 shrink-0 md:mx-6"
                          onExit={() => setAudience('agency')}
                        />
                      ) : null}
                      <ExecuteView
                        brandId={TOPBAR_BRAND_ID}
                        audience={audience}
                        previewing={previewing && audience === 'client'}
                        now={EXECUTE_NOW}
                      />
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

export function LiveExecuteHarness({
  messages,
}: {
  messages: Record<'es' | 'en', AbstractIntlMessages>;
}) {
  const params = useSearchParams();
  const locale = params.get('lang') === 'en' ? 'en' : 'es';
  // Drawn in the browser only: relative times read the clock the e2e run freezes.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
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
