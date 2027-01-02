'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import React, { Suspense } from 'react';
import { ClientRenderInbox } from '@/components/client-render/ClientRenderInbox';
import { Menu } from '@/components/icons';
import { ClientOnly } from '@/components/ui/ClientOnly';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useSession } from '@/hooks/useSession';
import { usePathname } from '@/i18n/navigation';
import {
  createDashboardWelcomeToastOptions,
  shouldShowDashboardWelcomeToast,
} from '@/lib/ui/dashboardWelcomeToast';
import { cn } from '@/lib/utils';
import { TOPBAR_BAR1, TOPBAR_VSEP } from './live/header/topbarStyles';
import { BrandSwitcher } from './navigation/BrandSwitcher';
import { APP_HEADER_MODULE_SLOT_ID } from './navigation/routes';
import './live/tokens.generated.css';

// The bell's in-flight feed reads helpers that live beside the whole organic streaming schema
// graph in contracts, and the header is on every authenticated page: a static import put that
// graph in every page's first load. Both of its feeds only fill after hydration, so it mounts
// then, into a slot the size of its button. `loading` gives it its own Suspense boundary (see
// BrandWelcomeBanner in DashboardLayoutShell for what happens without one).
const BELL_SLOT = <span aria-hidden="true" className="size-[28px] shrink-0 self-center" />;
const NotificationsBell = dynamic(
  () =>
    import('@/components/notifications/NotificationsBell').then((m) => ({
      default: m.NotificationsBell,
    })),
  { loading: () => BELL_SLOT },
);

function DashboardHeaderInner() {
  useDashboardWelcomeToast();
  useInviteToast();

  return (
    <AppTopBar
      brand={<BrandSwitcher variant="bar" />}
      bell={
        <ClientOnly fallback={BELL_SLOT}>
          <NotificationsBell />
        </ClientOnly>
      }
    >
      {/* The render inbox's dialog: its count is on the Forge rail icon, which opens it. */}
      <ClientRenderInbox showTrigger={false} />
    </AppTopBar>
  );
}

/**
 * Bar 1 of every signed-in page (owner-approved mockup, 2026-12-14): the brand switcher, then a
 * page's own controls in the slot (Live's panel tabs, the Performance+ bar), then the one bell.
 * The area name ("Live", "Performance +") is not repeated here: the active rail icon says it.
 * Novedades and the language moved to the profile menu, the render inbox to the Forge rail icon.
 */
export function AppTopBar({
  brand,
  bell,
  children,
}: {
  brand: React.ReactNode;
  bell: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header
      className={cn(
        TOPBAR_BAR1,
        'group/app-header max-sm:gap-[6px] max-sm:pr-[4px] max-sm:pl-[4px]',
      )}
      data-testid="app-top-bar"
    >
      <SidebarTrigger icon={<Menu />} className="-ml-1 self-center max-sm:size-[44px] md:hidden" />
      {brand}
      <span className={TOPBAR_VSEP} aria-hidden="true" />
      <div
        id={APP_HEADER_MODULE_SLOT_ID}
        className="flex h-full min-w-0 flex-1 items-center gap-2"
      />
      {/* Live's «…» carries the bell on a phone (navigation v2, mockups 09/11). */}
      <span
        className="contents max-sm:group-has-[[data-bell-in-menu]]/app-header:hidden"
        data-testid="app-top-bar-bell"
      >
        {bell}
      </span>
      {children}
    </header>
  );
}

export function DashboardHeader() {
  return (
    <Suspense fallback={<header className={TOPBAR_BAR1} />}>
      <DashboardHeaderInner />
    </Suspense>
  );
}

function useDashboardWelcomeToast() {
  const uiText = useTranslations('common');
  const pathname = usePathname();
  const toast = useToastContext();
  const { user } = useSession();
  const lastShownKeyRef = React.useRef<string | null>(null);

  const profileName: unknown = user?.user_metadata?.name;
  const displayName =
    typeof profileName === 'string' && profileName.trim()
      ? profileName
      : (user?.email?.split('@')[0] ?? '');

  React.useEffect(() => {
    if (!user) return;
    if (!toast) return;
    if (!shouldShowDashboardWelcomeToast(pathname, window.innerWidth)) return;

    const key = `continuum:dashboard-welcome:${user.id}`;
    if (lastShownKeyRef.current === key) return;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, 'shown');
    } catch {
      // Storage can be unavailable in hardened/private browser contexts; the
      // in-memory guard still prevents repeats during this mounted session.
    }
    lastShownKeyRef.current = key;

    toast.show(createDashboardWelcomeToastOptions(displayName, uiText));
  }, [displayName, pathname, toast, user, uiText]);
}

function useInviteToast() {
  const t = useTranslations('navigation');
  const toast = useToastContext();
  const searchParams = useSearchParams();
  const lastShownKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!toast) return;
    const inviteStatus = searchParams.get('invite');
    if (!inviteStatus) return;

    const messageParam = searchParams.get('message');
    const key = `${inviteStatus}:${messageParam ?? ''}`;
    if (lastShownKeyRef.current === key) return;
    lastShownKeyRef.current = key;

    if (inviteStatus === 'accepted') {
      toast.show({
        title: t('inviteAccepted'),
        description: t('inviteAcceptedDetail'),
        variant: 'success',
        durationMs: 6000,
      });
    } else if (inviteStatus === 'missing_params') {
      toast.show({
        title: t('inviteIncomplete'),
        description: t('inviteIncompleteDetail'),
        variant: 'warning',
        durationMs: 6000,
      });
    } else if (inviteStatus === 'error') {
      toast.show({
        title: t('inviteFailed'),
        description: t('inviteFailedDetail'),
        variant: 'error',
        durationMs: 7000,
      });
    }

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      url.searchParams.delete('message');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams, toast, t]);
}
