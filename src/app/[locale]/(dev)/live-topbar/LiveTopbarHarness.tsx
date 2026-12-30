'use client';

// The Live top bars drawn from invented data, for e2e/live-topbar (the mockup comparison and the
// overlap audit). The bars are the real ones: the app header frame (AppTopBar) with the real brand
// switcher and bell, the real panel tabs (LiveTabs, portalled into the header's slot as on the
// page) and the real second bar (LiveHeader) with its "…" menu, reading a React Query cache seeded
// with the fixtures (no query fetches). The profile menu is the real ProfileMenuView.
//
// Stand-ins, outside the compared region: the rail's other icons, the chat column and the canvas.
//
//   ?lang=es|en  ?state=nuevo|menu|perfil  ?tabs=mockup|starters|one|twelve  ?brand=long
//   ?frame=mockup  draws the mockup's 1100×540 frame (border, radius) instead of the full viewport

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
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
import { LiveHeader } from '@/components/live/header/LiveHeader';
import { LiveTabsInHeader } from '@/components/live/header/LiveTabs';
import { TOPBAR_COUNT_DOT, TOPBAR_NEWS_DOT } from '@/components/live/header/topbarStyles';
import { inboxQueryKeys } from '@/components/live/inbox/api';
import { scoutQueryKeys } from '@/components/live/scout/api';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { suggestQueryKeys } from '@/components/live/suggest/api';
import { BrandSwitcher, brandMonogram } from '@/components/navigation/BrandSwitcher';
import { ProfileMenuView } from '@/components/navigation/ProfileMenu';
import { NotificationsBellView } from '@/components/notifications/NotificationsBell';
import { ActiveBrandProvider } from '@/components/providers/ActiveBrandProvider';
import { useTheme } from '@/components/theme-provider';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { ShellBillingProvider } from '@/lib/billing/shellBilling';
import { liveQueryKeys } from '@/lib/live/cache';
import { cn } from '@/lib/utils';
import '@/components/live/tokens.generated.css';
import {
  brandSummaries,
  nowResponse,
  type TabsFixture,
  TOPBAR_BILLING,
  TOPBAR_BRAND_ID,
  TOPBAR_BRAND_NAME,
  TOPBAR_LIGHTS,
  TOPBAR_LONG_BRAND_NAME,
  TOPBAR_NOW,
  TOPBAR_USER_ID,
  tabsFixture,
} from './topbarFixtures';

type HarnessState = 'nuevo' | 'menu' | 'perfil';

const STATE_TABS: Record<HarnessState, TabsFixture> = {
  nuevo: 'mockup',
  menu: 'starters',
  perfil: 'mockup',
};

function seededClient(locale: 'es' | 'en', canvasId: string | null, tabs: TabsFixture) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { enabled: false, retry: false, staleTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
  const list = tabsFixture(tabs, locale);
  const shown = nowResponse(canvasId, list);
  client.setQueryData(
    canvasId ? liveQueryKeys.canvas(TOPBAR_BRAND_ID, canvasId) : liveQueryKeys.now(TOPBAR_BRAND_ID),
    shown,
  );
  client.setQueryData(liveQueryKeys.canvases(TOPBAR_BRAND_ID), { canvases: list });
  client.setQueryData(contextQueryKeys.meter(TOPBAR_BRAND_ID, locale), {
    meter: { score: 78, criteria: [] },
  });
  client.setQueryData(inboxQueryKeys.count(TOPBAR_BRAND_ID), { pending: 4 });
  client.setQueryData(scoutQueryKeys.overnight(TOPBAR_BRAND_ID, locale), {
    since: TOPBAR_NOW.toISOString(),
    firstVisit: false,
    unread: false,
    findings: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  });
  client.setQueryData(suggestQueryKeys.health(TOPBAR_BRAND_ID), { lights: TOPBAR_LIGHTS });
  client.setQueryData(competitionFreshCountKey(TOPBAR_BRAND_ID), {
    count: 0,
    since: TOPBAR_NOW.toISOString(),
  });
  return { client, list };
}

/** The rail beside the bars: a stand-in with the mockup's icons, except its two real badges. */
function RailStandIn({
  profile,
  compact,
  monogram,
}: {
  profile: ReactNode;
  compact: boolean;
  monogram: string;
}) {
  const item =
    'relative grid h-[30px] w-[32px] place-items-center rounded-[7px] text-[var(--live-chrome-ink-muted)] [&_svg]:size-4 [&_svg]:stroke-[1.75]';
  const icons = compact
    ? [Radio, Workflow, null, Bot, ChartColumn]
    : [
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
      className="flex w-[49px] shrink-0 flex-col items-center gap-[4px] border-r border-[var(--live-chrome-line)] bg-[var(--sidebar)] py-[10px] max-sm:hidden"
      data-testid="harness-rail"
    >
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
      <div className={item} data-testid="harness-forge">
        <Hammer aria-hidden="true" />
        <span className={TOPBAR_COUNT_DOT}>2</span>
      </div>
      <div className="flex-1" />
      <div className={item}>
        <Settings aria-hidden="true" />
      </div>
      {profile}
    </div>
  );
}

