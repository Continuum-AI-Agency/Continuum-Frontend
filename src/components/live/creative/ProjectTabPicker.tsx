'use client';

// "¿En qué pestaña lo armo?" (owner decision 2026-12-28; mockup creative-screens/c1-pestana.png):
// whenever a creative is asked for, Jaina asks which project tab it goes in. The chips are the
// brand's project tabs plus "Proyecto nuevo" (named after Jaina's suggestion, or typed). Picking
// one announces it (events.ts `live:project-selected`); the chat then sends that tab's room with
// every turn, so the selected tab is the one that changes and switching never breaks the thread.
//
// Mounted by LiveChat once the organic Jaina branch lands (it owns the chat and the turn
// contract); until then the dev harness renders it.

import type { LiveLocale, LiveProject } from '@continuum/contracts';
import { useState } from 'react';
import { Plus, Spinner, WandSparkles } from '@/components/icons';
import { liveProjectFailureOf } from '@/lib/live/projectFailure';
import { useCreateLiveProject, useLiveProjects } from '@/lib/live/projects';
import { cn } from '@/lib/utils';
import { useLiveCanvasLocale } from '../shell/LiveLocaleProvider';
import { creativeCopyFor } from './copy';
import { announceProjectSelected } from './events';

const CHIP =
  'inline-flex h-[30px] max-w-full cursor-pointer items-center gap-[6px] whitespace-nowrap rounded-full border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[11px] text-[13px] font-medium text-[var(--live-chrome-ink)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--live-chrome-accent)] disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:size-[14px] [&_svg]:stroke-[1.75] [&_svg]:text-[var(--live-chrome-accent)] max-sm:h-[44px]';
const SUGGESTED =
  'border-[var(--live-chrome-accent)] shadow-[0_0_0_3px_var(--live-chrome-accent-soft)]';

export type ProjectTabPickerViewProps = {
  locale: LiveLocale;
  projects: LiveProject[];
  /** Jaina's name for a new project ("Promo enero"); without it the chip asks for one. */
  suggestedName: string | null;
  creating?: boolean;
  error?: string | null;
  onPickProject: (project: LiveProject) => void;
  onCreate: (name: string) => void;
};

export function ProjectTabPickerView({
  locale,
  projects,
  suggestedName,
  creating = false,
  error = null,
  onPickProject,
  onCreate,
}: ProjectTabPickerViewProps) {
  const copy = creativeCopyFor(locale).picker;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(suggestedName ?? '');
  const submit = () => {
    const trimmed = name.trim();
    if (trimmed) onCreate(trimmed);
  };
  return (
    <div className="grid gap-[8px]" data-testid="project-tab-picker">
      <p className="m-0 text-[14px] leading-[1.45] font-semibold">{copy.question}</p>
      <p className="m-0 -mt-[2px] text-[12.5px] leading-[1.45] text-[var(--live-chrome-ink-muted)]">
        {copy.sub}
      </p>
      <div className="flex flex-wrap gap-[6px]">
        <button
          type="button"
          className={cn(CHIP, suggestedName && SUGGESTED)}
          disabled={creating}
          onClick={() => (suggestedName ? onCreate(suggestedName) : setNaming(true))}
          data-testid="project-tab-picker-new"
        >
          {creating ? (
            <Spinner aria-hidden="true" className="animate-spin" />
          ) : (
            <Plus aria-hidden="true" />
          )}
          <span className="truncate">
            {suggestedName ? copy.fresh(suggestedName) : copy.freshBlank}
          </span>
          {suggestedName ? (
            <small className="text-[10.5px] font-semibold text-[var(--live-chrome-accent-ink)]">
              {copy.suggested}
            </small>
          ) : null}
        </button>
        {projects.map((project) => (
          <button
            key={project.canvasId}
            type="button"
            className={CHIP}
            disabled={creating}
            onClick={() => onPickProject(project)}
            data-testid="project-tab-picker-project"
            data-canvas-id={project.canvasId}
          >
            <WandSparkles aria-hidden="true" />
            <span className="truncate">{project.name}</span>
          </button>
        ))}
      </div>
      {naming && !suggestedName ? (
        <form
          className="flex flex-wrap gap-[6px]"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <input
            className="h-[30px] min-w-0 flex-1 rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[9px] text-[13px] text-[var(--live-chrome-ink)] outline-none focus-visible:border-[var(--live-chrome-accent)]"
            value={name}
            maxLength={120}
            placeholder={copy.namePlaceholder}
            onChange={(event) => setName(event.target.value)}
            data-testid="project-tab-picker-name"
          />
          <button
            type="submit"
            className={cn(CHIP, SUGGESTED)}
            disabled={creating || !name.trim()}
            data-testid="project-tab-picker-make"
          >
            {copy.make}
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="m-0 text-[12px] text-[var(--live-chrome-bad)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The picker wired to the brand's project tabs; announces the tab picked or made. */
export function ProjectTabPicker({
  brandId,
  suggestedName,
  chosen = null,
  fallbackLocale = 'es',
}: {
  brandId: string;
  suggestedName: string | null;
  /** The tab already chosen: the picker folds to it. */
  chosen?: { name: string; created: boolean } | null;
  fallbackLocale?: LiveLocale;
}) {
  const locale = useLiveCanvasLocale(fallbackLocale);
  const { picker: copy, fold } = creativeCopyFor(locale);
  const projects = useLiveProjects(brandId, !chosen);
  const create = useCreateLiveProject(brandId);
  const [error, setError] = useState<string | null>(null);
  if (chosen) {
    return (
      <p
        className="m-0 flex items-center gap-[6px] text-[12.5px] leading-[1.45] text-[var(--live-chrome-ink-muted)]"
        data-testid="project-tab-chosen"
      >
        <WandSparkles
          aria-hidden="true"
          className="size-[14px] shrink-0 text-[var(--live-chrome-accent)]"
        />
        <span className="truncate">
          {fold.tab} · {chosen.name}
          {chosen.created ? ` · ${fold.fresh}` : ''}
        </span>
      </p>
    );
  }
  return (
    <ProjectTabPickerView
      locale={locale}
      projects={projects.data ?? []}
      suggestedName={suggestedName}
      creating={create.isPending}
      error={error}
      onPickProject={(project) => announceProjectSelected({ project, created: false })}
      onCreate={(name) => {
        setError(null);
        create.mutate(name, {
          onSuccess: ({ project }) => announceProjectSelected({ project, created: true }),
          onError: (failure) => {
            const { live } = liveProjectFailureOf(failure);
            setError(
              live === 'canvas_room_limit'
                ? copy.roomLimit
                : live === 'not_deployed'
                  ? copy.unavailable
                  : copy.failed,
            );
          },
        });
      }}
    />
  );
}
