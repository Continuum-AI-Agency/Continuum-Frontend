'use client';

import { Tabs } from '@base-ui/react/tabs';
import { Menu } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { setSettingsTelemetryActor, trackSettingsSectionViewed } from '@/lib/settings/telemetry';
import { SettingsNav } from './SettingsNav';
import { SettingsSearch } from './SettingsSearch';
import { SwitchingIndicator } from './SwitchingIndicator';
import { resolveSection, type SectionKey } from './sections';
import { findSettingsLabel } from './settingsSearchIndex';

type SettingsShellProps = {
  activeSection: SectionKey;
  brandPill: ReactNode;
  accountPill: ReactNode;
  activeSectionSlot: ReactNode;
  /** Who is changing settings, for which brand: every `settings_changed` event names both. */
  userId: string | null;
  brandId: string;
};

export function SettingsShell({
  activeSection,
  brandPill,
  accountPill,
  activeSectionSlot,
  userId,
  brandId,
}: SettingsShellProps) {
  const tUi = useTranslations('settings');
  const { show } = useToast();

  useEffect(() => setSettingsTelemetryActor({ userId, brandId }), [userId, brandId]);

  const router = useRouter();
  const params = useSearchParams();
  const [section, setSection] = useState<SectionKey>(activeSection);
  useEffect(() => trackSettingsSectionViewed(section), [section]);
  const [mobileOpen, setMobileOpen] = useState(false);
  // A search pick: the label to scroll to once its section has rendered.
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);

  useEffect(() => {
    setSection(activeSection);
    // A link to a folded card, as in `?section=brand-intelligence#knowledge`, opens it.
    const card = window.location.hash
      ? document.getElementById(window.location.hash.slice(1))
      : null;
    card
      ?.querySelector<HTMLElement>(
        // Only the card's own fold, not a folded row inside it.
        ':scope > [data-slot="card-header"] [data-slot="collapsible-trigger"][aria-expanded="false"]',
      )
      ?.click();
  }, [activeSection]);

  const handleChange = useCallback(
    (value: string) => {
      const next = resolveSection(value);
      if (next === section) return;
      setSection(next);
      setMobileOpen(false);
      const search = new URLSearchParams(params?.toString() ?? '');
      if (next === 'general') {
        search.delete('section');
      } else {
        search.set('section', next);
      }
      const qs = search.toString();
      router.replace(qs ? `?${qs}` : window.location.pathname, { scroll: false });
    },
    [params, router, section],
  );

  const handleSearchPick = useCallback(
    (next: SectionKey, label: string) => {
      setMobileOpen(false);
      setPendingLabel(label);
      handleChange(next);
    },
    [handleChange],
  );

  useEffect(() => {
    if (!pendingLabel || section !== activeSection) return;
    // The section's server content and its lazy client parts arrive after navigation.
    const started = performance.now();
    let frame = requestAnimationFrame(function seek() {
      const panel = document.querySelector('[role="tabpanel"]');
      const target = panel ? findSettingsLabel(panel, pendingLabel) : null;
      if (target) {
        target.scrollIntoView({ block: 'start', behavior: 'smooth' });
        target
          .closest<HTMLElement>('[data-slot="collapsible-trigger"][aria-expanded="false"]')
          ?.click();
        setPendingLabel(null);
      } else if (performance.now() - started < 5000) {
        frame = requestAnimationFrame(seek);
      } else {
        // The pick is not on this page for this person (a role hides it, or it is folded away
        // inside a card): say so rather than land on the section without a word.
        show({ title: tUi('settingsSearchNotShown', { label: pendingLabel }) });
        setPendingLabel(null);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingLabel, section, activeSection, show, tUi]);

  return (
    <div className="@container/settings">
      <Tabs.Root
        orientation="vertical"
        value={section}
        onValueChange={handleChange}
        className="grid grid-cols-1 gap-[var(--shell-stack-gap)] @[56rem]/settings:grid-cols-[minmax(var(--shell-secondary-w-min),18%)_minmax(0,1fr)] @[56rem]/settings:gap-[var(--page-section-gap)]"
      >
        <SwitchingIndicator />
        <div className="flex items-start gap-2 @[56rem]/settings:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              render={
                <Button variant="outline" size="sm" className="gap-2">
                  <Menu className="h-4 w-4" />
                  {tUi('m_7ff5a6dafd')}
                </Button>
              }
            />
            <SheetContent
              side="left"
              className="w-[min(var(--shell-secondary-w),calc(100vw-1rem))] px-3 py-6"
            >
              <SheetTitle className="sr-only">{tUi('m_2e7109bda2')}</SheetTitle>
              <SettingsNav brandPill={brandPill} accountPill={accountPill} />
            </SheetContent>
          </Sheet>
          <div className="min-w-0 flex-1">
            <SettingsSearch onPick={handleSearchPick}>{null}</SettingsSearch>
          </div>
        </div>

        <aside className="hidden @[56rem]/settings:block">
          <div className="sticky top-4">
            <SettingsNav
              brandPill={brandPill}
              accountPill={accountPill}
              onSearchPick={handleSearchPick}
            />
          </div>
        </aside>

        <div className="min-w-0 max-w-[var(--shell-content-max)]">
          <Tabs.Panel
            key={activeSection}
            value={section}
            className="space-y-[var(--page-section-gap)] outline-none data-[state=active]:animate-in data-[state=active]:fade-in-50 data-[state=active]:duration-200"
          >
            {section === activeSection ? activeSectionSlot : <SettingsSectionSkeleton />}
          </Tabs.Panel>
        </div>
      </Tabs.Root>
    </div>
  );
}

function SettingsSectionSkeleton() {
  return (
    <div className="rounded-xl border border-border/60 bg-card/30 p-[var(--card-pad)]">
      <div className="mb-3 space-y-2">
        <Skeleton className="h-5 w-48 bg-muted/70" />
        <Skeleton className="h-4 w-72 bg-muted/70" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-16 w-full bg-muted/70" />
        <Skeleton className="h-16 w-full bg-muted/70" />
        <Skeleton className="h-16 w-4/5 bg-muted/70" />
      </div>
    </div>
  );
}