function Harness() {
  const params = useSearchParams();
  const tNav = useTranslations('navigation');
  const { appearance, toggle } = useTheme();
  const locale = params.get('lang') === 'en' ? 'en' : 'es';
  const state =
    (['nuevo', 'menu', 'perfil'] as const).find((s) => s === params.get('state')) ?? 'nuevo';
  const tabs =
    (['mockup', 'starters', 'one', 'twelve'] as const).find((s) => s === params.get('tabs')) ??
    STATE_TABS[state];
  const brandName = params.get('brand') === 'long' ? TOPBAR_LONG_BRAND_NAME : TOPBAR_BRAND_NAME;
  const mockupFrame = params.get('frame') === 'mockup';
  // The profile menu by role (2026-12-30): `dueno` offers «Ver como cliente» (`vista=previa`: it is
  // on), `cliente` is a member with the client role (no Agencia, no Plan y créditos). Absent: the
  // menu as the approved mockup drew it.
  const role = params.get('rol');
  const [clientPreview, setClientPreview] = useState(params.get('vista') === 'previa');
  const canvasId = state === 'menu' ? (tabsFixture(tabs, locale)[0]?.id ?? null) : null;
  const [{ client }] = useState(() => seededClient(locale, canvasId, tabs));
  const [activeCanvas, setActiveCanvas] = useState<string | null>(canvasId);

  const profile = (
    <ProfileMenuView
      trigger={
        // The rail's avatar row is 32px wide (as the real SidebarMenuButton), the avatar 24px in it.
        <button
          type="button"
          className="grid h-[24px] w-[32px] cursor-pointer place-items-center"
          aria-label={tNav('profile_menu')}
          data-testid="profile-menu-trigger"
        >
          <span
            className={cn(
              'relative grid size-[24px] place-items-center rounded-full bg-[#3a3550] text-[10px] font-semibold text-white',
              state === 'perfil' && 'shadow-[0_0_0_2px_var(--live-chrome-accent)]',
            )}
          >
            M<span className={TOPBAR_NEWS_DOT} />
          </span>
        </button>
      }
      name="Ramiro"
      newsUnread
      locale={locale}
      onLocale={() => undefined}
      onNews={() => undefined}
      {...(role === 'cliente'
        ? {}
        : { onAgency: () => undefined, billing: TOPBAR_BILLING, onBilling: () => undefined })}
      {...(role === 'dueno' ? { onClientPreview: setClientPreview, clientPreview } : {})}
      onSignOut={() => undefined}
      appearance={appearance === 'dark' ? 'dark' : 'light'}
      onToggleTheme={toggle}
      defaultOpen={state === 'perfil'}
    />
  );

  return (
    <QueryClientProvider client={client}>
      <ActiveBrandProvider
        activeBrandId={TOPBAR_BRAND_ID}
        brandSummaries={brandSummaries(brandName)}
        user={null}
        permissions={[{ brand_profile_id: TOPBAR_BRAND_ID, role: 'owner' }]}
      >
        <ShellBillingProvider value={{ view: TOPBAR_BILLING, owner: true }}>
          <SidebarProvider defaultOpen={false} className="min-h-0">
            <LiveContextProvider
              value={{
                brandId: TOPBAR_BRAND_ID,
                canvasId: activeCanvas,
                canvasLocked: false,
              }}
            >
              <div
                className={cn(
                  'flex overflow-hidden bg-[var(--live-chrome-app)] text-[var(--live-chrome-ink)]',
                  mockupFrame
                    ? cn(
                        'relative w-[1102px] rounded-[14px] border border-[var(--live-chrome-line)]',
                        state === 'perfil' ? 'h-[342px]' : 'h-[542px]',
                      )
                    : 'h-dvh w-full',
                )}
                data-testid="harness-frame"
                data-state={state}
              >
                <RailStandIn
                  profile={profile}
                  compact={state === 'perfil'}
                  monogram={brandMonogram(brandName)}
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  {state === 'perfil' ? null : (
                    <>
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
                        onOpenCanvas={setActiveCanvas}
                        onShowSessions={() => undefined}
                        onRemake={() => undefined}
                        canvases={tabsFixture(tabs, locale)}
                      />
                      <LiveHeader
                        brandId={TOPBAR_BRAND_ID}
                        userId={TOPBAR_USER_ID}
                        initialNow={nowResponse(null, [])}
                        onOpenCanvas={setActiveCanvas}
                        chatOpen={state === 'nuevo'}
                        onChatOpenChange={() => undefined}
                      />
                    </>
                  )}
                  <div
                    className="flex min-h-0 flex-1 bg-[radial-gradient(#e6e4ee_1px,transparent_1px)] [background-size:16px_16px] dark:bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)]"
                    data-testid="harness-body"
                  >
                    {state === 'nuevo' ? (
                      <div className="w-[240px] border-r border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] max-sm:hidden" />
                    ) : null}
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

export function LiveTopbarHarness({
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
