'use client';

// A canvas drawn as a document, in the open-canvas look (stage 4: no cards, a module is its title
// and its content, separated by space): the client link's page and the PDF print view both draw
// it. Sections come in the order the canvas reads (document.ts); each module carries its title,
// the window its figures cover and when they are true as of, and its real archetype renderer. No
// menus, no window chips, no "Cambiar esto": nothing here acts on the canvas.
//
// In `print` mode every section starts a page and a module never breaks across pages; each module
// carries the source of its figures (platform, tool, as of) as its own footnote, so whichever page
// a module lands on names the source of every figure on it.

import type { LiveModule, NarrativeData } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { ArchetypeBody } from '../archetypes/ArchetypeBody';
import { platformLabel } from '../archetypes/primitives';
import { FormsProvider } from '../forms/FormsProvider';
import { LIVE_TYPE } from '../layout/typeScale';
import { BriefHeadline } from '../now/BriefHeadline';
import {
  type CanvasDocumentSection,
  canvasDocumentOf,
  type ModuleWindow,
  moduleSourceOf,
  moduleWindowOf,
  readableTool,
} from './document';
import '../tokens.generated.css';

const SPAN: Record<string, string> = {
  S: 'md:col-span-4',
  M: 'md:col-span-6',
  L: 'md:col-span-8',
  XL: 'md:col-span-12',
};

export type CanvasDocumentMode = 'screen' | 'print';

function formatDay(value: string, locale: string): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

export function useWindowLabel() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  return (window: ModuleWindow | null): string | null => {
    if (!window) return null;
    if (window.kind === 'days') return t('live_print_window_days', { count: window.days });
    if (window.kind === 'month') {
      return window.month === 'this_month'
        ? t('live_print_window_this_month')
        : t('live_print_window_last_month');
    }
    return t('live_print_window_dates', {
      from: formatDay(window.from, locale),
      to: formatDay(window.to, locale),
    });
  };
}

/** One module's source line: platform · tool · as of. */
export function useSourceLabel() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  return (module: LiveModule): string => {
    const source = moduleSourceOf(module);
    const parts = [
      source.platform ? platformLabel(source.platform) : null,
      source.tool ? readableTool(source.tool) : t('live_print_source_continuum'),
      source.asOf ? t('live_module_as_of', { time: formatDay(source.asOf, locale) }) : null,
    ];
    return parts.filter(Boolean).join(' · ');
  };
}

export function useSectionTitle() {
  const t = useTranslations('dashboard');
  return (section: CanvasDocumentSection): string =>
    section.kind === 'kpis'
      ? t('live_section_kpis')
      : section.kind === 'lead'
        ? t('live_section_lead')
        : t(`live_section_${section.family ?? 'other'}`);
}

export function DocumentModule({ module, mode }: { module: LiveModule; mode: CanvasDocumentMode }) {
  const windowLabel = useWindowLabel();
  const sourceLabel = useSourceLabel();
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const window = windowLabel(moduleWindowOf(module));
  const asOf = module.envelope.asOf
    ? t('live_module_as_of', { time: formatDay(module.envelope.asOf, locale) })
    : null;
  const meta = [window, asOf].filter(Boolean).join(' · ');
  return (
    <article
      className={cn(
        'live-doc-module flex min-w-0 flex-col gap-2',
        SPAN[module.size],
        mode === 'print' && 'break-inside-avoid',
      )}
      data-testid="live-doc-module"
      data-module-id={module.id}
      data-module-type={module.type}
      data-archetype={module.archetype}
    >
      <header className="flex min-w-0 flex-col gap-0.5">
        <h3 className={cn(LIVE_TYPE.module, 'min-w-0')}>{module.title}</h3>
        {meta ? (
          <p className={LIVE_TYPE.note} data-testid="live-doc-module-meta">
            {meta}
          </p>
        ) : null}
      </header>
      <ArchetypeBody module={module} />
      {mode === 'print' ? (
        <p
          className={cn(LIVE_TYPE.note, 'border-t border-[var(--live-line)] pt-1')}
          data-testid="live-doc-source"
        >
          {t('live_print_source', { source: sourceLabel(module) })}
        </p>
      ) : null}
    </article>
  );
}

/** The cover: Jaina's brief over the whole document. */
export function DocumentBrief({ data }: { data: NarrativeData }) {
  return (
    <div className="@container min-w-0" data-testid="live-doc-brief">
      <BriefHeadline data={data} />
    </div>
  );
}

export type CanvasDocumentProps = {
  modules: readonly LiveModule[];
  order?: readonly string[];
  mode?: CanvasDocumentMode;
  /** Draw the brief as the document's first block (the screen page); print draws it on its cover. */
  showBrief?: boolean;
  className?: string;
};

export function CanvasDocument({
  modules,
  order,
  mode = 'screen',
  showBrief = true,
  className,
}: CanvasDocumentProps) {
  const sectionTitle = useSectionTitle();
  const document = useMemo(() => canvasDocumentOf(modules, order), [modules, order]);
  const readingOrder = useMemo(
    () => [
      ...(document.brief ? [document.brief.module] : []),
      ...document.sections.flatMap((section) => section.modules),
    ],
    [document],
  );
  const print = mode === 'print';

  return (
    <FormsProvider modules={readingOrder}>
      <div className={cn('flex min-w-0 flex-col gap-12', className)} data-testid="live-doc">
        {showBrief && document.brief ? <DocumentBrief data={document.brief.data} /> : null}
        {document.sections.map((section) => (
          <section
            key={section.key}
            aria-label={sectionTitle(section)}
            className={cn(
              'live-doc-section flex min-w-0 flex-col gap-6',
              print && 'live-print-page',
            )}
            data-testid="live-doc-section"
            data-section={section.key}
          >
            <h2 className={LIVE_TYPE.section}>{sectionTitle(section)}</h2>
            <div className="grid grid-cols-1 gap-x-8 gap-y-10 md:grid-cols-12">
              {section.modules.map((module) => (
                <DocumentModule key={module.id} module={module} mode={mode} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </FormsProvider>
  );
}
