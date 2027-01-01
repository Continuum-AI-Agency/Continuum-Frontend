'use client';

import type { ProductCode } from '@continuum/contracts';
import dynamic from 'next/dynamic';
import type React from 'react';
import { useRef } from 'react';
import { ActiveProjectProvider } from '@/components/projects';
import { ClientOnly } from '@/components/ui/ClientOnly';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useRowResolve } from '@/components/ui/use-row-resolve';
import { DashboardHeader } from './dashboard-header';
import { AppSidebar } from './navigation/AppSidebar';
import { CommandPaletteProvider } from './navigation/CommandPaletteProvider';
import { LiveNavProvider } from './navigation/LiveNavProvider';
import { MENU_STORAGE_KEY, OPEN_WIDTH, RAIL_WIDTH } from './navigation/menu/navStyles';
import { ToolAccessProvider } from './navigation/toolAccess';
import { ActiveBrandProvider } from './providers/ActiveBrandProvider';

// Cache Components: `next/dynamic` with `ssr: false` throws BAILOUT_TO_CLIENT_SIDE_RENDERING
// during prerender. That throw lands above the instant-validation boundary, so it aborts the
// static-shell validation of every route under this layout — and, at request time, leaves the
// whole dashboard subtree (both providers below wrap `children`) out of the streamed HTML.
// Keep the code-splitting; drop the bailout. The one that genuinely cannot render on the
// server is mount-gated with <ClientOnly> instead.
const CommandPalette = dynamic(() =>
  import('./navigation/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);

const AgentRunsProvider = dynamic(() =>
  import('@/components/agents/AgentRunsProvider').then((m) => ({ default: m.AgentRunsProvider })),
);

const ClientRenderProvider = dynamic(() =>
  import('@/lib/client-render/ClientRenderProvider').then((m) => ({
    default: m.ClientRenderProvider,
  })),
);

const StrategicAnalysisRealtimeListener = dynamic(() =>
  import('./strategic-analyses/StrategicAnalysisRealtimeListener').then((m) => ({
    default: m.StrategicAnalysisRealtimeListener,
  })),
);

const StrategicAnalysisStatusPill = dynamic(() =>
  import('./strategic-analyses/StrategicAnalysisStatusPill').then((m) => ({
    default: m.StrategicAnalysisStatusPill,
  })),
);

// Reads `useSearchParams()`, which is a dynamic read during prerender.
// It first renders after hydration (inside <ClientOnly>), so its chunk loads then. An
// SSR `dynamic()` without `loading` has no Suspense boundary of its own: that load
// suspended the route's boundary and hid the whole dashboard (display:none) for as
// long as the chunk took — closing any menu or dialog open at that moment. `loading`
// gives it its own boundary, so only the banner waits.
const BrandWelcomeBanner = dynamic(
  () => import('./welcome/BrandWelcomeBanner').then((m) => ({ default: m.BrandWelcomeBanner })),
  { loading: () => null },
);

import type { AuthIdentity } from '@/lib/auth/identity';
import {
  type AutomationDeploymentEnvironment,
  canAccessAutomations,
} from '@/lib/automations/access';
import { isBrandOwner } from '@/lib/billing/billingViewModel';
import { LockedProductsProvider } from '@/lib/billing/lockedProducts';
import { ShellBillingProvider } from '@/lib/billing/shellBilling';
import type { SidebarBillingView } from '@/lib/billing/sidebarBilling';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import type { ChangelogEntry } from '@/lib/changelog/schema';

// The left menu: an 80 px rail with names, 248 px open (owner-approved, 2026-12-31).
const MENU_WIDTHS = {
  '--sidebar-width': OPEN_WIDTH,
  '--sidebar-width-icon': RAIL_WIDTH,
} as React.CSSProperties;

export type BrandSummary = {
  id: string;
  name: string;
  completed: boolean;
  logoPath?: string | null;
  logoUrl?: string | null;
  isPending?: boolean;
  // Ticket #162: per-brand active-integration indicator, bulk-fetched via
  // plugin_mcp.list_brands_integration_status (see useInfiniteUserBrands).
  // Undefined means "not yet fetched" — render nothing until known.
  hasActiveIntegration?: boolean;
  integrationAccountCount?: number;
};

export type BrandPermission = {
  brand_profile_id: string;
  role: string | null;
};

type DashboardLayoutShellProps = {
  children: React.ReactNode;
  activeBrandId: string;
  brandSummaries: BrandSummary[];
  user: AuthIdentity | null;
  permissions: BrandPermission[];
  changelogEntries: ChangelogEntry[];
  automationEnvironment: AutomationDeploymentEnvironment;
  /** Billing products the active brand lacks: the menu and the Live tab indexes hide their tools. */
  lockedProducts: ProductCode[];
  /** The sidebar's plan + credits widget. Null while billing is not live. */
  billing: SidebarBillingView | null;
  /** Whether the active brand has Live (the Backend's beta answer), unawaited: names /dashboard. */
  liveAccess: Promise<boolean>;
};

export default function DashboardLayoutShell({
  children,
  activeBrandId,
  brandSummaries,
  user,
  permissions,
  changelogEntries,
  automationEnvironment,
  lockedProducts,
  billing,
  liveAccess,
}: DashboardLayoutShellProps) {
  // The inset holds every page, so watching it gives every skeleton swap the row resolve.
  const insetRef = useRef<HTMLDivElement>(null);
  useRowResolve(insetRef);

  return (
    <ActiveBrandProvider
      activeBrandId={activeBrandId}
      brandSummaries={brandSummaries}
      user={user}
      permissions={permissions}
    >
      {/* Inside the brand provider because a project belongs to exactly one brand: the
          selection is dropped on a brand switch rather than narrowing brand B's reads by
          brand A's project id. */}
      <ActiveProjectProvider>
        {/* Above the route tree but inside the tenant boundary: detached runs survive
            navigation without ever leaking across an active-brand change. */}
        <LockedProductsProvider products={lockedProducts}>
          {/* Plan and credits for the Live "…" menu and the profile menu, as the rail read them. */}
          <ShellBillingProvider
            value={{ view: billing, owner: isBrandOwner(permissions, activeBrandId) }}
          >
            <LiveNavProvider brandId={activeBrandId} liveAccess={liveAccess}>
              <ToolAccessProvider
                automations={canAccessAutomations({
                  isAdmin: isAdminUser(user),
                  environment: automationEnvironment,
                })}
              >
                <AgentRunsProvider>
                  <ClientRenderProvider>
                    <CommandPaletteProvider>
                      <StrategicAnalysisRealtimeListener brandId={activeBrandId} />
                      <StrategicAnalysisStatusPill brandId={activeBrandId} />
                      <div className="relative">
                        <div className="particle-layer top" aria-hidden="true" />
                        <div className="particle-layer bottom" aria-hidden="true" />

                        <SidebarProvider
                          defaultOpen={false}
                          storageKey={MENU_STORAGE_KEY}
                          style={MENU_WIDTHS}
                        >
                          <AppSidebar billing={billing} changelogEntries={changelogEntries} />
                          <SidebarInset
                            ref={insetRef}
                            className="flex h-dvh flex-col overflow-hidden bg-transparent"
                          >
                            <DashboardHeader />
                            {/* No inline gutter: surfaces are full-bleed panes and the
                        sidebar's own border-r is the separation. */}
                            <main className="@container/app-main min-h-0 w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pb-[var(--shell-stack-gap)]">
                              <ClientOnly>
                                <BrandWelcomeBanner />
                              </ClientOnly>
                              {children}
                            </main>
                          </SidebarInset>
                        </SidebarProvider>
                      </div>
                      <CommandPalette automationEnvironment={automationEnvironment} />
                    </CommandPaletteProvider>
                  </ClientRenderProvider>
                </AgentRunsProvider>
              </ToolAccessProvider>
            </LiveNavProvider>
          </ShellBillingProvider>
        </LockedProductsProvider>
      </ActiveProjectProvider>
    </ActiveBrandProvider>
  );
}
