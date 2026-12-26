'use client';

// F39 — "El modo presentación muestra un Module por pantalla con su frase de lectura." and "Los
// Canvases fijados se convierten en una narrativa para la reunión." Reworked 2026-12-14 ("present
// mode is very basic"):
//
//   - one module per slide, or one section per slide (Jaina's brief as the cover, then the
//     canvas's sections as the page reads them) — presentationDeck.ts;
//   - every slide says where it is: the canvas's title, the section, the module's title and the
//     window its figures cover ("Periodo: últimos 30 días"), and the reading sentence;
//   - sized for a room: the module fills the screen's height, titles a step up, the canvas's own
//     type scale and calm surface (no motion at rest);
//   - "Solo lo que ve el cliente" leaves out what a client must not see (contracts
//     liveIsClientSafe). A client link's snapshot is already cleaned, so it presents cleaned with
//     no switch (`clientSafe` forced on);
//   - keys: → / PageDown / Space next, ← / PageUp previous, Home / End first and last, Escape
//     leaves. One way of writing for everyone (owner decision): no expert / client wording.

import type { LiveModule } from '@continuum/contracts';
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Rows3, Square, X } from '@/components/icons';
import { ArchetypeBody } from '@/components/live/archetypes/ArchetypeBody';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { useNavCopy } from '../canvases/navCopy';
import { FormsProvider } from '../forms/FormsProvider';
import { LIVE_TYPE } from '../layout/typeScale';
import { DocumentBrief, DocumentModule, useSectionTitle, useWindowLabel } from './CanvasDocument';
import { formatWhen, useShareCopy, useShareLocale } from './copy';
import { moduleWindowOf } from './document';
import { type PresentationSlide, type PresentBy, presentationDeckOf } from './presentationDeck';
import '../tokens.generated.css';

export type PresentationModeProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  modules: readonly LiveModule[];
  /** The canvas's module order. */
  order?: readonly string[];
  /** When the data was frozen (snapshots). */
  frozenAt?: string;
  /** Present only what a client may see, with no switch to turn it off (a client link). */
  clientSafe?: boolean;
};

const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ']);
const PREVIOUS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp']);

