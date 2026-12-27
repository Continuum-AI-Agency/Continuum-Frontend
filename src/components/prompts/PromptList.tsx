'use client';

import type { Prompt } from '@continuum/contracts';
import { MessageSquareText, MousePointerClick, Pencil, Plus } from '@/components/icons';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { matchesQuery } from '@/components/skills/filterSkills';
import {
  ArchiveButton,
  LibraryBrowser,
  LibraryDetail,
  LibrarySearch,
} from '@/components/skills/LibraryBrowser';
import { Button } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { PromptForm } from './PromptForm';

type Props = {
  brandId: string;
  prompts: Prompt[];
  onChangedAction: () => void;
  onArchiveAction: (prompt: Prompt) => Promise<void>;
  /** The Backend's edit roles. A viewer browses and reads; nothing here changes for them. */
  canEdit?: boolean;
};

type Editor = { kind: 'new' } | { kind: 'edit'; id: string } | null;

// The prompt browser, built like the skills browser. Unlike skills there is no
// first-party template tier: a prompt is whatever this brand decided is worth typing twice.
export function PromptList({
  brandId,
  prompts,
  onChangedAction,
  onArchiveAction,
  canEdit = true,
}: Props) {
  const uiText = useTranslations('common');
  const split = useMediaQuery('(min-width: 1024px)');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [flashId, setFlashId] = useState<string | null>(null);

  const shown = prompts.filter((p) =>
    matchesQuery([p.name, p.description ?? '', p.category, p.body, ...p.tags], query),
  );
  const selected =
    split && editor?.kind === 'new'
      ? null
      : (shown.find((p) => p.id === selectedId) ?? (split ? (shown[0] ?? null) : null));

  const closeEditor = () => setEditor(null);
  const saved = (prompt: Prompt) => {
    setEditor(null);
    setSelectedId(prompt.id);
    setFlashId(prompt.id);
    onChangedAction();
  };
  const newForm =
    editor?.kind === 'new' ? (
      <div className="flex flex-col gap-3">
        <h3 className="text-xl leading-tight font-semibold tracking-tight">
          {uiText('m_65fbfed212')}
        </h3>
        <PromptForm brandId={brandId} onCancelAction={closeEditor} onSavedAction={saved} />
      </div>
    ) : null;

  let detailKey: string | null = selected?.id ?? null;
  let detail = null;
  if (editor?.kind === 'new' && split) {
    detailKey = 'new';
    detail = newForm;
  } else if (editor?.kind === 'edit' && selected?.id === editor.id) {
    detailKey = `edit:${selected.id}`;
    detail = (
      <PromptForm
        brandId={brandId}
        initial={selected}
        onCancelAction={closeEditor}
        onSavedAction={saved}
      />
    );
  } else if (selected) {
    detail = (
      <LibraryDetail
        icon={<MessageSquareText />}
        title={selected.name}
        badge={selected.category}
        description={selected.description}
        body={selected.body}
        tags={selected.tags}
        actions={
          !canEdit ? null : (
            <>
              <ArchiveButton
                name={selected.name}
                description={uiText('promptArchiveConfirm')}
                failure={uiText('promptArchiveFailed')}
                onArchiveAction={() => onArchiveAction(selected)}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditor({ kind: 'edit', id: selected.id })}
              >
                <Pencil aria-hidden />
                {uiText('edit')}
              </Button>
            </>
          )
        }
      />
    );
  }

  return (
    <LibraryBrowser
      toolbar={
        <>
          {prompts.length > 0 && (
            <LibrarySearch value={query} onChange={setQuery} label={uiText('promptsSearch')} />
          )}
          {canEdit ? (
            <Button
              size="sm"
              className="ml-auto"
              disabled={editor?.kind === 'new'}
              onClick={() => setEditor({ kind: 'new' })}
            >
              <Plus aria-hidden />
              {uiText('m_65fbfed212')}
            </Button>
          ) : null}
        </>
      }
      intro={newForm}
      groups={[
        {
          id: 'prompts',
          label: uiText('m_ac149837ff'),
          count: query.trim() ? `${shown.length}/${prompts.length}` : `${prompts.length}`,
          entries: shown.map((prompt) => ({
            id: prompt.id,
            title: prompt.name,
            badge: prompt.category,
            summary: prompt.description ?? prompt.body,
            icon: <MessageSquareText />,
          })),
          empty: prompts.length === 0 ? uiText('m_1570ea1831') : uiText('libraryNoMatch'),
        },
      ]}
      query={query}
      selectedId={selected?.id ?? null}
      onSelect={(id) => {
        setSelectedId(id);
        closeEditor();
      }}
      flashId={flashId}
      detailKey={detailKey}
      detail={detail}
      emptyDetail={
        <div className="flex min-h-32 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <MousePointerClick aria-hidden className="size-5" />
          {prompts.length === 0 ? uiText('m_1570ea1831') : uiText('promptsPickOne')}
        </div>
      }
    />
  );
}