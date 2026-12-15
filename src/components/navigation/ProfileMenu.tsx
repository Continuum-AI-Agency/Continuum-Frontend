'use client';

// The profile menu on the avatar at the bottom of the rail (owner-approved mockup, 2026-12-14):
// who is signed in, then Novedades (a dot while something is new), Idioma (the whole app's
// language, Live's included), Agencia (the agency sheet, for a brand with Live), Plan y créditos
// (Billing, with the credits left), and Salir. Novedades, the language and Agencia used to sit in
// the top bars; the credits widget used to sit in the rail.

import { Building2, CreditCard, Languages, LogOut, Sparkles } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, type ReactElement, Suspense, useState, useTransition } from 'react';
import { useChangelog } from '@/components/changelog/useChangelog';
import { WhatsNewPanel } from '@/components/changelog/WhatsNewPanel';
import {
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuItem,
  TopbarMenuRadioGroup,
  TopbarMenuRadioItem,
  TopbarMenuSeparator,
  TopbarMenuTrigger,
  TopbarSubmenu,
  TopbarSubmenuContent,
  TopbarSubmenuTrigger,
} from '@/components/live/header/TopbarMenu';
import { TOPBAR_MENU_ITEM } from '@/components/live/header/topbarStyles';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { setUiLocaleAction } from '@/i18n/actions';
import { type UiLocale, uiLocales } from '@/i18n/config';
import { useRouter } from '@/i18n/navigation';
import { formatCredits } from '@/lib/billing/billingViewModel';
import { billingHref } from '@/lib/billing/productAccess';
import type { SidebarBillingView } from '@/lib/billing/sidebarBilling';
import type { ChangelogEntry } from '@/lib/changelog/schema';
import { setLiveLocaleAction } from '@/lib/live/liveLocale.actions';
import { cn } from '@/lib/utils';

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
  /** The credits left, beside "Plan y créditos" (metered brands). */
  credits?: string | null;
  onBilling: () => void;
  onSignOut: () => void;
  signingOut?: boolean;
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
  credits,
  onBilling,
  onSignOut,
  signingOut,
  defaultOpen,
}: ProfileMenuViewProps) {
  const t = useTranslations('navigation');
  return (
    <TopbarMenu {...(defaultOpen ? { defaultOpen } : {})}>
      <TopbarMenuTrigger render={trigger} />
      <TopbarMenuContent
        side="right"
        align="end"
        sideOffset={13}
        className="w-[234px]"
        data-testid="profile-menu"
      >
        <div className={cn(TOPBAR_MENU_ITEM, 'font-semibold')} data-testid="profile-menu-name">
          <span className="min-w-0 flex-1 truncate">{name}</span>
        </div>
        <TopbarMenuSeparator />
        <TopbarMenuItem
          icon={<Sparkles />}
          news={newsUnread}
          trail={
            newsUnread ? (
              <span
                className="inline-block size-[7px] rounded-full bg-[var(--topbar-violet)]"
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
        <TopbarMenuItem
          icon={<CreditCard />}
          trail={credits ?? undefined}
          onClick={onBilling}
          data-testid="profile-billing"
        >
          {t('profile_billing')}
        </TopbarMenuItem>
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
  const [pending, startTransition] = useTransition();
  const { entries, unreadCount, lastSeenId, markAllSeen } = useChangelog(changelogEntries);
  const [newsOpen, setNewsOpen] = useState(false);
  const [newsSnapshot, setNewsSnapshot] = useState<string | null>(null);
  const [agencyOpen, setAgencyOpen] = useState(false);
  const [agencyMounted, setAgencyMounted] = useState(false);
  const [agencyTab, setAgencyTab] = useState('brands');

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
            }
          : {})}
        credits={
          billing?.kind === 'metered' ? formatCredits(billing.remainingCredits, current) : null
        }
        onBilling={() => router.push(billing?.href ?? billingHref())}
        onSignOut={onSignOut}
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