export function PresentationMode({
  open,
  onClose,
  title,
  modules,
  order,
  frozenAt,
  clientSafe: forcedClientSafe = false,
}: PresentationModeProps) {
  const copy = useShareCopy();
  const nav = useNavCopy();
  const locale = useShareLocale();
  const sectionTitle = useSectionTitle();
  const windowLabel = useWindowLabel();
  const [index, setIndex] = useState(0);
  const [by, setBy] = useState<PresentBy>('module');
  const [chosenClientSafe, setClientSafe] = useState(false);
  const clientSafe = forcedClientSafe || chosenClientSafe;
  const root = useRef<HTMLDivElement>(null);
  const clientSafeId = useId();
  const slides = useMemo(
    () => presentationDeckOf(modules, { by, clientSafe, locale, ...(order ? { order } : {}) }),
    [modules, by, clientSafe, locale, order],
  );
  const total = slides.length;
  const current = slides[Math.min(index, Math.max(0, total - 1))];
  const sections = useMemo(
    () => [...new Set(slides.flatMap((slide) => slideSection(slide) ?? []))],
    [slides],
  );

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    root.current?.focus();
  }, [open]);
  useEffect(() => {
    if (index > 0 && index >= total) setIndex(Math.max(0, total - 1));
  }, [index, total]);

  if (!open) return null;
  const go = (step: number) =>
    setIndex((value) => Math.min(Math.max(0, value + step), Math.max(0, total - 1)));
  const regroup = (next: PresentBy) => {
    setBy(next);
    setIndex(0);
    root.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // A switch or button keeps its own Space / Enter.
    const onControl =
      event.target instanceof HTMLElement &&
      event.target !== root.current &&
      event.target.closest('button, [role="switch"]');
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (NEXT.has(event.key) && !(onControl && event.key === ' ')) {
      event.preventDefault();
      go(1);
    } else if (PREVIOUS.has(event.key)) {
      event.preventDefault();
      go(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setIndex(Math.max(0, total - 1));
    }
  };
  const currentSection = current ? slideSection(current) : null;
  const sectionNumber = currentSection ? sections.indexOf(currentSection) + 1 : 0;

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={`${copy.presentTitle}: ${title}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none"
      data-testid="live-presentation"
      data-slide={total > 0 ? index + 1 : 0}
      data-slides={total}
      data-by={by}
      data-client-safe={clientSafe ? 'true' : 'false'}
    >
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/60 px-4 py-2.5 sm:px-8">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" data-testid="live-presentation-canvas">
            {title}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {[
              frozenAt ? copy.frozenAt(formatWhen(frozenAt, locale)) : null,
              currentSection && sections.length > 0
                ? `${sectionTitle(currentSection)} · ${nav.presentSection(sectionNumber, sections.length)}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <fieldset className="flex items-center rounded-md border border-border/60 p-0.5">
          <legend className="sr-only">{copy.presentTitle}</legend>
          <Button
            variant={by === 'module' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 px-2 text-xs"
            aria-pressed={by === 'module'}
            onClick={() => regroup('module')}
            data-testid="live-presentation-by-module"
          >
            <Square />
            {nav.presentByModule}
          </Button>
          <Button
            variant={by === 'section' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 px-2 text-xs"
            aria-pressed={by === 'section'}
            onClick={() => regroup('section')}
            data-testid="live-presentation-by-section"
          >
            <Rows3 />
            {nav.presentBySection}
          </Button>
        </fieldset>
        {forcedClientSafe ? null : (
          <div
            className="flex items-center gap-2 text-xs text-muted-foreground"
            title={nav.presentClientSafeHint}
          >
            <Switch
              id={clientSafeId}
              checked={chosenClientSafe}
              onCheckedChange={(checked) => {
                setClientSafe(checked);
                setIndex(0);
              }}
              data-testid="live-presentation-client-safe"
            />
            <label htmlFor={clientSafeId}>{nav.presentClientSafe}</label>
          </div>
        )}
        <Button
          variant="ghost"
          size="sm"
          aria-label={copy.presentClose}
          onClick={onClose}
          data-testid="live-presentation-close"
        >
          <X />
          {copy.presentClose}
        </Button>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-12 sm:py-10">
        {current ? (
          <Slide slide={current} windowLabel={windowLabel} sectionTitle={sectionTitle} />
        ) : (
          <p className="m-auto text-sm text-muted-foreground">{copy.presentEmpty}</p>
        )}
      </main>

      <footer className="flex items-center justify-between gap-3 border-t border-border/60 px-4 py-2 sm:px-8">
        <Button variant="outline" size="sm" onClick={() => go(-1)} disabled={index === 0}>
          <ChevronLeft />
          {copy.presentPrevious}
        </Button>
        <span className="flex flex-col items-center text-xs tabular-nums text-muted-foreground">
          <span aria-live="polite" data-testid="live-presentation-counter">
            {total > 0 ? copy.presentCounter(index + 1, total) : ''}
          </span>
          <span className="hidden text-[10.5px] sm:inline">{nav.presentKeys}</span>
        </span>
        <Button variant="outline" size="sm" onClick={() => go(1)} disabled={index >= total - 1}>
          {copy.presentNext}
          <ChevronRight />
        </Button>
      </footer>
    </div>
  );
}

const slideSection = (slide: PresentationSlide) => (slide.kind === 'brief' ? null : slide.section);

function Slide({
  slide,
  windowLabel,
  sectionTitle,
}: {
  slide: PresentationSlide;
  windowLabel: ReturnType<typeof useWindowLabel>;
  sectionTitle: ReturnType<typeof useSectionTitle>;
}) {
  const nav = useNavCopy();
  if (slide.kind === 'brief') {
    return (
      <article
        className="m-auto flex w-full max-w-5xl flex-col"
        data-testid="live-presentation-slide"
        data-slide-kind="brief"
      >
        <DocumentBrief data={slide.data} />
      </article>
    );
  }
  if (slide.kind === 'section') {
    return (
      <FormsProvider modules={slide.section.modules}>
        <article
          className="mx-auto flex w-full max-w-6xl flex-col gap-8"
          data-testid="live-presentation-slide"
          data-slide-kind="section"
          data-section={slide.section.key}
        >
          <h2 className={cn(LIVE_TYPE.page)}>{sectionTitle(slide.section)}</h2>
          <div className="grid grid-cols-1 gap-x-10 gap-y-12 md:grid-cols-12">
            {slide.section.modules.map((module) => (
              <DocumentModule key={module.id} module={module} mode="screen" />
            ))}
          </div>
        </article>
      </FormsProvider>
    );
  }
  const window = windowLabel(moduleWindowOf(slide.module));
  return (
    <FormsProvider modules={[slide.module]}>
      <article
        className="mx-auto flex min-h-full w-full max-w-6xl flex-col gap-5"
        data-testid="live-presentation-slide"
        data-slide-kind="module"
        data-module-type={slide.module.type}
      >
        <div className="flex flex-col gap-1.5">
          {slide.section ? (
            <p className="text-xs font-medium uppercase tracking-wide text-primary">
              {sectionTitle(slide.section)}
            </p>
          ) : null}
          <h2 className={cn(LIVE_TYPE.page)}>{slide.title}</h2>
          {window ? (
            <p className={LIVE_TYPE.note} data-testid="live-presentation-window">
              {nav.presentWindow(window)}
            </p>
          ) : null}
          {slide.reading ? (
            <p
              className="max-w-3xl text-base text-muted-foreground sm:text-lg"
              data-testid="live-presentation-reading"
            >
              {slide.reading}
            </p>
          ) : null}
        </div>
        <div className="flex min-h-[50vh] flex-1 flex-col [&>*]:flex-1">
          <ArchetypeBody module={slide.module} size="XL" />
        </div>
      </article>
    </FormsProvider>
  );
}
