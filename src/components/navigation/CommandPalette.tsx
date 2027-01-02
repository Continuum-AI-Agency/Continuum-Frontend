'use client';

import { motion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import React from 'react';
import { z } from 'zod';
import { Building2, House, type IconComponent, Moon, Spinner, Sun } from '@/components/icons';
import { liveSheetHref, requestLiveSheet } from '@/components/live/tools/events';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import {
  ACCOUNT_SECTIONS,
  BRAND_SECTIONS,
  settingsHref,
} from '@/components/settings/shell/sections';
import { useTheme } from '@/components/theme-provider';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import { usePathname, useRouter } from '@/i18n/navigation';
import {
  type AutomationDeploymentEnvironment,
  canAccessAutomations,
} from '@/lib/automations/access';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import { useBrandLogos } from '@/lib/brands/useBrandLogos.client';
import {
  CLASSIC_HOME_HREF,
  classicHomeLastDayLabel,
  classicHomeOffered,
} from '@/lib/live/classicHome';
import { getLocalStorageJSON, setLocalStorageJSON } from '@/lib/storage';
import { brandStorageKeyRecentPages, migrateLegacyRecentPages } from '@/lib/storage-keys';
import { useCommandPalette } from './CommandPaletteProvider';
import { runAfterForgeExit } from './guardedNavigation';
import { buildMenuModel } from './menu/menuModel';
import { useToolAccess } from './toolAccess';
import { useNavigation } from './useNavigation';

const recentPagesSchema = z.array(
  z.object({
    href: z.string().min(1),
    label: z.string().min(1),
  }),
);
type RecentPage = z.infer<typeof recentPagesSchema>[number];

const MAX_RECENT = 5;

function readRecent(brandId: string): RecentPage[] {
  if (!brandId) return [];
  migrateLegacyRecentPages(brandId);
  return getLocalStorageJSON(brandStorageKeyRecentPages(brandId), [], recentPagesSchema);
}

function saveRecent(brandId: string, pages: RecentPage[]) {
  if (!brandId) return;
  setLocalStorageJSON(brandStorageKeyRecentPages(brandId), pages);
}

export function CommandPalette({
  automationEnvironment = 'development',
}: {
  automationEnvironment?: AutomationDeploymentEnvironment;
}) {
  const uiText = useTranslations('navigation');
  const locale = useLocale();
  const settingsText = useTranslations('settings');
  const navigation = useNavigation();
  const { footer: APP_NAVIGATION_FOOTER } = navigation;
  const { open, setOpen } = useCommandPalette();
  const router = useRouter();
  const pathname = usePathname();
  const { appearance, toggle } = useTheme();
  const { user, brandSummaries, activeBrandId, selectBrand, isSwitching, switchingToBrandId } =
    useActiveBrandContext();
  const listedBrands = useBrandLogos(brandSummaries, open);
  const isAdmin = isAdminUser(user);
  const hasAutomationAccess = canAccessAutomations({
    isAdmin,
    environment: automationEnvironment,
  });
  // The menu's own entries (Live, Chat, then every tool the brand's plan includes), from the shared
  // catalog, so the palette never offers a page the menu hides.
  const toolAccess = useToolAccess();
  const menu = buildMenuModel({
    t: (key, values) => uiText(key as Parameters<typeof uiText>[0], values),
    access: { ...toolAccess, automations: hasAutomationAccess },
    pathname: pathname ?? '',
    params: { get: () => null },
    rendersReady: 0,
    isAdmin,
  });
  // «Inicio anterior» (owner M11 a): not in the menu, one ⌘K entry away through 7 Feb for a brand
  // whose home is Live. A brand without Live already lands on the old Inicio.
  const classicHome = toolAccess.hasLive && classicHomeOffered(new Date());
  const navigationItems: {
    id: string;
    label: string;
    icon: IconComponent;
    href: string | null;
    note?: string;
  }[] = [
    { id: 'home', label: menu.home.label, icon: menu.home.icon, href: menu.home.href },
    ...(classicHome
      ? [
          {
            id: 'classicHome',
            label: uiText('navClassicHome'),
            icon: House,
            href: CLASSIC_HOME_HREF,
            note: uiText('navClassicHomeUntil', { date: classicHomeLastDayLabel(locale) }),
          },
        ]
      : []),
    { id: 'chat', label: menu.chat.label, icon: menu.chat.icon, href: menu.chat.href },
    // Every tool once (a tool two sections list, Optimizador, is one entry), Metas included: it sits
    // in no section of the menu (navigation v2), so ⌘K and Ahora's index are where it is found.
    ...menu.tools
      .filter((row) => !row.soon)
      .map((row) => ({ id: row.id, label: row.label, icon: row.icon, href: row.href })),
  ];

  // Page-specific suggestions, resolved from the current route (static map, no
  // backend). Teaches the user what is worth doing from where they already are.
  const suggestions = navigation.getSuggestions(pathname ?? '');

  const [recentPages, setRecentPages] = React.useState<RecentPage[]>([]);

  // Load recent pages when palette opens (or brand changes)
  React.useEffect(() => {
    if (open) setRecentPages(readRecent(activeBrandId));
  }, [open, activeBrandId]);

  function run(fn: () => void, recent?: RecentPage) {
    setOpen(false);
    if (recent) {
      const updated = [recent, ...recentPages.filter((p) => p.href !== recent.href)].slice(
        0,
        MAX_RECENT,
      );
      setRecentPages(updated);
      saveRecent(activeBrandId, updated);
    }
    fn();
  }

  function leave(fn: () => void, recent?: RecentPage) {
    // Release the palette focus trap before the draft's save/retry decision opens.
    setOpen(false);
    runAfterForgeExit(() => run(fn, recent));
  }

  const footerItems = APP_NAVIGATION_FOOTER.filter((item) => !item.adminOnly || isAdmin);
  // Every Settings section is a command, so "members" or "slack" goes straight to its page.
  const settingsSections = activeBrandId
    ? [...BRAND_SECTIONS, ...ACCOUNT_SECTIONS]
    : ACCOUNT_SECTIONS;
  const visibleRecentPages = recentPages.filter(
    (page) =>
      (hasAutomationAccess || !page.href.startsWith('/automations')) &&
      (classicHome || !page.href.startsWith(CLASSIC_HOME_HREF)),
  );
  const visibleSuggestions = suggestions.filter(
    (suggestion) => hasAutomationAccess || !suggestion.href.startsWith('/automations'),
  );
  const switchableBrands = listedBrands.filter((b) => b.id !== activeBrandId && !b.isPending);

  return (
    <CommandDialog open={open} onOpenChange={setOpen} showCloseButton={false}>
      <CommandInput placeholder={uiText('go_to_search_or_run_45d3111')} />
      <CommandList>
        <motion.div
          key={open ? 'open' : 'closed'}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          <CommandEmpty>{uiText('no_results_found_7ecdbfe')}</CommandEmpty>

          {visibleRecentPages.length > 0 && (
            <>
              <CommandGroup heading={uiText('recent_690dbe9')}>
                {visibleRecentPages.map((page) => (
                  <CommandItem
                    key={page.href}
                    value={`recent ${navigation.labelForHref(page.href, page.label)} ${page.href}`}
                    onSelect={() => leave(() => router.push(page.href))}
                  >
                    <span className="text-muted-foreground font-mono text-xs">↩</span>
                    {navigation.labelForHref(page.href, page.label)}
                  </CommandItem>
                ))}
              </CommandGroup>
              <CommandSeparator />
            </>
          )}

          {visibleSuggestions.length > 0 && (
            <>
              <CommandGroup heading={uiText('suggested_for_this_page_c75e001')}>
                {visibleSuggestions.map((suggestion) => {
                  const Icon = suggestion.icon;
                  return (
                    <CommandItem
                      key={suggestion.href}
                      value={`suggested ${suggestion.label}`}
                      onSelect={() =>
                        leave(() => router.push(suggestion.href), {
                          href: suggestion.href,
                          label: suggestion.label,
                        })
                      }
                    >
                      <Icon />
                      {suggestion.label}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              <CommandSeparator />
            </>
          )}

          <CommandGroup heading={uiText('navigation_3db65f8')}>
            {navigationItems.map((item) => {
              const Icon = item.icon;
              const href = item.href;
              return (
                <CommandItem
                  key={item.id}
                  value={item.label}
                  onSelect={() =>
                    href
                      ? leave(() => router.push(href), { href, label: item.label })
                      : // Escucha is a Live sheet: opened in place on Live, or on arrival there.
                        leave(() => {
                          if (!requestLiveSheet('listening'))
                            router.push(liveSheetHref('listening'));
                        })
                  }
                >
                  <Icon />
                  {item.label}
                  {item.note ? (
                    <CommandShortcut className="tracking-normal">{item.note}</CommandShortcut>
                  ) : null}
                </CommandItem>
              );
            })}
          </CommandGroup>

          {switchableBrands.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={uiText('switch_brand_acf96db')}>
                {switchableBrands.map((brand) => {
                  const isPending = isSwitching && switchingToBrandId === brand.id;
                  return (
                    <CommandItem
                      key={brand.id}
                      value={`switch brand ${brand.name}`}
                      onSelect={() => leave(() => void selectBrand(brand.id))}
                      disabled={isSwitching}
                    >
                      {brand.logoUrl ? (
                        <img
                          src={brand.logoUrl}
                          alt=""
                          className="h-4 w-4 rounded-sm object-cover"
                        />
                      ) : (
                        <Building2 />
                      )}
                      {brand.name}
                      {isPending && (
                        <CommandShortcut>
                          <Spinner className="h-3 w-3 animate-spin" />
                        </CommandShortcut>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </>
          )}

          <CommandSeparator />

          <CommandGroup heading={uiText('settings_74a883a')}>
            {footerItems.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.href}
                  value={item.label}
                  onSelect={() =>
                    leave(() => router.push(item.href), { href: item.href, label: item.label })
                  }
                >
                  <Icon />
                  {item.label}
                </CommandItem>
              );
            })}
            {settingsSections.map((section) => {
              const Icon = section.icon;
              const label = settingsText(section.labelKey);
              const href = settingsHref(section.key);
              return (
                <CommandItem
                  key={section.key}
                  value={`settings ${label} ${section.keywords.join(' ')}`}
                  onSelect={() => leave(() => router.push(href), { href, label })}
                >
                  <Icon />
                  {label}
                </CommandItem>
              );
            })}
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading={uiText('actions_ff8059d')}>
            <CommandItem
              value={`toggle theme ${appearance === 'dark' ? 'light' : 'dark'} mode appearance`}
              onSelect={() => run(toggle)}
            >
              {appearance === 'dark' ? <Sun /> : <Moon />}
              {appearance === 'dark'
                ? uiText('switch_to_light_mode_c22ea81')
                : uiText('switch_to_dark_mode_82de2f8')}
              <CommandShortcut>{uiText('theme_efb52e7')}</CommandShortcut>
            </CommandItem>
          </CommandGroup>
        </motion.div>
      </CommandList>
    </CommandDialog>
  );
}
