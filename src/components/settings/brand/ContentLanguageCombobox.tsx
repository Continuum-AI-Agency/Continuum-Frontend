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
import { contentLanguageOptions } from '@/lib/brands/contentLanguages';
import { cn } from '@/lib/utils';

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
