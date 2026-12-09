'use client';

// F39 — "El modo presentación muestra un Module por pantalla con su frase de lectura." and "Los
// Canvases fijados se convierten en una narrativa para la reunión."
//
// Full screen, one module per screen in the canvas's order, each with its title and its reading
// sentence (contracts `livePresentationSlides`), at the expert or the client level. Arrow keys,
// Page Up / Page Down and Space move; Escape leaves. On a frozen snapshot the level is the one it
// was frozen at (`levelLocked`).

import {
  type LiveExplainLevel,
  type LiveModule,
  livePresentationSlides,
} from '@continuum/contracts';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ArchetypeBody } from '@/components/live/archetypes';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { formatWhen, useShareCopy, useShareLocale } from './copy';

export type PresentationModeProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  modules: readonly LiveModule[];
  /** The canvas's module order. */
  order?: readonly string[];
  initialLevel?: LiveExplainLevel;
  /** A snapshot is presented as it was frozen: no level switch. */
  levelLocked?: boolean;
  /** When the data was frozen (snapshots). */
  frozenAt?: string;
};

export function PresentationMode({
  open,
  onClose,
  title,
  modules,
  order,
  initialLevel = 'expert',
  levelLocked = false,
  frozenAt,
}: PresentationModeProps) {
  const copy = useShareCopy();
  const locale = useShareLocale();
  const [level, setLevel] = useState<LiveExplainLevel>(initialLevel);
  const [index, setIndex] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const slides = useMemo(
    () => livePresentationSlides(modules, { level, locale, ...(order ? { order } : {}) }),
    [modules, level, locale, order],
  );
  const total = slides.length;
  const current = slides[Math.min(index, Math.max(0, total - 1))];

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
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
      event.preventDefault();
      go(1);
    } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
      event.preventDefault();
      go(-1);
    }
  };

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
      data-level={level}
      data-slide={total > 0 ? index + 1 : 0}
      data-slides={total}
    >
      <header className="flex items-center gap-3 border-b border-border/60 px-4 py-2 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          {frozenAt ? (
            <p className="text-[11px] text-muted-foreground">
              {copy.frozenAt(formatWhen(frozenAt, locale))}
            </p>
          ) : null}
        </div>
        {levelLocked ? null : (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            aria-label={copy.explainLabel}
            value={level}
            onValueChange={(value) => {
              const next: string = value;
              if (next === 'expert' || next === 'client') setLevel(next);
            }}
          >
            <ToggleGroupItem value="expert" className="h-7 px-2 text-xs">
              {copy.expert}
            </ToggleGroupItem>
            <ToggleGroupItem value="client" className="h-7 px-2 text-xs">
              {copy.client}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={copy.presentClose}
          onClick={onClose}
          data-testid="live-presentation-close"
        >
          <X />
        </Button>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-10 sm:py-10">
        {current ? (
          <article
            className="mx-auto flex w-full max-w-5xl flex-col gap-4"
            data-testid="live-presentation-slide"
            data-module-type={current.module.type}
          >
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{current.title}</h2>
            {current.reading ? (
              <p
                className="text-base text-muted-foreground sm:text-lg"
                data-testid="live-presentation-reading"
              >
                {current.reading}
              </p>
            ) : null}
            <div className="rounded-xl border border-border/60 bg-card p-4 sm:p-6">
              <ArchetypeBody module={current.module} size="XL" />
            </div>
          </article>
        ) : (
          <p className="m-auto text-sm text-muted-foreground">{copy.presentEmpty}</p>
        )}
      </main>

      <footer className="flex items-center justify-between gap-3 border-t border-border/60 px-4 py-2 sm:px-6">
        <Button variant="outline" size="sm" onClick={() => go(-1)} disabled={index === 0}>
          <ChevronLeft />
          {copy.presentPrevious}
        </Button>
        <span className={cn('text-xs tabular-nums text-muted-foreground')} aria-live="polite">
          {total > 0 ? copy.presentCounter(index + 1, total) : ''}
        </span>
        <Button variant="outline" size="sm" onClick={() => go(1)} disabled={index >= total - 1}>
          {copy.presentNext}
          <ChevronRight />
        </Button>
      </footer>
    </div>
  );
}
