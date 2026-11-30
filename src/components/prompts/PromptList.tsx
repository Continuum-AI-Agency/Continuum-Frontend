'use client';

import type { Prompt } from '@continuum/contracts';
import { Archive, Pencil, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Item } from '@/components/ui/item';

type Props = {
  prompts: Prompt[];
  onNewAction: () => void;
  onEditAction: (prompt: Prompt) => void;
  onArchiveAction: (prompt: Prompt) => Promise<void> | void;
};

// Browse list for the prompt library. Unlike skills there is no first-party template
// tier — a prompt is whatever this brand decided is worth typing twice.
export function PromptList({ prompts, onNewAction, onEditAction, onArchiveAction }: Props) {
  const tUi = useTranslations('common');

  const [archivingId, setArchivingId] = useState<string | null>(null);

  async function archive(prompt: Prompt) {
    setArchivingId(prompt.id);
    try {
      await onArchiveAction(prompt);
    } finally {
      setArchivingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button variant="default" size="sm" className="w-full justify-center" onClick={onNewAction}>
        <Plus className="h-3.5 w-3.5" />
        {tUi('m_65fbfed212')}
      </Button>

      <div className="flex flex-col gap-1.5">
        <p className="px-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {tUi('m_ac149837ff')}
        </p>
        {prompts.length === 0 ? (
          <p className="px-0.5 text-sm text-muted-foreground">{tUi('m_1570ea1831')}</p>
        ) : (
          prompts.map((prompt) => (
            <Item
              key={prompt.id}
              variant="outline"
              size="xs"
              className="flex-nowrap items-start justify-between"
            >
              <button
                type="button"
                onClick={() => onEditAction(prompt)}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate text-sm font-medium">{prompt.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {prompt.description ?? prompt.body}
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label={tUi('m_a9abc6a7cc', { v0: String(prompt.name) })}
                  onClick={() => onEditAction(prompt)}
                  className="rounded p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={tUi('m_d1d13bc9f9', { v0: String(prompt.name) })}
                  disabled={archivingId === prompt.id}
                  onClick={() => archive(prompt)}
                  className="rounded p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-40"
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              </div>
            </Item>
          ))
        )}
      </div>
    </div>
  );
}
