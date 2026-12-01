'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { type SectionKey, sectionMessageKeys } from './sections';
import { SETTINGS_SEARCH_ENTRIES } from './settingsSearchIndex';

type SettingsSearchProps = {
  onPick: (section: SectionKey, label: string) => void;
  /** The section nav, shown while the search is empty. */
  children: ReactNode;
};

/** Linear-style: typing in the sidebar swaps the nav for matching settings. */
export function SettingsSearch({ onPick, children }: SettingsSearchProps) {
  const tUi = useTranslations('settings');
  const [query, setQuery] = useState('');

  const entries = useMemo(
    () =>
      SETTINGS_SEARCH_ENTRIES.map((entry) => {
        const label = 'labelKey' in entry ? tUi(entry.labelKey) : entry.label;
        const sectionName = tUi(sectionMessageKeys[entry.section]);
        return {
          ...entry,
          label,
          sectionName,
          keywords: [
            sectionName,
            ...('descriptionKey' in entry ? [tUi(entry.descriptionKey)] : []),
            ...('keywordsKey' in entry ? tUi(entry.keywordsKey).split(',') : []),
          ],
        };
      }),
    [tUi],
  );

  return (
    <div className="flex flex-col gap-4">
      <Command className="bg-transparent p-0" data-settings-search>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={tUi('settingsSearchPlaceholder')}
          aria-label={tUi('settingsSearchPlaceholder')}
        />
        {query ? (
          <CommandList className="mt-1 max-h-[min(28rem,60vh)]">
            <CommandEmpty>{tUi('settingsSearchEmpty')}</CommandEmpty>
            {entries.map((entry) => (
              <CommandItem
                key={`${entry.section}:${entry.label}`}
                value={`${entry.label} ${entry.section}`}
                keywords={entry.keywords}
                onSelect={() => {
                  setQuery('');
                  onPick(entry.section, entry.label);
                }}
              >
                <span className="truncate">{entry.label}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {entry.sectionName}
                </span>
              </CommandItem>
            ))}
          </CommandList>
        ) : null}
      </Command>
      {query ? null : children}
    </div>
  );
}
