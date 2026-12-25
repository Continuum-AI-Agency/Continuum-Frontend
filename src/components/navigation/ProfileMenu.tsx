'use client';

// The profile menu on the avatar at the bottom of the rail (owner-approved mockup, 2026-12-14):
// who is signed in, then Novedades (a dot while something is new), Idioma (the whole app's
// language, Live's included), Agencia (the agency sheet, for a brand with Live), Plan y créditos
// (the plan and credits breakdown, Top up and Billing), Vista (agency or client view of Live's
// Ejecutar, for a brand with Live; it used to sit beside Live's Chat button), and Salir. A sun/moon on the name row
// switches light and dark. Novedades, the language and Agencia used to sit in
// the top bars; the credits widget used to sit in the rail.

import { useLocale, useTranslations } from 'next-intl';
import { lazy, type ReactElement, Suspense, useEffect, useState, useTransition } from 'react';
import { useChangelog } from '@/components/changelog/useChangelog';
import { WhatsNewPanel } from '@/components/changelog/WhatsNewPanel';
import {
  Building2,
  CreditCard,
  Eye,
  Languages,
  LogOut,
  Moon,
  Sparkles,
  Sun,
} from '@/components/icons';
import { readAudience, subscribeAudience, writeAudience } from '@/components/live/execute/events';
import type { Audience } from '@/components/live/execute/model';
import {
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuItem,
  TopbarMenuPrimitiveItem,
  TopbarMenuRadioGroup,
  TopbarMenuRadioItem,
  TopbarMenuSeparator,
  TopbarMenuTrigger,
  TopbarSubmenu,
  TopbarSubmenuContent,
  TopbarSubmenuTrigger,
} from '@/components/live/header/TopbarMenu';
import { TOPBAR_MENU_ITEM } from '@/components/live/header/topbarStyles';
import { useTheme } from '@/components/theme-provider';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useIsMobile } from '@/hooks/use-mobile';
import { setUiLocaleAction } from '@/i18n/actions';
import { type UiLocale, uiLocales } from '@/i18n/config';
import { useRouter } from '@/i18n/navigation';
import { billingHref } from '@/lib/billing/productAccess';
import type { SidebarBillingView } from '@/lib/billing/sidebarBilling';
import { openTopUp } from '@/lib/billing/topUp';
import type { ChangelogEntry } from '@/lib/changelog/schema';
import { setLiveLocaleAction } from '@/lib/live/liveLocale.actions';
import { cn } from '@/lib/utils';
import { BillingPreview, billingAccessibleName, sidebarOpensTopUp } from './SidebarBillingWidget';

// The agency sheet pulls in the portfolio, the call tools and the benchmarks: a chunk of its own,
// loaded on the first open, never on every page's first load.
const AgencySheet = lazy(() =>
  import('@/components/live/agency/AgencyToolsButton').then((loaded) => ({
    default: loaded.AgencySheet,
  })),
);

/** Each language in its own name, as a reader looks for it. */
export const LANGUAGE_NAMES: Record<UiLocale, string> = {
  es: 'Español',
  en: 'English',
  'pt-BR': 'Português (Brasil)',
};

export type ProfileMenuViewProps = {
  trigger: ReactElement;
  name: string;
  newsUnread: boolean;
  locale: UiLocale;
  onLocale: (locale: UiLocale) => void;
  languagePending?: boolean;
  onNews: () => void;
  /** Absent: no Agencia (a brand without Live). */
  onAgency?: () => void;
  /** The plan and credits (null while billing is not live): "Plan y créditos ›" shows them. */
  billing: SidebarBillingView | null;
  /** Set when Top up opens here (an owner, a low meter); otherwise Billing is the way. */
  onTopUp?: () => void;
  onBilling: () => void;
  /** Absent: no Vista (a brand without Live). Live's Ejecutar follows the chosen view. */
  audience?: Audience;
  onAudience?: (audience: Audience) => void;
  onSignOut: () => void;
  signingOut?: boolean;
  /** The theme in use, and the switch to the other one. */
  appearance: 'light' | 'dark';
  onToggleTheme: () => void;
  /** Draw it open (the dev harness's picture of it). */
  defaultOpen?: boolean;
};

