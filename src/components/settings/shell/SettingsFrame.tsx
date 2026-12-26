'use client';

// The Settings frame: section nav on the left (a sheet below 56rem of container width) and the
// open section on the right. It lives in the settings layout, so it stays mounted, scrolled and
// focused where it was while sections change beside it.

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { Menu } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { usePathname } from '@/i18n/navigation';
import type { SetupProgress } from '@/lib/settings/context.server';
import { setSettingsTelemetryActor, trackSettingsSectionViewed } from '@/lib/settings/telemetry';
import { SettingsDirtyProvider } from './SettingsDirty';
import { SettingsNav } from './SettingsNav';
import { SwitchingIndicator } from './SwitchingIndicator';
import { getSection, sectionFromPathname } from './sections';

type SettingsFrameProps = {
  /** Named on every settings change this page records. */
  userId: string | null;
  brandId: string | null;
  brandPill: ReactNode | null;
  accountPill: ReactNode;
  setupProgress: Promise<SetupProgress | null>;
  children: ReactNode;
};

export function SettingsFrame({
  userId,
  brandId,
  brandPill,
  accountPill,
  setupProgress,
  children,
}: SettingsFrameProps) {
  const t = useTranslations('settings');
  const [mobileOpen, setMobileOpen] = useState(false);
  const active = sectionFromPathname(usePathname());

  useEffect(() => {
    setSettingsTelemetryActor({ userId, brandId });
    return () => setSettingsTelemetryActor({ userId: null, brandId: null });
  }, [userId, brandId]);

  useEffect(() => {
    if (active) trackSettingsSectionViewed(active);
  }, [active]);

  return (
    <SettingsDirtyProvider>
      <div className="h-[var(--app-content-h)] min-h-0 overflow-y-auto overscroll-contain px-[var(--page-pad-inline)] py-[var(--page-pad-block)]">
        <div className="@container/settings mx-auto w-full max-w-[var(--shell-content-max)]">
          <SwitchingIndicator />
          <div className="grid grid-cols-1 gap-[var(--shell-stack-gap)] @[56rem]/settings:grid-cols-[15rem_minmax(0,1fr)] @[56rem]/settings:gap-8">
            <div className="@[56rem]/settings:hidden">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger
                  render={
                    <Button variant="outline" size="sm" className="gap-2">
                      <Menu className="size-4" />
                      {active ? t(getSection(active).labelKey) : t('m_7ff5a6dafd')}
                    </Button>
                  }
                />
                <SheetContent
                  side="left"
                  className="w-[min(var(--shell-secondary-w),calc(100vw-1rem))] overflow-y-auto px-3 pt-12 pb-6"
                >
                  <SheetTitle className="sr-only">{t('m_2e7109bda2')}</SheetTitle>
                  <SettingsNav
                    brandPill={brandPill}
                    accountPill={accountPill}
                    setupProgress={setupProgress}
                    onNavigate={() => setMobileOpen(false)}
                  />
                </SheetContent>
              </Sheet>
            </div>

            <aside className="hidden @[56rem]/settings:block">
              <div className="sticky top-0 max-h-[calc(var(--app-content-h)-2*var(--page-pad-block))] overflow-x-hidden overflow-y-auto overscroll-contain pb-4 [scrollbar-width:thin]">
                <SettingsNav
                  brandPill={brandPill}
                  accountPill={accountPill}
                  setupProgress={setupProgress}
                />
              </div>
            </aside>

            {/* The app shell already provides the page's <main>. */}
            <div className="min-w-0 max-w-[60rem]" id="settings-section">
              {children}
            </div>
          </div>
        </div>
      </div>
    </SettingsDirtyProvider>
  );
}