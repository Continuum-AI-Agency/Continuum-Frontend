'use client';

// "Cambiar esto…" on every card (Live plan, Wave 3): the Recipe out of the "…" menu, one click
// away. Its question can be rewritten and its chips switched in place; whatever the Recipe cannot
// do goes to Jaina with this module attached, never as bare text. A module with no Recipe still
// gets the field, so every card can be asked to change.

import type { LiveModule } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, Suspense, useState } from 'react';
import { PencilLine, Send } from '@/components/icons';
import { askAboutModule } from '@/components/live/ask/selection';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useLiveContext } from '../shell/LiveContext';
import { lazyPart, preloadWhenIdle } from './lazyPart';
import { COARSE_TAP } from './touchTarget';

// The Recipe's bar is drawn only in the open popover: it loads on a reach for the pencil, or idle.
const RecipeBarPart = lazyPart('RecipeBar', () =>
  import('@/components/live/recipe/RecipeBar').then((loaded) => loaded.RecipeBar),
);
preloadWhenIdle([RecipeBarPart]);
const reachForRecipe = () => void RecipeBarPart.preload().catch(() => undefined);

export function ChangeThis({
  module,
  recipe,
  onReach,
}: {
  module: LiveModule;
  /** Whether the module has a Recipe: then its question is the field; else a plain one is. */
  recipe: 'held' | 'reading' | 'none';
  /** Opening the field reads the Recipe when nothing has yet (touch screens never hover). */
  onReach?: () => void;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale().startsWith('es') ? 'es' : 'en';
  const { canvasLocked } = useLiveContext();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const closed = canvasLocked || module.locked;

  const send = (event: FormEvent) => {
    event.preventDefault();
    const asked = text.trim();
    if (!asked || !askAboutModule(module, asked, locale)) return;
    setText('');
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) onReach?.();
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className={cn(
              'shrink-0 text-muted-foreground transition-opacity',
              'opacity-0 group-hover/live-module:opacity-100 group-focus-within/live-module:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 [@media(hover:none)]:opacity-100',
            )}
            aria-label={t('live_module_change')}
            title={t('live_module_change')}
            data-testid="live-module-change"
            onPointerEnter={reachForRecipe}
            onFocus={reachForRecipe}
          />
        }
      >
        <PencilLine className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 space-y-2 p-3"
        data-testid="live-module-change-content"
      >
        <p className="font-medium text-foreground text-sm">{t('live_module_change')}</p>
        {recipe !== 'none' ? (
          <Suspense fallback={null}>
            <RecipeBarPart.Component
              module={module}
              locked={closed}
              chipsLabel={t('live_module_adjust')}
            />
          </Suspense>
        ) : (
          <form className="flex items-center gap-1.5" onSubmit={send}>
            <Input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t('live_module_change_placeholder')}
              aria-label={t('live_module_change')}
              disabled={closed}
              className={cn('h-8 text-[13px]', COARSE_TAP)}
              data-testid="live-module-change-input"
            />
            <Button
              type="submit"
              size="icon-sm"
              className={COARSE_TAP}
              disabled={closed || !text.trim()}
              aria-label={t('live_module_change_send')}
            >
              <Send className="size-4" />
            </Button>
          </form>
        )}
        {closed ? (
          <p className="text-muted-foreground text-xs">{t('live_module_change_locked')}</p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
