'use client';

import type { Skill } from '@continuum/contracts';
import { Archive, ChevronRight, Lock, Pencil, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Item } from '@/components/ui/item';

type Props = {
  skills: Skill[];
  templates: Skill[];
  onNewAction: () => void;
  onEditAction: (skill: Skill) => void;
  onArchiveAction: (skill: Skill) => Promise<void> | void;
};

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </p>
  );
}

function SurfaceBadge({ surface }: { surface: Skill['surface'] }) {
  const tUi = useTranslations('common');

  const label =
    surface === 'visual'
      ? tUi('m_770d690e6d')
      : surface === 'both'
        ? tUi('m_1f46983828')
        : tUi('copy_e21f935');
  return (
    <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </span>
  );
}

// Browse list for the skills browser: the brand's own skills (editable /
// archivable) and the read-only first-party library.
export function SkillList({
  skills,
  templates,
  onNewAction,
  onEditAction,
  onArchiveAction,
}: Props) {
  const uiText = useTranslations('common');
  const [archivingId, setArchivingId] = useState<string | null>(null);

  async function archive(skill: Skill) {
    setArchivingId(skill.id);
    try {
      await onArchiveAction(skill);
    } finally {
      setArchivingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button variant="default" size="sm" className="w-full justify-center" onClick={onNewAction}>
        <Plus className="h-3.5 w-3.5" />
        {uiText('m_a7b4904c57')}
      </Button>

      <div className="flex flex-col gap-1.5">
        <SectionLabel>{uiText('m_541f836df7')}</SectionLabel>
        {skills.length === 0 ? (
          <p className="px-0.5 text-sm text-muted-foreground">{uiText('m_ca8f24a268')}</p>
        ) : (
          skills.map((skill) => (
            <Item
              key={skill.id}
              variant="outline"
              size="xs"
              className="flex-nowrap items-start justify-between"
            >
              <button
                type="button"
                onClick={() => onEditAction(skill)}
                className="min-w-0 flex-1 text-left"
              >
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{skill.name}</span>
                  <SurfaceBadge surface={skill.surface} />
                </span>
                {skill.description && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {skill.description}
                  </span>
                )}
              </button>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label={uiText('m_a9abc6a7cc', { v0: String(skill.name) })}
                  onClick={() => onEditAction(skill)}
                  className="rounded p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={uiText('m_d1d13bc9f9', { v0: String(skill.name) })}
                  disabled={archivingId === skill.id}
                  onClick={() => archive(skill)}
                  className="rounded p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-40"
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              </div>
            </Item>
          ))
        )}
      </div>

      {templates.length > 0 && (
        // The library is long and read-only, so it starts folded under its count.
        <Collapsible className="flex flex-col gap-1.5">
          <CollapsibleTrigger className="group/library flex items-center gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronRight
              aria-hidden
              className="size-3.5 text-muted-foreground transition-transform group-data-[panel-open]/library:rotate-90"
            />
            <span className="text-xs font-medium text-muted-foreground">
              {uiText('library_dc20b3d')} ({templates.length})
            </span>
          </CollapsibleTrigger>
          <CollapsibleContent className="flex flex-col gap-1.5">
            {templates.map((skill) => (
              <Item
                key={skill.id}
                render={<button type="button" onClick={() => onEditAction(skill)} />}
                variant="outline"
                size="xs"
                className="flex-nowrap items-start justify-between border-dashed text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{skill.name}</span>
                    <SurfaceBadge surface={skill.surface} />
                  </span>
                  {skill.description && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {skill.description}
                    </span>
                  )}
                </span>
                <Lock className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground/70" />
              </Item>
            ))}
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
