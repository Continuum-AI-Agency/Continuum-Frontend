'use client';

import { useTranslations } from 'next-intl';
import React from 'react';
import { BrandAvatar } from '@/components/brand/BrandAvatar';
import { ChevronsUpDown, Spinner, TriangleAlert } from '@/components/icons';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useSwitchBrand } from '@/hooks/useSwitchBrand';
import { getBrandMenuItemLabel } from '@/lib/brands/brand-switcher-utils';
import { useBrandLogos } from '@/lib/brands/useBrandLogos.client';
import { cn } from '@/lib/utils';

/**
 * `currentBrandName` labels the brand being onboarded when the brand list does not carry it yet:
 * the list is read before onboarding state is ensured, so a just-created brand can be missing.
 */
export function OnboardingBrandSwitcher({ currentBrandName }: { currentBrandName?: string }) {
  const tUi = useTranslations('onboarding');

  const { activeBrandId, brandSummaries, isSwitching, switchingToBrandId } =
    useActiveBrandContext();
  const switchBrand = useSwitchBrand();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const listedBrands = useBrandLogos(brandSummaries, menuOpen);

  // Shown whenever there is another brand to go to — the one being onboarded need not be listed.
  if (!brandSummaries.some((b) => b.id !== activeBrandId)) return null;

  const activeBrand = listedBrands.find((b) => b.id === activeBrandId);
  const activeBrandLabel = activeBrand
    ? getBrandMenuItemLabel(activeBrand)
    : currentBrandName?.trim() || tUi('m_26a9920e43');

  return (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            disabled={isSwitching}
            className="flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-white px-3 py-1.5 text-sm font-medium text-[var(--sidebar-foreground)] shadow-sm transition-colors hover:bg-[color-mix(in_srgb,var(--ring)_8%,transparent)] disabled:opacity-60 dark:bg-card"
          >
            {isSwitching ? (
              <Spinner className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : activeBrand ? (
              <BrandAvatar
                name={activeBrandLabel}
                logoUrl={activeBrand.logoUrl ?? null}
                size="sm"
                className="size-4"
              />
            ) : null}
            <span className="max-w-[120px] truncate">{activeBrandLabel}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 text-[color-mix(in_srgb,var(--sidebar-foreground)_60%,transparent)]" />
          </button>
        }
      />

      <DropdownMenuContent
        align="end"
        className="min-w-[220px] border"
        style={{
          backgroundColor: 'var(--popover)',
          color: 'var(--popover-foreground)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="px-2 pt-1 pb-0">
          <span className="text-xs font-semibold uppercase tracking-wider text-[color-mix(in_srgb,var(--popover-foreground)_52%,transparent)]">
            {tUi('m_26a9920e43')}
          </span>
        </div>

        <ScrollArea className="max-h-[200px]">
          {listedBrands.map((brand) => {
            const isActiveRow = brand.id === activeBrandId;
            const isRowSwitching = switchingToBrandId === brand.id;
            const label = getBrandMenuItemLabel(brand);

            return (
              <DropdownMenuItem
                key={brand.id}
                disabled={isSwitching}
                onSelect={(event) => {
                  if (isActiveRow) {
                    event.preventDefault();
                    return;
                  }
                  setMenuOpen(false);
                  void switchBrand(brand.id);
                }}
                className="flex items-center justify-between gap-2 text-[var(--popover-foreground)] data-[highlighted]:bg-[color-mix(in_srgb,var(--ring)_12%,transparent)] data-[highlighted]:text-[var(--popover-foreground)]"
              >
                <div className="flex items-center gap-2">
                  <BrandAvatar name={label} logoUrl={brand.logoUrl ?? null} size="sm" />
                  <span className={cn('text-sm', isActiveRow ? 'font-semibold' : 'font-normal')}>
                    {label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!brand.completed && (
                    <TriangleAlert
                      className="h-3.5 w-3.5 shrink-0 text-warning"
                      aria-label={tUi('m_c1c74b0f83')}
                    />
                  )}
                  {isRowSwitching ? (
                    <Spinner className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  ) : isActiveRow ? (
                    <span className="inline-flex h-2 w-2 rounded-full bg-primary" aria-hidden />
                  ) : null}
                </div>
              </DropdownMenuItem>
            );
          })}
        </ScrollArea>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
