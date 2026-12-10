'use client';

// <RecipeBar module onChanged/> — what a Live module is made of, said in the business's words, and
// changeable in place (F03): the question on top (click to rewrite it; the Backend rebuilds the
// module when the rewrite matches the catalog, otherwise the chat hands it to the agent), and the
// chips below — metric, dimension, range, comparison, filter — each opening its alternatives
// (never more than four). Picking one transforms the module where it sits; the question rewrites
// itself to match, a line goes to the chat, and a notice "Cambió X · Deshacer" stays for ten
// seconds (F07). Undo restores the exact previous Recipe.
//
// The chat line leaves two ways: `onChanged` (the shell appends it to the conversation) and a
// `continuum:live-chat-note` DOM event, so a line is never lost when no handler is mounted.

import {
  LIVE_RECIPE_MAX_ALTERNATIVES,
  LIVE_RECIPE_UNDO_WINDOW_MS,
  type LiveLocalized,
  type LiveModule,
  type LiveRecipe,
  type LiveRecipeChangeResponse,
  type LiveRecipeIngredient,
} from '@continuum/contracts';
import { Check, ChevronDown, Pencil, Undo2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useArchetypeAction } from '@/components/live/archetypes/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useRecipe, useRecipeChange, useRecipeQuestion, useRecipeUndo } from './api';
import { type RecipeLocale, say, useRecipeCopy, useRecipeLocale } from './copy';

export const LIVE_RECIPE_CHAT_EVENT = 'continuum:live-chat-note';

export type RecipeChatNote = {
  moduleId: string;
  brandId: string;
  kind: 'changed' | 'undone' | 'needs_agent';
  note: LiveLocalized;
};

export type RecipeBarEvent =
  | { kind: 'changed'; response: LiveRecipeChangeResponse }
  | { kind: 'undone'; response: LiveRecipeChangeResponse }
  | { kind: 'needs_agent'; text: string };

export type RecipeBarProps = {
  module: LiveModule;
  /** Every change, undo or hand-off to the agent; the shell appends the chat line from here. */
  onChanged?: (event: RecipeBarEvent) => void;
  /** The module sits on a locked canvas: the recipe is shown but cannot change. */
  locked?: boolean;
  /** A heading over the chips (the module menu's "Adjust"); none by default. */
  chipsLabel?: string;
  className?: string;
};

function announce(detail: RecipeChatNote) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(LIVE_RECIPE_CHAT_EVENT, { detail }));
}

