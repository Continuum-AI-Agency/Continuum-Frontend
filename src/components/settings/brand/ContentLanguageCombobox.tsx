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
// copywriter, and 'Spanish (Argentina, voseo)' is an instruction no fixed list can hold.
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

export function contentLanguageOptions(locale: string): string[] {
  try {
    const names = new Intl.DisplayNames([locale], { type: 'language' });
    return LANGUAGE_CODES.map((code) => {
      const name = names.of(code) ?? code;
      return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
    });
  } catch {
    return LANGUAGE_CODES;
  }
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
    typed.length > 0 && !options.some((option) => option.toLowerCase() === typed.toLowerCase());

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
            <span className="truncate">{value || tUi('contentLanguageAuto')}</span>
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
                <CommandItem key={option} value={option} onSelect={() => pick(option)}>
                  <CheckIcon
                    className={cn('mr-2 size-4', option === value ? 'opacity-100' : 'opacity-0')}
                  />
                  {option}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
