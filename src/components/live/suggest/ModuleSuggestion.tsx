'use client';

// F04 — at most one suggestion under a module, with a button that applies it: the module's chips
// and question change (the Recipe API does the change; this hands it the suggestion). A module
// with no rule firing shows nothing at all.

import type { LiveModuleSuggestion } from '@continuum/contracts';
import { Lightbulb, X } from 'lucide-react';
import { useState } from 'react';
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

  return (
    <aside
      className={cn(
        'flex items-start gap-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-2.5 py-2',
        className,
      )}
      data-testid="module-suggestion"
      data-case={suggestion.case}
      aria-label={`${copy.suggestionLabel}: ${copy.suggestionCase[suggestion.case]}`}
    >
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-primary">{copy.suggestionCase[suggestion.case]}</p>
        <p className="text-sm leading-snug text-foreground/90">{suggestion.reason[locale]}</p>
        <p className="mt-0.5 text-xs italic text-muted-foreground">
          {suggestion.apply.question[locale]}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="sm"
          variant="outline"
          onClick={() => onApply(suggestion)}
          data-testid="module-suggestion-apply"
        >
          {copy.apply}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={() => setDismissed(true)}
          aria-label={copy.dismiss}
          data-testid="module-suggestion-dismiss"
        >
          <X className="size-3.5" />
        </Button>
      </div>
    </aside>
  );
}