function Chip({
  chip,
  locale,
  disabled,
  onPick,
}: {
  chip: LiveRecipeIngredient;
  locale: RecipeLocale;
  disabled: boolean;
  onPick: (value: string) => void;
}) {
  const copy = useRecipeCopy();
  const [open, setOpen] = useState(false);
  const label = say(chip.label, locale);
  const current = say(chip.current.label, locale);
  const alternatives = chip.alternatives.slice(0, LIVE_RECIPE_MAX_ALTERNATIVES);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="xs"
            className="max-w-full gap-1 rounded-full border-border/70 font-normal text-muted-foreground"
            disabled={disabled}
            aria-label={copy.chipAria(label, current)}
            data-testid="recipe-chip"
            data-kind={chip.kind}
          />
        }
      >
        <span className="text-muted-foreground/80">{label}</span>
        <span className="truncate font-medium text-foreground">{current}</span>
        <ChevronDown className="size-3 opacity-60" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1" data-testid="recipe-chip-options">
        <p className="px-2 pt-1.5 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </p>
        <div className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-foreground">
          <Check className="size-3.5 text-primary" aria-hidden="true" />
          <span className="truncate">{current}</span>
          <span className="ml-auto text-[11px] text-muted-foreground">{copy.current}</span>
        </div>
        <ul aria-label={copy.alternatives} className="space-y-px">
          {alternatives.map((alternative) => (
            <li key={alternative.value}>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 pl-7.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                data-testid="recipe-chip-option"
                onClick={() => {
                  setOpen(false);
                  onPick(alternative.value);
                }}
              >
                <span className="truncate">{say(alternative.label, locale)}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function Question({
  recipe,
  locale,
  disabled,
  onSubmit,
}: {
  recipe: LiveRecipe;
  locale: RecipeLocale;
  disabled: boolean;
  onSubmit: (text: string) => void;
}) {
  const copy = useRecipeCopy();
  const question = say(recipe.question, locale);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(question);
  useEffect(() => {
    if (!editing) setText(question);
  }, [editing, question]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const next = text.trim();
    setEditing(false);
    if (next && next !== question) onSubmit(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <form
        onSubmit={submit}
        className="flex items-center gap-1.5"
        data-testid="recipe-question-form"
      >
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label={copy.questionLabel}
          className="h-7 text-sm"
          maxLength={500}
          autoFocus
        />
        <Button type="submit" size="xs" disabled={!text.trim()}>
          {copy.questionSave}
        </Button>
        <Button type="button" size="xs" variant="ghost" onClick={() => setEditing(false)}>
          {copy.questionCancel}
        </Button>
      </form>
    );
  }
  return (
    <button
      type="button"
      className="group/q flex w-full min-w-0 items-start gap-1.5 rounded-md text-left text-[13px] leading-snug text-foreground hover:text-foreground/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default"
      onClick={() => setEditing(true)}
      disabled={disabled}
      title={copy.editQuestion}
      data-testid="recipe-question"
    >
      <span className="min-w-0 flex-1">{question}</span>
      {disabled ? null : (
        <Pencil
          className="mt-0.5 size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/q:opacity-100 group-focus-visible/q:opacity-100"
          aria-hidden="true"
        />
      )}
    </button>
  );
}

type Notice = { id: number; text: string; undoable: boolean };

export function RecipeBar({
  module,
  onChanged,
  locked = false,
  chipsLabel,
  className,
}: RecipeBarProps) {
  const locale = useRecipeLocale();
  const copy = useRecipeCopy();
  const brandId = module.brandId;
  const recipe = useRecipe(brandId, module.id, locale);
  const change = useRecipeChange(brandId, module.id);
  const question = useRecipeQuestion(brandId, module.id, locale);
  const undo = useRecipeUndo(brandId, module.id);
  const ask = useArchetypeAction(module);
  const reduce = useReducedMotion();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((text: string, undoable: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    const id = Date.now();
    setNotice({ id, text, undoable });
    timer.current = setTimeout(
      () => setNotice((held) => (held?.id === id ? null : held)),
      LIVE_RECIPE_UNDO_WINDOW_MS,
    );
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const landed = useCallback(
    (kind: 'changed' | 'undone', response: LiveRecipeChangeResponse) => {
      setError(null);
      announce({ moduleId: module.id, brandId, kind, note: response.chatNote });
      onChanged?.({ kind, response });
      showNotice(say(response.changed, locale), kind === 'changed');
    },
    [brandId, locale, module.id, onChanged, showNotice],
  );
  const failed = useCallback(() => setError(copy.failed), [copy.failed]);

  const busy = change.isPending || question.isPending || undo.isPending;
  const runUndo = () =>
    undo.mutate(undefined, {
      onSuccess: (response) => landed('undone', response),
      onError: failed,
    });

  if (recipe.isPending) {
    return (
      <div className={cn('space-y-1.5', className)} data-testid="recipe-bar-loading">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-5 w-1/2" />
      </div>
    );
  }
  if (!recipe.data) return null;
  const held = recipe.data;
  const readOnly = locked || !held.editable;

  return (
    <section
      className={cn('min-w-0 space-y-1.5', busy && 'opacity-80', className)}
      aria-label={copy.recipe}
      aria-busy={busy}
      data-testid="recipe-bar"
    >
      <Question
        recipe={held}
        locale={locale}
        disabled={readOnly || busy}
        onSubmit={(text) =>
          question.mutate(text, {
            onSuccess: (response) => {
              if (response.change) landed('changed', response.change);
              else if (response.needsAgent) {
                ask({ label: response.text, kind: 'ask', value: response.text });
                announce({
                  moduleId: module.id,
                  brandId,
                  kind: 'needs_agent',
                  note: { es: response.text, en: response.text },
                });
                onChanged?.({ kind: 'needs_agent', text: response.text });
                showNotice(copy.sentToAgent, false);
              }
            },
            onError: failed,
          })
        }
      />
      {held.ingredients.length > 0 && chipsLabel ? (
        <p className="pt-1 text-xs text-muted-foreground" data-testid="recipe-chips-label">
          {chipsLabel}
        </p>
      ) : null}
      {held.ingredients.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1" data-testid="recipe-chips">
          {held.ingredients.map((chip) => (
            <Chip
              key={chip.kind}
              chip={chip}
              locale={locale}
              disabled={readOnly || busy}
              onPick={(value) =>
                change.mutate(
                  { ingredient: chip.kind, value },
                  { onSuccess: (response) => landed('changed', response), onError: failed },
                )
              }
            />
          ))}
        </div>
      ) : null}
      {readOnly ? (
        <p className="text-[11px] text-muted-foreground" data-testid="recipe-read-only">
          {locked ? copy.lockedCanvas : copy.readOnly}
        </p>
      ) : null}
      <AnimatePresence initial={false}>
        {notice ? (
          <motion.div
            key={notice.id}
            role="status"
            initial={reduce ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
            data-testid="recipe-notice"
          >
            <span>{copy.changed(notice.text)}</span>
            {notice.undoable && held.canUndo ? (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
                  onClick={runUndo}
                  disabled={busy}
                  data-testid="recipe-undo"
                >
                  <Undo2 className="size-3" aria-hidden="true" />
                  {copy.undo}
                </button>
              </>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
