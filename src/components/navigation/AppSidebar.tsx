'use client';

import type { ProductCode } from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { type ElementType, Suspense, useCallback, useEffect, useState } from 'react';
import { TopUpDialog } from '@/components/billing/TopUpDialog';
import { CurrentUserAvatar } from '@/components/current-user-avatar';
import { ChevronRight, Lock, Search } from '@/components/icons';
import { Pill } from '@/components/kibo-ui/pill';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { buttonVariants } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/hooks/useAuth';
import { useDeferredDefault } from '@/hooks/useDeferredDefault';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import {
  type AutomationDeploymentEnvironment,
  canAccessAutomations,
} from '@/lib/automations/access';
import { isBrandOwner } from '@/lib/billing/billingViewModel';
import { useLowCreditsNudge } from '@/lib/billing/lowCreditsNudge';
import { isEntryLocked, PLAN_NAME_FOR_PRODUCT } from '@/lib/billing/productAccess';
import type { SidebarBillingView } from '@/lib/billing/sidebarBilling';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import type { ChangelogEntry } from '@/lib/changelog/schema';
import { useClientRenderQueueIfMounted } from '@/lib/client-render/ClientRenderProvider';
import { intentProps } from '@/lib/intent';
import { cn } from '@/lib/utils';
import { TOPBAR_COUNT_DOT, TOPBAR_NEWS_DOT } from '../live/header/topbarStyles';
import { BrandSwitcher } from './BrandSwitcher';
import { useCommandPalette } from './CommandPaletteProvider';
import { navigateAfterForgeExit as guardedNavigate } from './guardedNavigation';
import { ProfileMenu } from './ProfileMenu';
import { runRouteLoader } from './routeLoaders';
import { type AppNavigationItem, isRouteActive } from './routes';
import { useNavigation } from './useNavigation';

/** The Forge entry, whose icon carries the render inbox's count. */
const FORGE_HREF = '/forge';

type NavBadgeTone = NonNullable<NonNullable<AppNavigationItem['badge']>['tone']>;

const NAV_BADGE_PILL_VARIANT: Record<NavBadgeTone, ComponentProps<typeof Pill>['variant']> = {
  green: 'success',
  red: 'destructive',
  blue: 'teal',
  violet: 'violet',
};

function NavIcon({
  icon: Icon,
  active,
  accentColor,
}: {
  icon: ElementType<{ className?: string }>;
  active?: boolean;
  accentColor?: string;
}) {
  return (
    <Icon
      className={cn(
        '!h-[18px] !w-[18px] stroke-[1.8] transition-colors duration-150',
        active
          ? (accentColor ?? 'text-[var(--ring)]')
          : 'text-[var(--sidebar-muted)] group-hover:text-[var(--sidebar-foreground)]',
      )}
    />
  );
}

