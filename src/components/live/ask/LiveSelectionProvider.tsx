'use client';

// Señalar y preguntar (F05). The provider owns the one selection Live can hold (a part of one
// module), draws the floating "Preguntar sobre esto" field next to it, and — when the person asks —
// hands the composer the selection as structured context through LIVE_ASK_EVENT. Nothing here
// reads data or calls the Backend: what a question is scoped to is the Backend's job
// (POST /api/live/ask/scope), done when the agent or the composer places the answer.

import type { LiveModule, LiveSelectionElement } from '@continuum/contracts';
import { type FormEvent, type ReactNode, useCallback, useMemo, useState } from 'react';
import { Send, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { LiveSelectionContext, type LiveSelectionContextValue } from './context';
import { type AskLocale, askCopyFor, useAskLocale } from './copy';
import {
  askEventDetail,
  buildSelection,
  dispatchAsk,
  elementId,
  type LiveAskEventDetail,
  MAX_SELECTED_ELEMENTS,
  toggleElement,
} from './selection';

type Held = { module: LiveModule; elements: LiveSelectionElement[]; anchor: Element };

export type LiveSelectionProviderProps = {
  children: ReactNode;
  /** Language of the field and of the context line; defaults to the UI locale. */
  locale?: AskLocale;
  /** Also told about every question (the event is dispatched either way). */
  onAsk?: (detail: LiveAskEventDetail) => void;
};

/** A chart's own instants are sr-only rows: the field belongs next to the module, not at the page's corner. */
function anchorFor(element: Element): Element {
  const box = element.getBoundingClientRect();
  if (box.width >= 2 && box.height >= 2) return element;
  return element.closest('[data-archetype]') ?? element;
}

export function LiveSelectionProvider({ children, locale, onAsk }: LiveSelectionProviderProps) {
  const uiLocale = useAskLocale();
  const language = locale ?? uiLocale;
  const copy = askCopyFor(language);
  const [held, setHeld] = useState<Held | null>(null);
  const [question, setQuestion] = useState('');
  const [invalid, setInvalid] = useState(false);

  const clear = useCallback(() => {
    setHeld(null);
    setQuestion('');
    setInvalid(false);
  }, []);

  const select = useCallback<LiveSelectionContextValue['select']>(
    (module, elements, anchor, additive) => {
      setInvalid(false);
      setHeld((current) => {
        const sameModule = current !== null && current.module.id === module.id;
        let next: LiveSelectionElement[];
        if (additive && sameModule) {
          next = elements.reduce<LiveSelectionElement[]>((acc, element) => {
            const present = acc.some((held) => elementId(held) === elementId(element));
            return present
              ? toggleElement(acc, element)
              : [...acc, element].slice(-MAX_SELECTED_ELEMENTS);
          }, current.elements);
        } else if (
          sameModule &&
          current.elements.length === elements.length &&
          elements.every((element) =>
            current.elements.some((held) => elementId(held) === elementId(element)),
          )
        ) {
          next = []; // pointing again at exactly what is selected takes it away
        } else {
          next = [...elements].slice(-MAX_SELECTED_ELEMENTS);
        }
        return next.length === 0 ? null : { module, elements: next, anchor: anchorFor(anchor) };
      });
    },
    [],
  );

  const value = useMemo<LiveSelectionContextValue>(
    () => ({
      select,
      isSelected: (moduleId, element) =>
        held?.module.id === moduleId &&
        held.elements.some((candidate) => elementId(candidate) === elementId(element)),
    }),
    [held, select],
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!held || question.trim().length === 0) return;
    const selection = buildSelection(held.module, held.elements, question);
    if (!selection) {
      setInvalid(true);
      return;
    }
    const detail = askEventDetail(selection, language);
    dispatchAsk(detail);
    onAsk?.(detail);
    clear();
  };

  return (
    <LiveSelectionContext.Provider value={value}>
      {children}
      <Popover
        open={held !== null}
        onOpenChange={(open, details) => {
          if (open) return;
          // Pointing at another mark is a selection, not a dismissal: its own click decides.
          const target = (details as { event?: Event } | undefined)?.event?.target;
          if (target instanceof Element && target.closest('[data-live-select]')) return;
          clear();
        }}
      >
        {held ? (
          <PopoverContent
            align="start"
            anchor={held.anchor}
            className="w-80 p-3"
            data-testid="live-ask-field"
            side="top"
            sideOffset={8}
          >
            <form className="flex flex-col gap-2" onSubmit={submit}>
              <div className="flex items-center justify-between gap-2">
                <label className="font-medium text-xs" htmlFor="live-ask-input">
                  {copy.askAboutThis}
                </label>
                <Button
                  aria-label={copy.clear}
                  onClick={clear}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
              <p
                className="truncate text-muted-foreground text-xs"
                data-testid="live-ask-selected"
                title={held.elements.map((e) => e.label).join(' · ')}
              >
                {held.elements.length === 1
                  ? (held.elements[0]?.label ?? '')
                  : `${copy.selected(held.elements.length)} · ${held.elements.map((e) => e.label).join(' · ')}`}
              </p>
              <div className="flex items-center gap-2">
                <Input
                  autoFocus
                  id="live-ask-input"
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder={copy.askAboutThis}
                  value={question}
                />
                <Button
                  aria-label={copy.submit}
                  disabled={question.trim().length === 0}
                  size="icon"
                  type="submit"
                >
                  <Send aria-hidden="true" className="size-4" />
                </Button>
              </div>
              {invalid ? (
                <p className="text-destructive text-xs" role="alert">
                  {copy.invalid}
                </p>
              ) : null}
            </form>
          </PopoverContent>
        ) : null}
      </Popover>
    </LiveSelectionContext.Provider>
  );
}
