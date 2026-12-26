'use client';

// F04 — at most one suggestion under a module, with a button that applies it: the module's chips
// and question change (the Recipe API does the change; this hands it the suggestion). A module
// with no rule firing shows nothing at all. On a card it is one short line (the demo's piece holds
// no paragraphs): the reason, clipped, with Apply and dismiss; the whole reason and the question it
// would ask are the tooltip.

import type { LiveModuleSuggestion } from '@continuum/contracts';
import { useState } from 'react';
import { Lightbulb, X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useModuleSuggestions } from './api';
import { useSuggestCopy, useSuggestLocale } from './copy';

export type ModuleSuggestionProps = {
  brandId: string;
  /** The module the suggestion would sit under; only its id is read. */
  module: { id: string };
  /** Applies the suggestion: `suggestion.apply` carries the type, chips and question. */
  onApply: (suggestion: LiveModuleSuggestion) => void;
  className?: string;
};

export function ModuleSuggestion({ brandId, module, onApply, className }: ModuleSuggestionProps) {
  const copy = useSuggestCopy();
  const locale = useSuggestLocale();
  const suggestions = useModuleSuggestions(brandId);
  const [dismissed, setDismissed] = useState(false);
  const suggestion = suggestions.data?.suggestions.find((s) => s.moduleId === module.id);
  if (!suggestion || dismissed) return null;

  const reason = suggestion.reason[locale];
  const kind = copy.suggestionCase[suggestion.case];
  return (
    <aside
      className={cn(
        'flex min-w-0 items-center gap-1.5 rounded-md border border-dashed border-primary/30 bg-primary/5 py-0.5 pr-0.5 pl-2 text-xs',
        className,
      )}
      data-testid="module-suggestion"
      data-case={suggestion.case}
      aria-label={`${copy.suggestionLabel}: ${kind}`}
      title={`${kind}: ${reason}\n${suggestion.apply.question[locale]}`}
    >
      <Lightbulb className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span
        className="min-w-0 flex-1 truncate text-foreground/90"
        data-testid="module-suggestion-line"
      >
        {reason}
      </span>
      <Button
        size="xs"
        variant="ghost"
        className="shrink-0 text-primary"
        onClick={() => onApply(suggestion)}
        data-testid="module-suggestion-apply"
      >
        {copy.apply}
      </Button>
      <Button
        size="icon-xs"
        variant="ghost"
        className="shrink-0"
        onClick={() => setDismissed(true)}
        aria-label={copy.dismiss}
        data-testid="module-suggestion-dismiss"
      >
        <X className="size-3" />
      </Button>
    </aside>
  );
}
