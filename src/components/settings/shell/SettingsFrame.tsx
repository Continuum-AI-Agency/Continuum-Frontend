'use client';

// The Settings frame: section nav on the left (a sheet below 56rem of container width) and the
// open section on the right. It lives in the settings layout, so it stays mounted, scrolled and
// focused where it was while sections change beside it.
//
// One bar (owner, 2027-01-01): below 56rem the sheet's opener is not a row of its own above the
// section; the section header puts it in the app header (SettingsNavContext).

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { usePathname } from '@/i18n/navigation';
import type { SetupProgress } from '@/lib/settings/context.server';
import { setSettingsTelemetryActor, trackSettingsSectionViewed } from '@/lib/settings/telemetry';
import { SettingsDirtyProvider } from './SettingsDirty';
import { SettingsNav } from './SettingsNav';
import { SettingsNavContext } from './SettingsNavContext';
import { SwitchingIndicator } from './SwitchingIndicator';
import { sectionFromPathname } from './sections';

// The container width (in rem, as the @[56rem]/settings query reads it) below which the nav folds.
const NAV_FOLD_REM = 56;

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
  const containerRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const update = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const width = container.getBoundingClientRect().width;
      // No layout (width 0): keep the nav beside the section, as the page renders first.
      setNarrow(width > 0 && width < NAV_FOLD_REM * rem);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  const navLabel = t('m_2e7109bda2');
  const navControl = useMemo(
    () => ({ narrow, openNav: () => setMobileOpen(true), navLabel }),
    [narrow, navLabel],
  );

  useEffect(() => {
    setSettingsTelemetryActor({ userId, brandId });
    return () => setSettingsTelemetryActor({ userId: null, brandId: null });
  }, [userId, brandId]);

  useEffect(() => {
    if (active) trackSettingsSectionViewed(active);
  }, [active]);

  return (
    <SettingsDirtyProvider>
      <SettingsNavContext.Provider value={navControl}>
        <div className="h-[var(--app-content-h)] min-h-0 overflow-y-auto overscroll-contain px-[var(--page-pad-inline)] py-[var(--page-pad-block)]">
          <div
            ref={containerRef}
            className="@container/settings mx-auto w-full max-w-[var(--shell-content-max)]"
          >
            <SwitchingIndicator />
            <div className="grid grid-cols-1 gap-[var(--shell-stack-gap)] @[56rem]/settings:grid-cols-[15rem_minmax(0,1fr)] @[56rem]/settings:gap-8">
              {/* No trigger here: the section header opens it from the app header's bar. */}
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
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
      </SettingsNavContext.Provider>
    </SettingsDirtyProvider>
  );
}
