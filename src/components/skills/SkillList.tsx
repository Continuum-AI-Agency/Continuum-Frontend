'use client';

import type { Skill } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  Copy,
  Image,
  Layers2,
  Lock,
  MousePointerClick,
  Pencil,
  Plus,
  Type,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { filterSkills, type SurfaceFilter } from './filterSkills';
import { ArchiveButton, LibraryBrowser, LibraryDetail, LibrarySearch } from './LibraryBrowser';
import { SkillForm } from './SkillForm';

type Props = {
  brandId: string;
  skills: Skill[];
  templates: Skill[];
  onChangedAction: () => void;
  onArchiveAction: (skill: Skill) => Promise<void>;
  /** The Backend's edit roles. A viewer browses and reads; nothing here changes for them. */
  canEdit?: boolean;
};

type Editor = { kind: 'new'; seed: Skill | null } | { kind: 'edit'; id: string } | null;

const SURFACE_ICON = { copy: <Type />, visual: <Image />, both: <Layers2 /> };

// The skills browser: search and a surface filter over the brand's own skills and the
// read-only first-party library, one list beside a detail pane. The brand's skills edit in
// the pane; a library skill copies into an editable brand skill.
export function SkillList({
  brandId,
  skills,
  templates,
  onChangedAction,
  onArchiveAction,
  canEdit = true,
}: Props) {
  const uiText = useTranslations('common');
  const split = useMediaQuery('(min-width: 1024px)');
  const [query, setQuery] = useState('');
  const [surface, setSurface] = useState<SurfaceFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);

  const filtering = query.trim() !== '' || surface !== 'all';
  const ownShown = filterSkills(skills, query, surface);
  const libraryShown = filterSkills(templates, query, surface);
  const showLibrary = libraryOpen || (filtering && libraryShown.length > 0);
  const visible = [...ownShown, ...(showLibrary ? libraryShown : [])];
  // Beside the list the pane always shows something visible; under a row it waits for a pick.
  const selected =
    split && editor?.kind === 'new'
      ? null
      : (visible.find((s) => s.id === selectedId) ?? (split ? (visible[0] ?? null) : null));
  const count = (shown: number, total: number) => (filtering ? `${shown}/${total}` : `${total}`);
  const surfaceLabel = {
    copy: uiText('copy_e21f935'),
    visual: uiText('m_770d690e6d'),
    both: uiText('m_1f46983828'),
  };
  const entry = (skill: Skill) => ({
    id: skill.id,
    title: skill.name,
    badge: surfaceLabel[skill.surface],
    summary: skill.description,
    icon: SURFACE_ICON[skill.surface],
  });

  const closeEditor = () => setEditor(null);
  const saved = (skill: Skill) => {
    setEditor(null);
    setSelectedId(skill.id);
    setFlashId(skill.id);
    onChangedAction();
  };
  const newForm =
    editor?.kind === 'new' ? (
      <div className="flex flex-col gap-3">
        <h3 className="text-xl leading-tight font-semibold tracking-tight">
          {editor.seed ? uiText('skillCopyToYours') : uiText('m_a7b4904c57')}
        </h3>
        <SkillForm
          key={editor.seed?.id ?? 'blank'}
          brandId={brandId}
          seed={editor.seed}
          onCancelAction={closeEditor}
          onSavedAction={saved}
        />
      </div>
    ) : null;

  let detailKey: string | null = selected?.id ?? null;
  let detail = null;
  if (editor?.kind === 'new' && split) {
    detailKey = `new:${editor.seed?.id ?? 'blank'}`;
    detail = newForm;
  } else if (editor?.kind === 'edit' && selected?.id === editor.id) {
    detailKey = `edit:${selected.id}`;
    detail = (
      <SkillForm
        brandId={brandId}
        initial={selected}
        onCancelAction={closeEditor}
        onSavedAction={saved}
      />
    );
  } else if (selected) {
    detail = (
      <LibraryDetail
        icon={SURFACE_ICON[selected.surface]}
        title={selected.name}
        badge={surfaceLabel[selected.surface]}
        description={selected.description}
        body={selected.directives}
        tags={selected.tags}
        actions={
          !canEdit ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock aria-hidden className="size-3" />
              {uiText('skillsViewerReadOnly')}
            </span>
          ) : selected.isTemplate ? (
            <>
              <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock aria-hidden className="size-3" />
                {uiText('skillLibraryReadOnly')}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditor({ kind: 'new', seed: selected })}
              >
                <Copy aria-hidden />
                {uiText('skillCopyToYours')}
              </Button>
            </>
          ) : (
            <>
              <ArchiveButton
                name={selected.name}
                description={uiText('skillArchiveConfirm')}
                failure={uiText('skillArchiveFailed')}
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
            <ToggleGroupItem value="copy">
              <Type aria-hidden />
              {surfaceLabel.copy}
            </ToggleGroupItem>
            <ToggleGroupItem value="visual">
              <Image aria-hidden />
              {surfaceLabel.visual}
            </ToggleGroupItem>
          </ToggleGroup>
          {canEdit ? (
            <Button
              size="sm"
              disabled={editor?.kind === 'new'}
              onClick={() => setEditor({ kind: 'new', seed: null })}
            >
              <Plus aria-hidden />
              {uiText('m_a7b4904c57')}
            </Button>
          ) : null}
        </>
      }
      intro={newForm}
      groups={[
        {
          id: 'own',
          label: uiText('m_541f836df7'),
          count: count(ownShown.length, skills.length),
          entries: ownShown.map(entry),
          empty: filtering ? uiText('libraryNoMatch') : uiText('m_ca8f24a268'),
        },
        ...(templates.length > 0
          ? [
              {
                id: 'library',
                label: uiText('library_dc20b3d'),
                count: count(libraryShown.length, templates.length),
                entries: libraryShown.map(entry),
                empty: uiText('libraryNoMatch'),
                fold: { open: showLibrary, onOpenChange: setLibraryOpen },
              },
            ]
          : []),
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
        <div className="flex min-h-48 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <MousePointerClick aria-hidden className="size-5" />
          {visible.length > 0 ? uiText('skillsPickOne') : uiText('libraryNoMatch')}
        </div>
      }
    />
  );
}