/** The menu itself, drawn from what it shows; ProfileMenu wires it to the app. */
export function ProfileMenuView({
  trigger,
  name,
  newsUnread,
  locale,
  onLocale,
  languagePending,
  onNews,
  onAgency,
  billing,
  onTopUp,
  onBilling,
  audience = 'agency',
  onAudience,
  onSignOut,
  signingOut,
  appearance,
  onToggleTheme,
  defaultOpen,
}: ProfileMenuViewProps) {
  const t = useTranslations('navigation');
  const phone = useIsMobile();
  return (
    <TopbarMenu {...(defaultOpen ? { defaultOpen } : {})}>
      <TopbarMenuTrigger render={trigger} />
      <TopbarMenuContent
        // Beside the sidebar where it is a column; on a phone the sidebar is a narrow drawer with
        // the avatar at its foot, so the menu opens above it, inside the drawer, on screen.
        side={phone ? 'top' : 'right'}
        align={phone ? 'start' : 'end'}
        sideOffset={phone ? 6 : 13}
        className="w-[234px]"
        data-testid="profile-menu"
      >
        <div className={cn(TOPBAR_MENU_ITEM, 'font-semibold')} data-testid="profile-menu-name">
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {/* The light/dark switch rides on the name row, so the menu keeps the mockup's rows. */}
          <TopbarMenuPrimitiveItem
            closeOnClick={false}
            onClick={onToggleTheme}
            aria-label={
              appearance === 'dark'
                ? t('switch_to_light_mode_c22ea81')
                : t('switch_to_dark_mode_82de2f8')
            }
            title={
              appearance === 'dark'
                ? t('switch_to_light_mode_c22ea81')
                : t('switch_to_dark_mode_82de2f8')
            }
            className="-my-[4.625px] -mr-[6px] grid size-[28px] shrink-0 cursor-pointer place-items-center rounded-[7px] font-normal text-[var(--live-chrome-ink-muted)] outline-none data-[highlighted]:bg-[var(--live-chrome-accent-soft)] data-[highlighted]:text-[var(--live-chrome-ink)] max-sm:size-[44px] pointer-coarse:size-[44px] [&_svg]:size-[16px] [&_svg]:stroke-[1.75]"
            data-testid="profile-theme-toggle"
          >
            {appearance === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </TopbarMenuPrimitiveItem>
        </div>
        <TopbarMenuSeparator />
        <TopbarMenuItem
          icon={<Sparkles />}
          news={newsUnread}
          trail={
            newsUnread ? (
              <span
                className="inline-block size-[7px] rounded-full bg-[var(--live-chrome-accent)]"
                aria-label={t('profile_whats_new_unread')}
                role="img"
              />
            ) : undefined
          }
          onClick={onNews}
          data-testid="profile-whats-new"
        >
          {t('profile_whats_new')}
        </TopbarMenuItem>
        <TopbarSubmenu>
          <TopbarSubmenuTrigger
            icon={<Languages />}
            trail={LANGUAGE_NAMES[locale]}
            data-testid="profile-language"
          >
            {t('profile_language')}
          </TopbarSubmenuTrigger>
          <TopbarSubmenuContent className="w-[200px]" aria-busy={languagePending}>
            <TopbarMenuRadioGroup
              value={locale}
              onValueChange={(value) => onLocale(value as UiLocale)}
            >
              {uiLocales.map((option) => (
                <TopbarMenuRadioItem
                  key={option}
                  value={option}
                  lang={option}
                  data-testid={`profile-language-${option}`}
                >
                  {LANGUAGE_NAMES[option]}
                </TopbarMenuRadioItem>
              ))}
            </TopbarMenuRadioGroup>
          </TopbarSubmenuContent>
        </TopbarSubmenu>
        {onAgency ? (
          <TopbarMenuItem icon={<Building2 />} onClick={onAgency} data-testid="profile-agency">
            {t('profile_agency')}
          </TopbarMenuItem>
        ) : null}
        {billing ? (
          // The breakdown the rail's credits widget used to preview, one step in; its row names
          // the plan and credits for assistive tech as the widget did.
          <TopbarSubmenu>
            <TopbarSubmenuTrigger
              icon={<CreditCard />}
              aria-label={billingAccessibleName(billing, t)}
              data-testid="profile-billing"
              data-kind={billing.kind}
              data-low={billing.kind === 'metered' && billing.low ? 'true' : undefined}
            >
              {t('profile_billing')}
            </TopbarSubmenuTrigger>
            <TopbarSubmenuContent className="w-[288px] p-0" data-testid="profile-billing-card">
              <BillingPreview view={billing} topUp={Boolean(onTopUp)} />
              <div className="flex flex-col gap-px border-t border-[var(--live-chrome-line)] p-[6px]">
                {onTopUp ? (
                  <TopbarMenuItem onClick={onTopUp} data-testid="profile-billing-top-up">
                    {t('profile_billing_top_up')}
                  </TopbarMenuItem>
                ) : null}
                <TopbarMenuItem onClick={onBilling} data-testid="profile-billing-open">
                  {t('billingOpen')}
                </TopbarMenuItem>
              </div>
            </TopbarSubmenuContent>
          </TopbarSubmenu>
        ) : (
          <TopbarMenuItem icon={<CreditCard />} onClick={onBilling} data-testid="profile-billing">
            {t('profile_billing')}
          </TopbarMenuItem>
        )}
        {onAudience ? (
          <TopbarSubmenu>
            <TopbarSubmenuTrigger
              icon={<Eye />}
              trail={t(audience === 'client' ? 'profile_view_client' : 'profile_view_agency')}
              data-testid="profile-view"
            >
              {t('profile_view')}
            </TopbarSubmenuTrigger>
            <TopbarSubmenuContent className="w-[200px]">
              <TopbarMenuRadioGroup
                value={audience}
                onValueChange={(value) => onAudience(value === 'client' ? 'client' : 'agency')}
              >
                <TopbarMenuRadioItem value="agency" data-testid="profile-view-agency">
                  {t('profile_view_agency')}
                </TopbarMenuRadioItem>
                <TopbarMenuRadioItem value="client" data-testid="profile-view-client">
                  {t('profile_view_client')}
                </TopbarMenuRadioItem>
              </TopbarMenuRadioGroup>
            </TopbarSubmenuContent>
          </TopbarSubmenu>
        ) : null}
        <TopbarMenuSeparator />
        <TopbarMenuItem
          icon={<LogOut />}
          onClick={onSignOut}
          disabled={signingOut}
          data-testid="profile-sign-out"
        >
          {signingOut ? t('signing_out_0436231') : t('profile_sign_out')}
        </TopbarMenuItem>
      </TopbarMenuContent>
    </TopbarMenu>
  );
}

export function ProfileMenu({
  renderTrigger,
  name,
  brandId,
  hasLive,
  billing,
  owner,
  changelogEntries,
  onSignOut,
  signingOut,
}: {
  /** The avatar, told whether Novedades has something new (it draws a dot then). */
  renderTrigger: (newsUnread: boolean) => ReactElement;
  name: string;
  brandId: string;
  hasLive: boolean;
  billing: SidebarBillingView | null;
  /** The reader owns the brand: a low meter's Top up opens here. */
  owner: boolean;
  changelogEntries: ChangelogEntry[];
  onSignOut: () => void;
  signingOut?: boolean;
}) {
  const tCommon = useTranslations('common');
  const current = useLocale();
  const locale: UiLocale = (uiLocales as readonly string[]).includes(current)
    ? (current as UiLocale)
    : 'en';
  const router = useRouter();
  const { appearance, toggle } = useTheme();
  const [pending, startTransition] = useTransition();
  const { entries, unreadCount, lastSeenId, markAllSeen } = useChangelog(changelogEntries);
  const [newsOpen, setNewsOpen] = useState(false);
  const [newsSnapshot, setNewsSnapshot] = useState<string | null>(null);
  const [agencyOpen, setAgencyOpen] = useState(false);
  const [agencyMounted, setAgencyMounted] = useState(false);
  const [agencyTab, setAgencyTab] = useState('brands');
  const [audience, setAudience] = useState<Audience>('agency');
  useEffect(() => {
    if (!hasLive) return;
    setAudience(readAudience());
    return subscribeAudience(setAudience);
  }, [hasLive]);

  const chooseLocale = (next: UiLocale) => {
    if (next === locale || pending) return;
    startTransition(async () => {
      // Live keeps its own choice too, so Live and the rest of the app always agree.
      const result =
        next === 'es' || next === 'en'
          ? await setLiveLocaleAction(next)
          : await setUiLocaleAction(next, 'account');
      if (result.success) router.refresh();
    });
  };

  return (
    <>
      <ProfileMenuView
        trigger={renderTrigger(unreadCount > 0)}
        name={name}
        newsUnread={unreadCount > 0}
        locale={locale}
        onLocale={chooseLocale}
        languagePending={pending}
        onNews={() => {
          setNewsSnapshot(lastSeenId);
          markAllSeen();
          setNewsOpen(true);
        }}
        {...(hasLive
          ? {
              onAgency: () => {
                setAgencyMounted(true);
                setAgencyOpen(true);
              },
              audience,
              onAudience: writeAudience,
            }
          : {})}
        billing={billing}
        {...(billing && sidebarOpensTopUp(billing, owner)
          ? { onTopUp: () => openTopUp('sidebar', () => router.push(billing.href)) }
          : {})}
        onBilling={() => router.push(billing?.href ?? billingHref())}
        onSignOut={onSignOut}
        appearance={appearance === 'dark' ? 'dark' : 'light'}
        onToggleTheme={toggle}
        {...(signingOut === undefined ? {} : { signingOut })}
      />
      <Dialog open={newsOpen} onOpenChange={setNewsOpen}>
        <DialogContent className="sm:max-w-md" data-testid="profile-whats-new-dialog">
          <DialogHeader>
            <DialogTitle>{tCommon('m_a2efe20277')}</DialogTitle>
            <DialogDescription className="sr-only">{tCommon('m_a2efe20277')}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60dvh] overflow-y-auto">
            <WhatsNewPanel entries={entries} snapshotLastSeenId={newsSnapshot} />
          </div>
        </DialogContent>
      </Dialog>
      {hasLive && brandId && agencyMounted ? (
        <Suspense fallback={null}>
          <AgencySheet
            brandId={brandId}
            open={agencyOpen}
            onOpenChange={setAgencyOpen}
            tab={agencyTab}
            onTab={setAgencyTab}
            onOpenCanvas={(canvasId) => {
              setAgencyOpen(false);
              router.push(`/dashboard?${new URLSearchParams({ canvas: canvasId })}`);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
