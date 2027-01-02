'use client';

import { useTranslations } from 'next-intl';
import * as React from 'react';
import { createBrandProfileAction } from '@/app/[locale]/(post-auth)/settings/actions';
import {
  ChevronDown,
  ChevronsUpDown,
  Layers2,
  Plus,
  Spinner,
  TriangleAlert,
} from '@/components/icons';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { useSwitchBrand } from '@/hooks/useSwitchBrand';
import { getBrandMenuLabels } from '@/lib/brands/brand-switcher-utils';
import { useBrandLogos } from '@/lib/brands/useBrandLogos.client';
import { cn } from '@/lib/utils';
import { TOPBAR_FOCUS, TOPBAR_ICONS } from '../live/header/topbarStyles';

/** Two letters for a brand without a logo ("Marca demo" → "MD"). */
export function brandMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1 ? `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}` : name.slice(0, 2);
  return letters.toUpperCase();
}

/**
 * The active brand and the list to switch to. `sidebar` is the rail's row; `bar` is the top bar's
 * compact switcher (owner-approved mockup, 2026-12-14): a 22px logo, the name cut with an
 * ellipsis, and a chevron.
 */
/**
 * The bar's brand name: the part before a tagline ("Marca Uno – La manera de…" → "Marca Uno"). The
 * full name stays in the trigger's title and in the brand menu.
 */
export function shortBrandName(name: string): string {
  const short = name.split(/\s[–—|-]\s/)[0]?.trim();
  return short ? short : name;
}

