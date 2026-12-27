'use client';

import type { Prompt } from '@continuum/contracts';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { BookText, WandSparkles } from '@/components/icons';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// Same split skills use: apply here, author in Settings.
const PROMPTS_SETTINGS_HREF = '/settings/skills#prompts';

type Props = {
  prompts: Prompt[];
  onPickAction: (prompt: Prompt) => void;
  isError?: boolean;
};

// Sibling of SkillPickerButton in the composer toolbar, but a different KIND of thing:
// picking a prompt TYPES ITS TEXT into the composer. It is an input, not an annotation
// — there is nothing for the Backend to resolve afterwards, which is why a prompt is
// deliberately not an agent mention reference the way a skill is. The user can edit the
// text before sending, and that is the point.
export function PromptPickerButton({ prompts, onPickAction, isError = false }: Props) {
  const uiText = useTranslations('organic');
  const [open, setOpen] = useState(false);

  // Prompts carry a free-text category; group by it so a growing library stays browsable
  // without inventing a second taxonomy.
  const grouped = useMemo(() => {
    const byCategory = new Map<string, Prompt[]>();
    for (const prompt of prompts) {
      const bucket = byCategory.get(prompt.category) ?? [];
      bucket.push(prompt);
      byCategory.set(prompt.category, bucket);
    }
    return [...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [prompts]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title={uiText('prompts_5f2e66e')}
            aria-label={uiText('insert_a_saved_prompt_313c920')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 @max-[26rem]/organic-composer:px-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          >
            <BookText className="h-3.5 w-3.5" />
            <span className="@max-[26rem]/organic-composer:sr-only">
              {uiText('prompts_5f2e66e')}
            </span>
          </button>
        }
      />
      <PopoverContent
        align="start"
        className="max-h-(--available-height) w-72 max-w-(--available-width) overflow-y-auto p-0"
      >
        <Command>
          <CommandInput placeholder={uiText('insert_a_saved_prompt_ca1435f')} />
          <CommandList>
            <CommandEmpty>
              {isError
                ? uiText('couldn_t_load_saved_prompts_check_your_connec_79eb4cd')
                : uiText('no_saved_prompts_yet_save_one_in_settings_to__34df85e')}
            </CommandEmpty>
            {grouped.map(([category, items]) => (
              <CommandGroup key={category} heading={category}>
                {items.map((prompt) => (
                  <CommandItem
                    key={prompt.id}
                    value={`${prompt.name} ${prompt.description ?? ''} ${prompt.category}`}
                    onSelect={() => {
                      onPickAction(prompt);
                      setOpen(false);
                    }}
                  >
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">{prompt.name}</span>
                      <span className="line-clamp-1 text-xs text-muted-foreground">
                        {prompt.description ?? prompt.body}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
        <div className="border-t border-border/60 px-2 py-1.5">
          <Link
            href={PROMPTS_SETTINGS_HREF}
            onClick={() => setOpen(false)}
            className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <WandSparkles className="h-3 w-3" />
            {uiText('manage_prompts_95d51e2')}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
