'use client';

import { Tabs } from '@base-ui/react/tabs';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef } from 'react';
import { SettingsNavItem } from './SettingsNavItem';
import { SettingsSearch } from './SettingsSearch';
import { ACCOUNT_SECTIONS, BRAND_SECTIONS, type SectionKey, sectionMessageKeys } from './sections';

type SettingsNavProps = {
  brandPill: ReactNode;
  accountPill: ReactNode;
  /** Without it the nav renders alone; on phone the search sits beside the Sections button. */
  onSearchPick?: (section: SectionKey, label: string) => void;
};

export function SettingsNav({ brandPill, accountPill, onSearchPick }: SettingsNavProps) {
  const tUi = useTranslations('settings');

  const nav = (
    <Tabs.List aria-label={tUi('m_2e7109bda2')} className="flex flex-col gap-6">
        <NavGroup label={tUi('m_62b4aa574f')} pill={brandPill}>
          {BRAND_SECTIONS.map((section) => (
            <SettingsNavItem
              key={section.key}
              value={section.key}
              label={tUi(sectionMessageKeys[section.key])}
              icon={section.icon}
            />
          ))}
        </NavGroup>
        <NavGroup label={tUi('m_85dfa32c97')} pill={accountPill}>
          {ACCOUNT_SECTIONS.map((section) => (
            <SettingsNavItem
              key={section.key}
              value={section.key}
              label={tUi(sectionMessageKeys[section.key])}
              icon={section.icon}
            />
          ))}
        </NavGroup>
      </Tabs.List>
  );
  return onSearchPick ? <SettingsSearch onPick={onSearchPick}>{nav}</SettingsSearch> : nav;
}

type NavGroupProps = {
  label: string;
  pill: ReactNode;
  children: ReactNode;
};

function NavGroup({ label, pill, children }: NavGroupProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-3">
        <span className="text-xs font-medium text-muted-foreground/70">{label}</span>
        {pill}
      </div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

/** Phone: every section one tap away, in a strip that scrolls sideways inside itself. */
export function SettingsNavStrip({ section }: { section: SectionKey }) {
  const tUi = useTranslations('settings');
  const ref = useRef<HTMLDivElement>(null);
  // A section opened from search or a link may sit past the strip's edge: bring it into view.
  useEffect(() => {
    ref.current
      ?.querySelector<HTMLElement>(`[data-section="${section}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [section]);

  return (
    <Tabs.List
      ref={ref}
      aria-label={tUi('m_2e7109bda2')}
      className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
    >
      {[...BRAND_SECTIONS, ...ACCOUNT_SECTIONS].map((item) => (
        <SettingsNavItem
          key={item.key}
          value={item.key}
          label={tUi(sectionMessageKeys[item.key])}
          icon={item.icon}
          compact
        />
      ))}
    </Tabs.List>
  );
}
