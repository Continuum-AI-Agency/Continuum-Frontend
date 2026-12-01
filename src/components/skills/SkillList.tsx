'use client';

import type { Skill } from '@continuum/contracts';
import { ChevronRight, CopyPlus, Lock, Pencil, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Item } from '@/components/ui/item';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { filterSkills, type SurfaceFilter } from './filterSkills';
import {
  ArchiveButton,
  LibraryPreview,
  LibraryRow,
  LibraryRows,
  LibrarySearch,
} from './LibraryBrowser';
import { SkillForm } from './SkillForm';

type Props = {
  brandId: string;
  skills: Skill[];
  templates: Skill[];
  onChangedAction: () => void;
  onArchiveAction: (skill: Skill) => Promise<void>;
};

type Editor = { kind: 'new'; seed: Skill | null } | { kind: 'edit'; id: string } | null;

// The skills browser: search and a surface filter over the brand's own skills and the
// read-only first-party library. A row opens in place to show its directives; the
// brand's own skills edit in place, and a library skill can be copied into an
// editable brand skill. One row is open at a time.
export function SkillList({ brandId, skills, templates, onChangedAction, onArchiveAction }: Props) {
  const uiText = useTranslations('common');
  const [query, setQuery] = useState('');
  const [surface, setSurface] = useState<SurfaceFilter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const filtering = query.trim() !== '' || surface !== 'all';
  const ownShown = filterSkills(skills, query, surface);
  const libraryShown = filterSkills(templates, query, surface);
  const count = (shown: number, total: number) => (filtering ? `${shown}/${total}` : `${total}`);
  const surfaceLabel = {
    copy: uiText('copy_e21f935'),
    visual: uiText('m_770d690e6d'),
    both: uiText('m_1f46983828'),
  };
  const closeEditor = () => setEditor(null);
  const saved = () => {
    closeEditor();
    onChangedAction();
  };
  const startNew = (seed: Skill | null) => {
    setOpenId(null);
    setEditor({ kind: 'new', seed });
  };

  const row = (skill: Skill) => (
    <LibraryRow
      key={skill.id}
      title={skill.name}
      badge={surfaceLabel[skill.surface]}
      summary={skill.description}
      open={openId === skill.id}
      onOpenChange={(open) => {
        setOpenId(open ? skill.id : null);
        if (editor?.kind === 'edit') closeEditor();
      }}
    >
      {editor?.kind === 'edit' && editor.id === skill.id ? (
        <SkillForm
          brandId={brandId}
          initial={skill}
          onCancelAction={closeEditor}
          onSavedAction={saved}
        />
      ) : (
        <LibraryPreview description={skill.description} body={skill.directives} tags={skill.tags}>
          {skill.isTemplate ? (
            <>
              <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock aria-hidden className="size-3" />
                {uiText('skillLibraryReadOnly')}
              </span>
              <Button variant="outline" size="sm" onClick={() => startNew(skill)}>
                <CopyPlus aria-hidden />
                {uiText('skillCopyToYours')}
              </Button>
            </>
          ) : (
            <>
              <ArchiveButton
                name={skill.name}
                description={uiText('skillArchiveConfirm')}
                failure={uiText('skillArchiveFailed')}
                onArchiveAction={() => onArchiveAction(skill)}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditor({ kind: 'edit', id: skill.id })}
              >
                <Pencil aria-hidden />
                {uiText('edit')}
              </Button>
            </>
          )}
        </LibraryPreview>
      )}
    </LibraryRow>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <LibrarySearch value={query} onChange={setQuery} label={uiText('skillsSearch')} />
        <ToggleGroup
          aria-label={uiText('skillSurface')}
          variant="outline"
          size="sm"
          spacing={0}
          value={surface}
          onValueChange={(next) => setSurface((next || 'all') as SurfaceFilter)}
        >
          <ToggleGroupItem value="all">{uiText('all_a52ace4')}</ToggleGroupItem>
          <ToggleGroupItem value="copy">{surfaceLabel.copy}</ToggleGroupItem>
          <ToggleGroupItem value="visual">{surfaceLabel.visual}</ToggleGroupItem>
        </ToggleGroup>
        <Button size="sm" disabled={editor?.kind === 'new'} onClick={() => startNew(null)}>
          <Plus aria-hidden />
          {uiText('m_a7b4904c57')}
        </Button>
      </div>

      {editor?.kind === 'new' && (
        <Item variant="outline" className="block p-4">
          <SkillForm
            key={editor.seed?.id ?? 'blank'}
            brandId={brandId}
            seed={editor.seed}
            onCancelAction={closeEditor}
            onSavedAction={saved}
          />
        </Item>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-medium text-muted-foreground">
          {uiText('m_541f836df7')} ({count(ownShown.length, skills.length)})
        </h3>
        {ownShown.length > 0 ? (
          <LibraryRows>{ownShown.map(row)}</LibraryRows>
        ) : (
          <p className="text-sm text-muted-foreground">
            {filtering ? uiText('libraryNoMatch') : uiText('m_ca8f24a268')}
          </p>
        )}
      </section>

      {templates.length > 0 && (
        // The library is long and read-only, so it starts folded; a search with hits opens it.
        <Collapsible
          open={libraryOpen || (filtering && libraryShown.length > 0)}
          onOpenChange={setLibraryOpen}
          className="flex flex-col gap-2"
        >
          <CollapsibleTrigger className="group/library flex w-fit items-center gap-1 rounded-md text-left text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronRight
              aria-hidden
              className="size-3.5 transition-transform group-data-[panel-open]/library:rotate-90"
            />
            {uiText('library_dc20b3d')} ({count(libraryShown.length, templates.length)})
          </CollapsibleTrigger>
          <CollapsibleContent>
            {libraryShown.length > 0 ? (
              <LibraryRows>{libraryShown.map(row)}</LibraryRows>
            ) : (
              <p className="text-sm text-muted-foreground">{uiText('libraryNoMatch')}</p>
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
