'use client';

import { CheckIcon, ChevronsUpDownIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

// A list to pick from, plus the typed text as its own option: the Backend hands the value to the
// copywriter, and 'Spanish (Argentina, voseo)' is an instruction no fixed list can hold. A listed
// language is stored by its English name, so the brand's value does not depend on the UI
// language of whoever saved it, and each reader sees it named in their own.
const LANGUAGE_CODES = [
  'es-CO',
  'es-MX',
  'es-AR',
  'es-CL',
  'es-PE',
  'es-ES',
  'es-US',
  'es',
  'en-US',
  'en-GB',
  'en',
  'pt-BR',
  'pt-PT',
  'fr',
  'fr-CA',
  'de',
  'it',
  'nl',
  'ca',
  'pl',
  'ja',
  'ko',
  'zh-Hans',
  'zh-Hant',
  'ar',
  'hi',
];

export type ContentLanguageOption = { value: string; label: string };

function languageNames(locale: string): (code: string) => string {
  try {
    const names = new Intl.DisplayNames([locale], { type: 'language' });
    return (code) => {
      const name = names.of(code) ?? code;
      return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
    };
  } catch {
    return (code) => code;
  }
}

export function contentLanguageOptions(locale: string): ContentLanguageOption[] {
  const stored = languageNames('en');
  const shown = languageNames(locale);
  return LANGUAGE_CODES.map((code) => ({ value: stored(code), label: shown(code) }));
}

type ContentLanguageComboboxProps = {
  /** Empty means "detect it from the brand's own posts". */
  value: string;
  onChange: (language: string) => void;
  disabled?: boolean;
};

export function ContentLanguageCombobox({
  value,
  onChange,
  disabled = false,
}: ContentLanguageComboboxProps) {
  const tUi = useTranslations('settings');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const options = useMemo(() => contentLanguageOptions(locale), [locale]);
  const typed = search.trim();
  const offerTyped =
    typed.length > 0 &&
    !options.some((option) =>
      [option.label, option.value].some((name) => name.toLowerCase() === typed.toLowerCase()),
    );
  const shownValue = options.find((option) => option.value === value)?.label ?? value;

  const pick = (language: string) => {
    onChange(language);
    setSearch('');
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={tUi('m_9dc8357635')}
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span className="truncate">{shownValue || tUi('contentLanguageAuto')}</span>
            <ChevronsUpDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
          </Button>
        }
      />
      <PopoverContent className="w-[300px] p-0" align="start">
        <Command>
          <CommandInput
            placeholder={tUi('contentLanguageSearch')}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandEmpty>{tUi('contentLanguageNoMatch')}</CommandEmpty>
            <CommandGroup>
              {offerTyped ? (
                <CommandItem value={`custom:${typed}`} onSelect={() => pick(typed)}>
                  {tUi('contentLanguageCustom', { value: typed })}
                </CommandItem>
              ) : null}
              <CommandItem
                value="auto"
                keywords={[tUi('contentLanguageAuto')]}
                onSelect={() => pick('')}
              >
                <CheckIcon className={cn('mr-2 size-4', value ? 'opacity-0' : 'opacity-100')} />
                {tUi('contentLanguageAuto')}
              </CommandItem>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  keywords={[option.label]}
                  onSelect={() => pick(option.value)}
                >
                  <CheckIcon
                    className={cn(
                      'mr-2 size-4',
                      option.value === value ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