export function BrandSwitcher({ variant = 'sidebar' }: { variant?: 'sidebar' | 'bar' } = {}) {
  const uiText = useTranslations('navigation');
  const { isMobile } = useSidebar();
  const { activeBrandId, brandSummaries, isSwitching } = useActiveBrandContext();
  const switchBrand = useSwitchBrand();
  const [isCreating, startCreate] = React.useTransition();
  const [menuOpen, setMenuOpen] = React.useState(false);

  const listedBrands = useBrandLogos(brandSummaries, menuOpen);

  const brands = React.useMemo(() => {
    const labels = getBrandMenuLabels(listedBrands);
    return listedBrands.map((brand, index) => ({
      name: labels[index],
      logo: brand.logoUrl || Layers2,
      id: brand.id,
      completed: brand.completed,
      isPending: brand.isPending,
    }));
  }, [listedBrands]);

  // No arbitrary fallback: if the server-confirmed activeBrandId is not in
  // the summaries (stale cache, deleted brand, refresh race), render nothing
  // rather than flashing some other brand as if it were selected.
  const activeTeam = brands.find((b) => b.id === activeBrandId);

  if (!activeTeam) {
    return null;
  }

  const handleBrandSelect = (brandId: string) => {
    setMenuOpen(false);
    void switchBrand(brandId);
  };

  const TeamLogo = activeTeam.logo;

  // Popover, not DropdownMenu: a menu popup runs its own typeahead and swallows every character
  // key before cmdk's CommandInput sees it, so brand search never filters. This is the Popover +
  // Command pairing every other combobox in the app uses.
  const menu = (
    <Popover open={menuOpen} onOpenChange={setMenuOpen}>
      {variant === 'bar' ? (
        <PopoverTrigger
          aria-label={`${uiText('switch_brand_9ddd1f2')}: ${activeTeam.name}`}
          title={activeTeam.name}
          className={cn(
            'flex max-w-[220px] min-w-0 shrink-0 cursor-pointer items-center gap-[7px] self-center rounded-[8px] py-[4px] pr-[8px] pl-[4px] text-[12.5px] leading-[1.5] font-semibold text-[var(--live-chrome-ink)] transition-colors hover:bg-[color-mix(in_srgb,var(--live-chrome-ink)_5%,transparent)] data-[popup-open]:bg-[color-mix(in_srgb,var(--live-chrome-ink)_5%,transparent)] max-sm:min-h-[44px] max-sm:min-w-[44px] max-sm:justify-center max-sm:px-[11px] pointer-coarse:min-h-[44px]',
            TOPBAR_FOCUS,
            TOPBAR_ICONS,
          )}
          data-testid="brand-switcher-bar"
        >
          <span className="grid size-[22px] shrink-0 place-items-center overflow-hidden rounded-[6px] bg-[var(--live-chrome-accent)] text-[9.5px] font-bold text-[var(--live-chrome-on-accent)]">
            {typeof TeamLogo === 'string' ? (
              // biome-ignore lint/performance/noImgElement: a 22px brand logo from storage, as the rail's Avatar draws it
              <img src={TeamLogo} alt="" className="size-full object-cover" />
            ) : (
              brandMonogram(activeTeam.name)
            )}
          </span>
          <span className="min-w-0 truncate max-sm:hidden">{shortBrandName(activeTeam.name)}</span>
          {isSwitching ? (
            <Spinner className="animate-spin text-[var(--live-chrome-accent)]" aria-hidden="true" />
          ) : (
            <ChevronDown
              className="text-[var(--live-chrome-ink-muted)] max-sm:hidden"
              aria-hidden="true"
            />
          )}
        </PopoverTrigger>
      ) : (
        <PopoverTrigger
          render={
            <SidebarMenuButton
              size="lg"
              aria-label={uiText('switch_brand_9ddd1f2')}
              // px-0.5 centres the 32px logo on the rail's icon column (x 21.7).
              className="btn-fill [--btn-fill:var(--sidebar-hover-bg)] px-0.5 text-[var(--sidebar-foreground)] data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground overflow-hidden">
                {typeof TeamLogo === 'string' ? (
                  <Avatar className="size-8 rounded-lg">
                    <AvatarImage src={TeamLogo} alt={activeTeam.name} className="object-cover" />
                    <AvatarFallback className="rounded-lg">
                      {activeTeam.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                ) : (
                  <TeamLogo className="size-4" />
                )}
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:invisible">
                <span className="truncate text-[0.78rem] font-medium tracking-[0.01em]">
                  {activeTeam.name}
                </span>
              </div>
              {isSwitching ? (
                <Spinner className="ml-auto h-4 w-4 animate-spin text-[var(--ring)] group-data-[collapsible=icon]:invisible" />
              ) : (
                <ChevronsUpDown className="ml-auto text-[color-mix(in_srgb,var(--sidebar-foreground)_64%,transparent)] group-data-[collapsible=icon]:invisible" />
              )}
            </SidebarMenuButton>
          }
        />
      )}
      <PopoverContent
        className="min-w-56 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--popover)] text-[var(--popover-foreground)] p-0"
        align="start"
        side={variant === 'bar' || isMobile ? 'bottom' : 'right'}
        sideOffset={4}
      >
        <Command className="bg-transparent text-[var(--popover-foreground)]">
          <CommandInput
            placeholder={uiText('search_brands_70253c8')}
            className="h-9 text-[var(--popover-foreground)] placeholder:text-[color-mix(in_srgb,var(--popover-foreground)_56%,transparent)]"
          />
          <CommandList>
            <CommandEmpty>{uiText('no_brands_found_d6f5a79')}</CommandEmpty>
            <CommandGroup heading={uiText('brands_ec26be2')}>
              {menuOpen &&
                brands.map((brand) => (
                  <CommandItem
                    key={brand.id}
                    // An invite is not membership: the RLS check on
                    // user_brand_preferences rejects a pending brand, so selecting one
                    // could only ever produce a "Switch failed" toast.
                    disabled={brand.isPending}
                    onSelect={() => handleBrandSelect(brand.id)}
                    className="gap-2 p-2 text-[var(--popover-foreground)] data-[selected=true]:bg-[color-mix(in_srgb,var(--ring)_12%,transparent)] data-[selected=true]:text-[var(--popover-foreground)]"
                  >
                    <div className="flex size-6 items-center justify-center rounded-sm border overflow-hidden">
                      {typeof brand.logo === 'string' ? (
                        <Avatar className="size-6 rounded-sm">
                          <AvatarImage src={brand.logo} alt={brand.name} className="object-cover" />
                          <AvatarFallback className="text-2xs">
                            {brand.name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                      ) : (
                        <brand.logo className="size-4 shrink-0" />
                      )}
                    </div>
                    <span className="flex-1 truncate text-[0.8rem]">{brand.name}</span>
                    {!brand.completed && (
                      <TriangleAlert
                        className="size-3.5 shrink-0 text-amber-500"
                        aria-label={uiText('onboarding_incomplete_41e5f9a')}
                      />
                    )}
                    {brand.isPending && (
                      <span className="text-2xs bg-amber-500/20 text-amber-500 px-1.5 py-0.5 rounded uppercase font-bold tracking-wider">
                        {uiText('pending_331551b')}
                      </span>
                    )}
                  </CommandItem>
                ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup>
              <CommandItem
                disabled={isCreating}
                onSelect={() => {
                  startCreate(async () => {
                    await createBrandProfileAction();
                    setMenuOpen(false);
                  });
                }}
                className="gap-2 p-2 text-[var(--popover-foreground)] data-[selected=true]:bg-[color-mix(in_srgb,var(--ring)_12%,transparent)] data-[selected=true]:text-[var(--popover-foreground)]"
              >
                <div className="flex size-6 items-center justify-center rounded-md border bg-background">
                  <Plus className="size-4" />
                </div>
                <div className="font-medium text-[color-mix(in_srgb,var(--popover-foreground)_70%,transparent)]">
                  {uiText('add_brand_55f389a')}
                </div>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
  if (variant === 'bar') return menu;
  return (
    <SidebarMenu>
      <SidebarMenuItem>{menu}</SidebarMenuItem>
    </SidebarMenu>
  );
}