// Active marker pill. Uses the single brand accent (--ring) for every item.
// Per the Singularity system, structural nav chrome stays on one accent;
// per-area identity is carried by the active icon tint, not a colored bar.
// When `layoutId` is shared across a group it becomes a "magic line" that
// glides to the newly-active item on navigation. Centered via inset/my-auto
// (not translate) so the shared-layout animation measures a clean box.
function ActiveMarker({
  className,
  layoutId,
  animate,
}: {
  className?: string;
  layoutId?: string;
  animate?: boolean;
}) {
  const markerClass = cn(
    'pointer-events-none absolute left-0 inset-y-0 my-auto rounded-full bg-[var(--ring)]',
    className,
  );

  if (animate && layoutId) {
    return (
      <motion.span
        aria-hidden="true"
        layoutId={layoutId}
        className={markerClass}
        transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
      />
    );
  }

  return <span aria-hidden="true" className={markerClass} />;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

// `defaultOpen` is captured on first render, so a section whose route becomes active later would
// never open on its own.
function RouteAwareCollapsible({
  shouldOpen,
  ...props
}: Omit<ComponentProps<typeof Collapsible>, 'open' | 'onOpenChange' | 'defaultOpen'> & {
  shouldOpen: boolean;
}) {
  const [open, setOpen] = useDeferredDefault(shouldOpen);
  return <Collapsible open={open} onOpenChange={setOpen} {...props} />;
}

type AppSidebarProps = {
  automationEnvironment: AutomationDeploymentEnvironment;
  /** Products the active brand lacks (computed server-side). Empty until billing is live. */
  lockedProducts: readonly ProductCode[];
  /** The active brand's plan + credits (computed server-side). Null until billing is live. */
  billing: SidebarBillingView | null;
  /** The product changelog behind the profile menu's Novedades. */
  changelogEntries: ChangelogEntry[];
};

function AppSidebarInner({
  automationEnvironment,
  lockedProducts,
  billing,
  changelogEntries,
}: AppSidebarProps) {
  const { groups: APP_NAVIGATION_GROUPS, footer: APP_NAVIGATION_FOOTER, hasLive } = useNavigation();
  // Forge's render inbox: its count rides on the Forge icon, and the icon opens it.
  const renderQueue = useClientRenderQueueIfMounted();
  const rendersReady = renderQueue?.readyCount ?? 0;
  const uiText = useTranslations('navigation');
  const commonText = useTranslations('common');
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  // A redirect the sidebar starts on its own (the low-credit nudge, the top-up) asks before it
  // leaves an open Forge editor, as the command palette does.
  const navigateAfterForgeExit = useCallback(
    (href: string) => guardedNavigate(href, router.push),
    [router],
  );
  const { isMobile, state, collapseHover } = useSidebar();
  const { logout, isPending } = useAuth();
  const { user, activeBrandId, permissions } = useActiveBrandContext();
  const queryClient = useQueryClient();
  // Navigation intent: the destination's App Shell plus, for client-fetched pages, the reads it
  // renders first (routeLoaders.ts). A locked product's page only redirects, so skip its reads.
  const warmRoute = (href: string, locked = false) => {
    router.prefetch(href);
    return locked ? undefined : runRouteLoader(href, queryClient, activeBrandId);
  };
  const owner = isBrandOwner(permissions, activeBrandId);
  useLowCreditsNudge({
    view: billing,
    brandId: activeBrandId,
    owner,
    pathname,
    navigate: navigateAfterForgeExit,
  });
  const { setOpen: openPalette } = useCommandPalette();
  const reduce = useReducedMotion();
  const isAdmin = isAdminUser(user);
  const hasAutomationAccess = canAccessAutomations({
    isAdmin,
    environment: automationEnvironment,
  });
  const userDisplayName =
    readString(user?.user_metadata?.full_name) ??
    readString(user?.user_metadata?.name) ??
    readString(user?.email?.split('@')[0]) ??
    commonText('unnamedUser');
  const [hoveredQuickTabs, setHoveredQuickTabs] = useState<string | null>(null);

  // BUG-198 guard: force-collapse the ephemeral hover-expand once navigation
  // commits. The hover-expand's own `mouseleave` collapse can be swallowed by
  // the same-document <ViewTransition> when a nav link is clicked mid-hover,
  // which would otherwise leave the fixed-overlay sidebar stuck open over the
  // page. Keying on the committed route (pathname + query) guarantees a reset
  // on every navigation while leaving an intentionally pinned sidebar open.
  const routeKey = `${pathname}?${searchParams.toString()}`;
  useEffect(() => {
    collapseHover();
  }, [routeKey, collapseHover]);

  function renderNavItem(item: AppNavigationItem) {
    if (item.disabled) {
      const DisabledIcon = item.icon;
      // Disabled entries always explain themselves: the reason drives both the
      // hover tooltip (visible expanded AND collapsed) and the accessible name,
      // so the entry never reads as an unexplained dead affordance (BUG-009).
      const disabledName = item.disabledReason
        ? `${item.label} (${item.disabledReason})`
        : item.label;
      return (
        <SidebarMenuItem key={item.href}>
          <Tooltip>
            <TooltipTrigger
              render={
                <SidebarMenuButton
                  aria-disabled="true"
                  aria-label={disabledName}
                  tabIndex={-1}
                  size="default"
                  className="group relative cursor-not-allowed opacity-50 text-[var(--sidebar-muted)] [--btn-fill:transparent] hover:bg-transparent hover:text-[var(--sidebar-muted)]"
                >
                  <DisabledIcon className="!h-[18px] !w-[18px] stroke-[1.8] text-[var(--sidebar-muted)]" />
                  <span className="group-data-[collapsible=icon]:invisible text-[0.78rem] font-medium tracking-[0.01em]">
                    {item.label}
                  </span>
                  {item.locked ? (
                    <Lock className="ml-auto !h-3.5 !w-3.5 stroke-[1.8] text-[var(--sidebar-muted-dim)] group-data-[collapsible=icon]:invisible" />
                  ) : null}
                </SidebarMenuButton>
              }
            />
            <TooltipContent side="right" align="center">
              {item.disabledReason ?? item.label}
            </TooltipContent>
          </Tooltip>
          {item.badge ? (
            <SidebarMenuBadge className="pointer-events-none opacity-60">
              <Pill variant={NAV_BADGE_PILL_VARIANT[item.badge.tone ?? 'violet']}>
                {item.badge.label}
              </Pill>
            </SidebarMenuBadge>
          ) : null}
        </SidebarMenuItem>
      );
    }

    const active = isRouteActive(pathname, searchParams, item);
    const hasSubItems = item.items && item.items.length > 0;
    const isSubActive =
      item.items?.some((sub) => isRouteActive(pathname, searchParams, sub)) ?? false;

    if (hasSubItems && item.quickTabs) {
      const showQuickTabs = state !== 'collapsed' && hoveredQuickTabs === item.href;

      return (
        <SidebarMenuItem key={item.href}>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: hover/focus reveal is progressive enhancement only; keyboard users reach the sub-routes through the collapsible nav path, so no role is warranted on this wrapper. */}
          <div
            {...intentProps(() => warmRoute(item.href))}
            onMouseEnter={() => setHoveredQuickTabs(item.href)}
            onMouseLeave={() =>
              setHoveredQuickTabs((current) => (current === item.href ? null : current))
            }
            onFocusCapture={() => setHoveredQuickTabs(item.href)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setHoveredQuickTabs((current) => (current === item.href ? null : current));
              }
            }}
            className="group/quick-tabs"
          >
            <SidebarMenuButton
              asChild
              isActive={active || isSubActive}
              tooltip={item.label}
              size="default"
              className={cn(
                'group relative btn-fill [--btn-fill:var(--sidebar-hover-bg)] active:scale-[0.97] motion-reduce:active:scale-100 data-[active=true]:bg-[var(--sidebar-active-bg)] data-[active=true]:text-[var(--sidebar-foreground)] hover:text-[var(--sidebar-foreground)]',
                active || isSubActive
                  ? 'text-[var(--sidebar-foreground)]'
                  : 'text-[var(--sidebar-muted)]',
              )}
            >
              <Link href={item.href}>
                {active || isSubActive ? (
                  <ActiveMarker
                    layoutId="nav-active-marker"
                    animate={!reduce}
                    className="h-4 w-0.5"
                  />
                ) : null}
                <NavIcon
                  icon={item.icon}
                  active={active || isSubActive}
                  accentColor={item.accentColor}
                />
                <span className="group-data-[collapsible=icon]:invisible text-[0.78rem] font-medium tracking-[0.01em]">
                  {item.label}
                </span>
              </Link>
            </SidebarMenuButton>
            <div
              className={cn(
                'grid transition-[grid-template-rows,opacity] duration-150 ease-out pl-9 pr-1 group-data-[collapsible=icon]:invisible',
                showQuickTabs ? 'grid-rows-[1fr] opacity-100 pt-1' : 'grid-rows-[0fr] opacity-0',
              )}
            >
              <div className="overflow-hidden">
                <div className="flex flex-wrap gap-1.5">
                  {item.items?.map((subItem) => {
                    const subActive = isRouteActive(pathname, searchParams, subItem);
                    return (
                      <Link
                        key={subItem.href}
                        href={subItem.href}
                        {...intentProps(() => warmRoute(subItem.href))}
                        className={cn(
                          buttonVariants({
                            size: 'sm',
                            variant: subActive ? 'secondary' : 'outline',
                          }),
                          'h-6 rounded-md px-2 text-[0.65rem] font-medium tracking-[0.01em]',
                          subActive
                            ? 'border-[color-mix(in_srgb,var(--ring)_36%,transparent)] bg-[color-mix(in_srgb,var(--ring)_16%,transparent)] text-[var(--sidebar-foreground)]'
                            : 'border-[color-mix(in_srgb,var(--sidebar-foreground)_18%,transparent)] bg-transparent text-[color-mix(in_srgb,var(--sidebar-foreground)_76%,transparent)] hover:bg-[color-mix(in_srgb,var(--ring)_10%,transparent)] hover:text-[var(--sidebar-foreground)]',
                        )}
                      >
                        {subItem.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          {item.badge ? (
            <SidebarMenuBadge className="pointer-events-none">
              <Pill variant={NAV_BADGE_PILL_VARIANT[item.badge.tone ?? 'violet']}>
                {item.badge.label}
              </Pill>
            </SidebarMenuBadge>
          ) : null}
        </SidebarMenuItem>
      );
    }

    if (hasSubItems) {
      return (
        <RouteAwareCollapsible
          key={item.href}
          shouldOpen={active || isSubActive}
          className="group/collapsible"
          render={
            <SidebarMenuItem>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <CollapsibleTrigger
                      render={
                        <SidebarMenuButton
                          size="default"
                          isActive={active || isSubActive}
                          {...intentProps(() => warmRoute(item.href))}
                          className={cn(
                            'group relative btn-fill [--btn-fill:var(--sidebar-hover-bg)] active:scale-[0.97] motion-reduce:active:scale-100 data-[active=true]:bg-[var(--sidebar-active-bg)] data-[active=true]:text-[var(--sidebar-foreground)] hover:text-[var(--sidebar-foreground)]',
                            active || isSubActive
                              ? 'text-[var(--sidebar-foreground)]'
                              : 'text-[var(--sidebar-muted)]',
                          )}
                        >
                          {active || isSubActive ? (
                            <ActiveMarker
                              layoutId="nav-active-marker"
                              animate={!reduce}
                              className="h-4 w-0.5"
                            />
                          ) : null}
                          <NavIcon
                            icon={item.icon}
                            active={active || isSubActive}
                            accentColor={item.accentColor}
                          />
                          <span className="group-data-[collapsible=icon]:invisible text-[0.78rem] font-medium tracking-[0.01em]">
                            {item.label}
                          </span>
                          <ChevronRight className="ml-auto h-4 w-4 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90 group-data-[collapsible=icon]:invisible" />
                        </SidebarMenuButton>
                      }
                    />
                  }
                />
                <TooltipContent
                  side="right"
                  align="center"
                  hidden={state !== 'collapsed' || isMobile}
                >
                  {item.label}
                </TooltipContent>
              </Tooltip>
              <CollapsibleContent>
                <SidebarMenuSub className="group-data-[collapsible=icon]:!flex group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:m-0 group-data-[collapsible=icon]:border-none group-data-[collapsible=icon]:px-0">
                  {item.items?.map((subItem) => {
                    const subActive = isRouteActive(pathname, searchParams, subItem);
                    const SubIcon = subItem.icon;

                    return (
                      <SidebarMenuSubItem
                        key={subItem.href}
                        className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:w-full"
                      >
                        <SidebarMenuSubButton
                          asChild
                          isActive={subActive}
                          size="md"
                          {...intentProps(() => warmRoute(subItem.href))}
                          className={cn(
                            'group relative btn-fill [--btn-fill:var(--sidebar-hover-bg)] text-[var(--sidebar-muted)] hover:text-[var(--sidebar-foreground)] data-[active=true]:text-[var(--sidebar-foreground)] data-[active=true]:bg-[var(--sidebar-active-bg)]',
                            'group-data-[collapsible=icon]:!flex group-data-[collapsible=icon]:!size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0',
                          )}
                        >
                          <Link href={subItem.href}>
                            {subActive ? <ActiveMarker className="h-3 w-0.5" /> : null}
                            {SubIcon && (
                              <NavIcon
                                icon={SubIcon}
                                active={subActive}
                                accentColor={item.accentColor}
                              />
                            )}
                            <span className="group-data-[collapsible=icon]:invisible text-[0.74rem] font-medium tracking-[0.01em]">
                              {subItem.label}
                            </span>
                          </Link>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    );
                  })}
                </SidebarMenuSub>
              </CollapsibleContent>
            </SidebarMenuItem>
          }
        />
      );
    }

    // Still a live link: the page's ProductGate sends a brand without the product to Billing,
    // with the plan that unlocks it highlighted. The lock only says so before the click.
    // An entry either plan opens (Jaina) is locked only when the brand has neither; its lock names
    // both plans.
    const lockingProducts = item.anyOfProducts ?? (item.product ? [item.product] : []);
    const lockedBy = isEntryLocked(item, lockedProducts)
      ? [...new Set(lockingProducts.map((code) => PLAN_NAME_FOR_PRODUCT[code]))]
          .filter(Boolean)
          .join(' / ') || uiText('upgradeRequiredFallback')
      : null;
    const lockedLabel = lockedBy
      ? uiText('lockedItemLabel', { label: item.label, plan: lockedBy })
      : undefined;

    return (
      <SidebarMenuItem key={item.href}>
        <SidebarMenuButton
          asChild
          isActive={active}
          tooltip={
            lockedLabel ??
            (item.noteHint
              ? {
                  children: (
                    <span className="flex flex-col">
                      <span>{item.label}</span>
                      <span className="opacity-70">{item.noteHint}</span>
                    </span>
                  ),
                }
              : item.label)
          }
          size="default"
          {...intentProps(() => warmRoute(item.href, Boolean(lockedBy)))}
          className={cn(
            'group relative btn-fill [--btn-fill:var(--sidebar-hover-bg)] active:scale-[0.97] motion-reduce:active:scale-100 data-[active=true]:bg-[var(--sidebar-active-bg)] data-[active=true]:text-[var(--sidebar-foreground)] hover:text-[var(--sidebar-foreground)]',
            active ? 'text-[var(--sidebar-foreground)]' : 'text-[var(--sidebar-muted)]',
          )}
        >
          <Link
            href={item.href}
            aria-label={
              item.href === FORGE_HREF && rendersReady > 0
                ? uiText('forge_renders_ready', { label: item.label, count: rendersReady })
                : lockedLabel
            }
            data-locked={lockedBy ? 'true' : undefined}
            onClick={
              item.href === FORGE_HREF && rendersReady > 0
                ? () => renderQueue?.setInboxOpen(true)
                : undefined
            }
          >
            {active ? (
              <ActiveMarker layoutId="nav-active-marker" animate={!reduce} className="h-4 w-0.5" />
            ) : null}
            <NavIcon icon={item.icon} active={active} accentColor={item.accentColor} />
            <span className="group-data-[collapsible=icon]:invisible text-[0.78rem] font-medium tracking-[0.01em]">
              {item.label}
            </span>
            {item.note ? (
              <span className="ml-auto whitespace-nowrap text-[0.7rem] text-[var(--sidebar-muted-dim)] group-data-[collapsible=icon]:invisible">
                {item.note}
              </span>
            ) : null}
            {lockedBy ? (
              <Lock
                aria-hidden
                className="ml-auto !h-3.5 !w-3.5 stroke-[1.8] text-[var(--sidebar-muted-dim)] group-data-[collapsible=icon]:invisible"
              />
            ) : null}
          </Link>
        </SidebarMenuButton>
        {item.badge ? (
          <SidebarMenuBadge className="pointer-events-none">
            <Pill variant={NAV_BADGE_PILL_VARIANT[item.badge.tone ?? 'violet']}>
              {item.badge.label}
            </Pill>
          </SidebarMenuBadge>
        ) : null}
        {item.href === FORGE_HREF && rendersReady > 0 ? (
          // A sibling, not a child: the button's overflow would clip a corner badge.
          <span
            aria-hidden="true"
            className={cn(TOPBAR_COUNT_DOT, 'top-[1px] right-auto left-[11px] z-10')}
            data-testid="forge-renders-ready"
          >
            {rendersReady > 99 ? '99+' : rendersReady}
          </span>
        ) : null}
      </SidebarMenuItem>
    );
  }

  return (
    <>
      {/* Outside <Sidebar>: the mobile sheet unmounts its content, and Top up must stay reachable. */}
      <TopUpDialog view={billing} brandId={activeBrandId} owner={owner} />
      <Sidebar
        collapsible="icon"
        className="border-r border-[var(--color-border)] bg-[var(--sidebar)] [view-transition-name:app-sidebar]"
      >
        <LayoutGroup>
          <SidebarHeader className="flex-row items-center justify-between gap-1 overflow-hidden px-1.5">
            <div className="min-w-0 flex-1">
              <BrandSwitcher />
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {/* Rendered in the rail too (hidden there), so the header keeps one row in both states. */}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={() => openPalette(true)}
                      className="btn-fill [--btn-fill:var(--sidebar-hover-bg)] flex h-7 w-7 min-h-[32px] min-w-[32px] items-center justify-center rounded-md text-[var(--sidebar-muted-dim)] hover:text-[var(--sidebar-foreground)] group-data-[collapsible=icon]:invisible"
                      aria-label={uiText('search_k_adc4c57')}
                    >
                      <Search className="h-[14px] w-[14px]" />
                    </button>
                  }
                />
                <TooltipContent side="bottom" className="flex items-center gap-2">
                  {uiText('search')}
                  <kbd className="pointer-events-none inline-flex h-4 select-none items-center gap-1 rounded border bg-muted px-1 font-mono text-2xs font-medium opacity-100">
                    ⌘K
                  </kbd>
                </TooltipContent>
              </Tooltip>
            </div>
          </SidebarHeader>

          {/* px-1.5 plus each row's p-2 puts the 18px icons at x 12.7: centred in the 3rem rail. */}
          <SidebarContent className="px-1.5 py-4">
            {/* The server cannot read the reduced-motion preference, so the first render must not
                depend on it (a hydration mismatch otherwise); reduced motion makes the fade instant. */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={reduce ? { duration: 0 } : { duration: 0.2, ease: [0, 0, 0.2, 1] }}
            >
              {APP_NAVIGATION_GROUPS.map((group, index) => (
                <SidebarGroup
                  key={group.label ?? `group-${index}`}
                  className={cn('py-1', index > 0 && 'mt-3 pt-3')}
                >
                  {group.label ? (
                    <SidebarGroupLabel className="px-2 text-xs font-medium uppercase tracking-[0.12em] text-[var(--sidebar-muted-dim)] group-data-[collapsible=icon]:invisible">
                      {group.label}
                    </SidebarGroupLabel>
                  ) : null}
                  <SidebarGroupContent>
                    <SidebarMenu className="gap-1">
                      {group.items.map((item) =>
                        renderNavItem(
                          item.href === '/automations' && !hasAutomationAccess
                            ? {
                                ...item,
                                disabled: true,
                                locked: true,
                                disabledReason: uiText('comingSoon'),
                              }
                            : item,
                        ),
                      )}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              ))}
            </motion.div>
          </SidebarContent>

          <SidebarFooter className="px-1.5 pb-3">
            <SidebarMenu className="gap-1">
              {APP_NAVIGATION_FOOTER.map((item) => {
                if (item.adminOnly && !isAdmin) return null;
                const active = isRouteActive(pathname, searchParams, item);

                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={item.label}
                      size="default"
                      {...intentProps(() => warmRoute(item.href))}
                      className={cn(
                        'group relative btn-fill [--btn-fill:var(--sidebar-hover-bg)] active:scale-[0.97] motion-reduce:active:scale-100 data-[active=true]:bg-[var(--sidebar-active-bg)] data-[active=true]:text-[var(--sidebar-foreground)] hover:text-[var(--sidebar-foreground)]',
                        active ? 'text-[var(--sidebar-foreground)]' : 'text-[var(--sidebar-muted)]',
                      )}
                    >
                      <Link href={item.href}>
                        {active ? (
                          <ActiveMarker
                            layoutId="nav-active-marker"
                            animate={!reduce}
                            className="h-4 w-0.5"
                          />
                        ) : null}
                        <NavIcon icon={item.icon} active={active} />
                        <span className="group-data-[collapsible=icon]:invisible text-[0.78rem] font-medium tracking-[0.01em]">
                          {item.label}
                        </span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>

            <SidebarSeparator className="my-2 bg-[var(--color-border)]" />
            {/* The 32px avatar is wider than the icon column, so its row drops the padding: centred
                on the column. It opens the profile menu (Novedades, Idioma, Agencia, Plan y
                créditos, Salir); a dot on it says Novedades has something new. */}
            <SidebarMenu className="gap-1">
              <SidebarMenuItem>
                <ProfileMenu
                  name={userDisplayName}
                  brandId={activeBrandId}
                  hasLive={hasLive}
                  billing={billing}
                  owner={owner}
                  changelogEntries={changelogEntries}
                  onSignOut={() => logout()}
                  signingOut={isPending}
                  renderTrigger={(newsUnread) => (
                    <SidebarMenuButton
                      size="lg"
                      aria-label={uiText('profile_menu')}
                      className="btn-fill [--btn-fill:var(--sidebar-hover-bg)] px-0 data-[popup-open]:bg-sidebar-accent data-[popup-open]:text-sidebar-accent-foreground"
                      data-testid="profile-menu-trigger"
                    >
                      <div className="relative flex w-8 items-center justify-center">
                        <CurrentUserAvatar size={32} />
                        {newsUnread ? (
                          <span className={TOPBAR_NEWS_DOT} data-testid="profile-news-dot" />
                        ) : null}
                      </div>
                      <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:invisible">
                        <span className="truncate text-[0.78rem] font-medium tracking-[0.01em]">
                          {userDisplayName}
                        </span>
                      </div>
                    </SidebarMenuButton>
                  )}
                />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </LayoutGroup>
      </Sidebar>
    </>
  );
}

export function AppSidebar(props: AppSidebarProps) {
  return (
    <Suspense fallback={null}>
      <AppSidebarInner {...props} />
    </Suspense>
  );
}
