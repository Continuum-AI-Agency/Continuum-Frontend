'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';
import { matchesQuery } from '@/components/skills/filterSkills';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { useToast } from '@/components/ui/ToastProvider';
import { useRouter } from '@/i18n/navigation';
import { useSettingsLeaveGuard } from './SettingsDirty';
import { getSection, type SectionKey, settingsHref } from './sections';
import { revealSetting, SETTINGS_SEARCH_ENTRIES } from './settingsSearchIndex';

type SettingsSearchProps = {
  /** The open section, so picking a setting on it scrolls without navigating. */
  active: SectionKey | null;
  /** Without a brand only the account sections exist. */
  hasBrand: boolean;
  onNavigate?: () => void;
  /** The section nav, shown while the search is empty. */
  children: ReactNode;
};

/** Whole typed text, in the setting's own name first, then in its description and other words. */
function rankMatch(_value: string, query: string, [label = '', ...others]: string[] = []): number {
  if (matchesQuery([label], query)) return 1;
  return matchesQuery(others, query) ? 0.5 : 0;
}

/** Typing above the nav swaps it for the settings that match; picking one opens and shows it. */
export function SettingsSearch({ active, hasBrand, onNavigate, children }: SettingsSearchProps) {
  const t = useTranslations('settings');
  const router = useRouter();
  const guard = useSettingsLeaveGuard();
  const { show } = useToast();
  const [query, setQuery] = useState('');

  const entries = useMemo(
    () =>
      SETTINGS_SEARCH_ENTRIES.flatMap((entry) => {
        const section = getSection(entry.section);
        if (section.scope === 'brand' && !hasBrand) return [];
        const sectionName = t(section.labelKey);
        return [
          {
            section: entry.section,
            label: 'labelKey' in entry ? t(entry.labelKey) : entry.label,
            sectionName,
            keywords: [
              sectionName,
              ...('descriptionKey' in entry ? [t(entry.descriptionKey)] : []),
              ...('keywordsKey' in entry ? t(entry.keywordsKey).split(',') : []),
            ],
          },
        ];
      }),
    [t, hasBrand],
  );

  const open = async (section: SectionKey, label: string) => {
    setQuery('');
    const href = settingsHref(section);
    // Unsaved edits ask first; if the member stays, there is nothing to show them.
    if (section !== active && guard(href)) return;
    if (section !== active) router.push(href);
    onNavigate?.();
    if (!(await revealSetting(section, label))) {
      show({ title: t('settingsSearchNotShown', { label }), variant: 'warning' });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Command className="h-auto bg-transparent p-0" filter={rankMatch}>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query) {
              event.stopPropagation();
              setQuery('');
            }
          }}
          placeholder={t('settingsSearchPlaceholder')}
          aria-label={t('settingsSearchPlaceholder')}
        />
        {query ? (
          <CommandList className="mt-1 max-h-[min(28rem,60vh)]">
            <CommandEmpty>{t('settingsSearchEmpty')}</CommandEmpty>
            {entries.map((entry) => (
              <CommandItem
                key={`${entry.section}:${entry.label}`}
                value={`${entry.section}:${entry.label}`}
                keywords={[entry.label, ...entry.keywords]}
                onSelect={() => void open(entry.section, entry.label)}
              >
                <span className="truncate">{entry.label}</span>
                <CommandShortcut className="shrink-0 tracking-normal">{entry.sectionName}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandList>
        ) : null}
      </Command>
      {query ? null : children}
    </div>
  );
}