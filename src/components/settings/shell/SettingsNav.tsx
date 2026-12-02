'use client';

import { Tabs } from '@base-ui/react/tabs';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SettingsNavItem } from './SettingsNavItem';
import { SettingsSearch } from './SettingsSearch';
import { ACCOUNT_SECTIONS, BRAND_SECTIONS, type SectionKey, sectionMessageKeys } from './sections';

type SettingsNavProps = {
  brandPill: ReactNode;
  accountPill: ReactNode;
  /** Without it the nav renders alone, as the phone strip does under its own search. */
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

/** Phone: one labelled menu in place of the sidebar, so each section's first card stays in view. */
export function SettingsNavSelect({
  value,
  onChange,
}: {
  value: SectionKey;
  onChange: (next: SectionKey) => void;
}) {
  const tUi = useTranslations('settings');
  const labels = Object.fromEntries(
    [...BRAND_SECTIONS, ...ACCOUNT_SECTIONS].map((item) => [
      item.key,
      tUi(sectionMessageKeys[item.key]),
    ]),
  );
  const group = (label: string, sections: typeof BRAND_SECTIONS | typeof ACCOUNT_SECTIONS) => (
    <SelectGroup>
      <SelectLabel>{label}</SelectLabel>
      {sections.map(({ key, icon: Icon }) => (
        <SelectItem key={key} value={key}>
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {labels[key]}
        </SelectItem>
      ))}
    </SelectGroup>
  );
  return (
    <Select value={value} onValueChange={(next) => onChange(next as SectionKey)}>
      <SelectTrigger aria-label={tUi('m_2e7109bda2')} className="min-h-11 w-full">
        <SelectValue items={labels} />
      </SelectTrigger>
      <SelectContent>
        {group(tUi('m_62b4aa574f'), BRAND_SECTIONS)}
        {group(tUi('m_85dfa32c97'), ACCOUNT_SECTIONS)}
      </SelectContent>
    </Select>
  );
}
