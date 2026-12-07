'use client';

// <ExpiringFactPrompt> — "¿el margen sigue en 35%?". Shown on an item that is past (or near) its
// own expiry: "Sí, sigue así" confirms it (the value stands, its date moves to today); "Cambió"
// opens the inline edit. Automatic reads never ask: they re-read themselves.

import type { LiveKnowledgeItem } from '@continuum/contracts';
import { Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useConfirmKnowledge } from './api';
import { useKnowledgeCopy, useKnowledgeLocale } from './copy';

export function ExpiringFactPrompt({
  brandId,
  item,
  onChange,
  className,
}: {
  brandId: string;
  item: LiveKnowledgeItem;
  /** "It changed": the parent opens the edit. */
  onChange: () => void;
  className?: string;
}) {
  const copy = useKnowledgeCopy();
  const locale = useKnowledgeLocale();
  const confirm = useConfirmKnowledge(brandId, locale);
  if (!item.confirmPrompt) return null;
  return (
    <fieldset
      className={cn(
        'm-0 flex min-w-0 flex-col gap-2 rounded-md border border-warning/40 bg-warning/5 px-2.5 py-2',
        className,
      )}
      data-testid="expiring-fact-prompt"
      data-item-key={item.key}
      aria-label={copy.confirmTitle}
    >
      <p className="flex items-start gap-1.5 text-xs font-medium text-foreground">
        <Clock
          aria-hidden="true"
          className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300"
        />
        <span>{item.confirmPrompt[locale]}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="xs"
          variant="outline"
          disabled={confirm.isPending}
          onClick={() => confirm.mutate({ key: item.key })}
        >
          {confirm.isPending ? copy.confirming : copy.confirmYes}
        </Button>
        {item.editable ? (
          <Button size="xs" variant="ghost" onClick={onChange}>
            {copy.confirmChange}
          </Button>
        ) : null}
      </div>
      {confirm.isError ? <p className="text-xs text-destructive">{copy.saveFailed}</p> : null}
    </fieldset>
  );
}
