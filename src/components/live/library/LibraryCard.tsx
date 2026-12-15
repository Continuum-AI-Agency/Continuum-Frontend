'use client';

// One module in the gallery: its form drawn over sample data, what it answers in one line, what
// it reads and whether the brand can read it now. "Configurar y agregar" opens the configuration.

import type { LiveLibraryEntry, LiveLocale } from '@continuum/contracts';
import { Plug, Plus, SlidersHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { platformName, say, useLibraryCopy } from './copy';
import { LibraryPreview } from './LibraryPreview';

export const INTEGRATIONS_HREF = '/settings?section=integrations';

/** The footprint a card previews at: wide modules are drawn at L so a card is not a sliver. */
const previewSize = (entry: LiveLibraryEntry) => (entry.size === 'S' ? 'M' : 'L');

export function LibraryCard({
  entry,
  locale,
  onOpen,
}: {
  entry: LiveLibraryEntry;
  locale: LiveLocale;
  onOpen: (entry: LiveLibraryEntry) => void;
}) {
  const copy = useLibraryCopy();
  const title = say(entry.title, locale);
  const reads =
    entry.needs.length === 0
      ? copy.ownData
      : copy.reads(entry.needs.map(platformName).join(' · '));
  return (
    <li
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card"
      data-testid="live-library-card"
      data-type={entry.type}
      data-connected={entry.connected}
    >
      <div className="relative h-40 border-b border-border/60 bg-muted/30 px-3 pt-3">
        <LibraryPreview
          type={entry.type}
          archetype={entry.archetype}
          title={title}
          size={previewSize(entry)}
          locale={locale}
          className={cn('h-full', !entry.connected && 'opacity-60')}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-card to-transparent" />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="min-w-0">
          <h3 className="text-sm font-medium tracking-tight text-foreground">{title}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">
            {say(entry.question, locale)}
          </p>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {entry.kind === 'executable' ? (
            <Badge variant="muted" className="h-4 px-1.5 text-[10px]">
              {copy.action}
            </Badge>
          ) : null}
          <span className="truncate">{reads}</span>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          {entry.connected ? (
            <span />
          ) : (
            <span
              className="inline-flex items-center gap-1 text-xs text-warning"
              data-testid="live-library-needs-connection"
            >
              <Plug className="size-3.5" aria-hidden="true" />
              {copy.needsConnection}
            </span>
          )}
          {entry.connected ? (
            <Button
              size="xs"
              variant="outline"
              onClick={() => onOpen(entry)}
              data-testid="live-library-open"
            >
              {entry.configurable ? <SlidersHorizontal /> : <Plus />}
              {entry.configurable ? copy.configure : copy.add}
            </Button>
          ) : (
            <Link
              href={INTEGRATIONS_HREF}
              className={buttonVariants({ size: 'xs', variant: 'ghost' })}
            >
              {copy.connect}
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}
