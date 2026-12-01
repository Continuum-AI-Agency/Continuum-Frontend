'use client';

import type { Prompt } from '@continuum/contracts';
import { Pencil, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { matchesQuery } from '@/components/skills/filterSkills';
import {
  ArchiveButton,
  LibraryPreview,
  LibraryRow,
  LibraryRows,
  LibrarySearch,
} from '@/components/skills/LibraryBrowser';
import { Button } from '@/components/ui/button';
import { Item } from '@/components/ui/item';
import { PromptForm } from './PromptForm';

type Props = {
  brandId: string;
  prompts: Prompt[];
  onChangedAction: () => void;
  onArchiveAction: (prompt: Prompt) => Promise<void>;
};

type Editor = { kind: 'new' } | { kind: 'edit'; id: string } | null;

// The prompt browser, built like the skills browser. Unlike skills there is no
// first-party template tier: a prompt is whatever this brand decided is worth typing twice.
export function PromptList({ brandId, prompts, onChangedAction, onArchiveAction }: Props) {
  const uiText = useTranslations('common');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor>(null);

  const shown = prompts.filter((p) =>
    matchesQuery([p.name, p.description ?? '', p.category, p.body, ...p.tags], query),
  );
  const closeEditor = () => setEditor(null);
  const saved = () => {
    closeEditor();
    onChangedAction();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {prompts.length > 0 && (
          <LibrarySearch value={query} onChange={setQuery} label={uiText('promptsSearch')} />
        )}
        <Button
          size="sm"
          className="ml-auto"
          disabled={editor?.kind === 'new'}
          onClick={() => {
            setOpenId(null);
            setEditor({ kind: 'new' });
          }}
        >
          <Plus aria-hidden />
          {uiText('m_65fbfed212')}
        </Button>
      </div>

      {editor?.kind === 'new' && (
        <Item variant="outline" className="block p-4">
          <PromptForm brandId={brandId} onCancelAction={closeEditor} onSavedAction={saved} />
        </Item>
      )}

      {prompts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{uiText('m_1570ea1831')}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{uiText('libraryNoMatch')}</p>
      ) : (
        <LibraryRows>
          {shown.map((prompt) => (
            <LibraryRow
              key={prompt.id}
              title={prompt.name}
              badge={prompt.category}
              summary={prompt.description ?? prompt.body}
              open={openId === prompt.id}
              onOpenChange={(open) => {
                setOpenId(open ? prompt.id : null);
                if (editor?.kind === 'edit') closeEditor();
              }}
            >
              {editor?.kind === 'edit' && editor.id === prompt.id ? (
                <PromptForm
                  brandId={brandId}
                  initial={prompt}
                  onCancelAction={closeEditor}
                  onSavedAction={saved}
                />
              ) : (
                <LibraryPreview
                  description={prompt.description}
                  body={prompt.body}
                  tags={prompt.tags}
                >
                  <ArchiveButton
                    name={prompt.name}
                    description={uiText('promptArchiveConfirm')}
                    failure={uiText('promptArchiveFailed')}
                    onArchiveAction={() => onArchiveAction(prompt)}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditor({ kind: 'edit', id: prompt.id })}
                  >
                    <Pencil aria-hidden />
                    {uiText('edit')}
                  </Button>
                </LibraryPreview>
              )}
            </LibraryRow>
          ))}
        </LibraryRows>
      )}
    </div>
  );
}
