'use client';

import { motion, useReducedMotion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import React, { Suspense } from 'react';
import { WhatsNewBell } from '@/components/changelog/WhatsNewBell';
import { ClientRenderInbox } from '@/components/client-render/ClientRenderInbox';
import { useNavigation } from '@/components/navigation/useNavigation';
import { ClientOnly } from '@/components/ui/ClientOnly';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useSession } from '@/hooks/useSession';
import { usePathname } from '@/i18n/navigation';
import type { ChangelogEntry } from '@/lib/changelog/schema';
import {
  createDashboardWelcomeToastOptions,
  shouldShowDashboardWelcomeToast,
} from '@/lib/ui/dashboardWelcomeToast';
import { cn } from '@/lib/utils';
import { APP_HEADER_MODULE_SLOT_ID, headerRouteFor } from './navigation/routes';

// On a phone-width header that also carries a page's own bar (the Scale account chip and
// module tabs), the module pill and its separator step aside: the page bar already says where
// you are, and every pixel it gets keeps its tabs from clipping. Everywhere else they stay.
const YIELDS_TO_PAGE_BAR = 'max-sm:group-has-[[data-testid=scale-header-bar]]/app-header:hidden';

// The bell's in-flight feed reads helpers that live beside the whole organic streaming schema
// graph in contracts, and the header is on every authenticated page: a static import put that
// graph in every page's first load. Both of its feeds only fill after hydration, so it mounts
// then, into a slot the size of its button. `loading` gives it its own Suspense boundary (see
// BrandWelcomeBanner in DashboardLayoutShell for what happens without one).
const BELL_SLOT = <span aria-hidden="true" className="size-9 shrink-0" />;
const NotificationsBell = dynamic(
  () =>
    import('@/components/notifications/NotificationsBell').then((m) => ({
      default: m.NotificationsBell,
    })),
  { loading: () => BELL_SLOT },
);

function DashboardHeaderInner({ changelogEntries }: { changelogEntries: ChangelogEntry[] }) {
  const { labelForHref, hasLive } = useNavigation();
  useDashboardWelcomeToast();
  useInviteToast();
  const pathname = usePathname();

  // The area that owns this path, sub-routes included (/scale/approvals is Performance +).
  const currentRoute = headerRouteFor(pathname, hasLive);

  const breadcrumbLabel = currentRoute
    ? labelForHref(currentRoute.href, currentRoute.label)
    : labelForHref('/dashboard', '');
  const CurrentIcon = currentRoute?.icon;
  const shouldReduceMotion = useReducedMotion();

  return (
    <header className="group/app-header flex h-[var(--app-header-h)] shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-[var(--page-pad-inline)] max-sm:has-[[data-testid=scale-header-bar]]:px-3">
      <div className="flex shrink-0 items-center gap-2">
        {/* -ml-1.5 is the ghost button's own inset ((size-7 − size-4) / 2), so the glyph, not the
         *  button, starts on the page gutter line. */}
        <SidebarTrigger className="-ml-1.5 md:hidden" />
        <Separator
          orientation="vertical"
          className={cn('mr-2 h-4 md:hidden', YIELDS_TO_PAGE_BAR)}
        />
        <div
          className={cn(
            'inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[color-mix(in_srgb,var(--color-card)_76%,transparent)] px-3 py-1',
            YIELDS_TO_PAGE_BAR,
          )}
          data-testid="app-header-module-pill"
        >
          <motion.span
            aria-hidden="true"
            className="inline-flex h-1.5 w-1.5 rounded-full bg-[var(--ring)]"
            animate={
              shouldReduceMotion ? undefined : { opacity: [1, 0.45, 1], scale: [1, 1.08, 1] }
            }
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
          {CurrentIcon ? (
            <CurrentIcon className="h-[15px] w-[15px] text-[var(--ring)]" aria-hidden="true" />
          ) : null}
          <span className="text-[0.78rem] font-medium tracking-[0.01em] text-[var(--color-foreground)]">
            {breadcrumbLabel}
          </span>
        </div>
      </div>

      {/* A page's own controls beside the module pill (the Scale page's account chip and module
       *  tabs). The page portals into it; everywhere else it stays empty. */}
      <div id={APP_HEADER_MODULE_SLOT_ID} className="flex min-w-0 flex-1 items-center gap-2" />

      {/* -mr-2.5 takes back the icon buttons' own padding, so the last glyph ends on the page's
       *  trailing line instead of 9px inside it. */}
      <div className="ml-auto -mr-2.5 flex shrink-0 items-center gap-3 max-sm:group-has-[[data-testid=scale-header-bar]]/app-header:gap-0.5">
        <ClientRenderInbox />
        <WhatsNewBell entries={changelogEntries} />
        <ClientOnly fallback={BELL_SLOT}>
          <NotificationsBell />
        </ClientOnly>
      </div>
    </header>
  );
}

export function DashboardHeader({ changelogEntries }: { changelogEntries: ChangelogEntry[] }) {
  return (
    <Suspense
      fallback={
        <header className="flex h-[var(--app-header-h)] shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-[var(--page-pad-inline)]" />
      }
    >
      <DashboardHeaderInner changelogEntries={changelogEntries} />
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
