'use client';

// The Module library: every module Live can really run, grouped by what it is for, each drawn in
// its own form over sample data so a person can decide whether to add it. Only entries with a read
// behind them are listed (the Backend's library route); a module the brand cannot read yet says
// "Necesita conexión" and links to the integrations instead of offering to add it. The gallery is
// still and sober: no motion at rest, the brand violet only on what is chosen.

import {
  LIVE_LIBRARY_USE_CASE_LABELS,
  LIVE_LIBRARY_USE_CASES,
  type LiveLibraryEntry,
  type LiveLibraryUseCase,
} from '@continuum/contracts';
import { ArrowLeft, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { LiveEmpty } from '../states';
import { useLiveLibrary } from './api';
import { ConfigureDialog } from './ConfigureDialog';
import { say, useLibraryCopy, useLibraryLocale } from './copy';
import { groupLibrary, matchingEntries, useCaseCounts } from './group';
import { LibraryCard } from './LibraryCard';

/** Cards a use case shows before "Ver los N", when every use case is on screen. */
export const GROUP_PREVIEW_COUNT = 6;

function Group({
  useCase,
  entries,
  expanded,
  onToggle,
  onOpen,
}: {
  useCase: LiveLibraryUseCase;
  entries: LiveLibraryEntry[];
  expanded: boolean;
  onToggle: () => void;
  onOpen: (entry: LiveLibraryEntry) => void;
}) {
  const copy = useLibraryCopy();
  const locale = useLibraryLocale();
  const shown = expanded ? entries : entries.slice(0, GROUP_PREVIEW_COUNT);
  return (
    <section
      className="flex flex-col gap-3"
      data-testid="live-library-group"
      data-use-case={useCase}
    >
      <h2 className="flex items-baseline gap-2 text-sm font-medium tracking-tight text-foreground">
        {say(LIVE_LIBRARY_USE_CASE_LABELS[useCase], locale)}
        <span className="text-xs font-normal tabular-nums text-muted-foreground">
          {entries.length}
        </span>
      </h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((entry) => (
          <LibraryCard key={entry.type} entry={entry} locale={locale} onOpen={onOpen} />
        ))}
      </ul>
      {entries.length > GROUP_PREVIEW_COUNT ? (
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={onToggle}
          data-testid="live-library-more"
        >
          {expanded ? copy.showLess : copy.showAll(entries.length)}
        </Button>
      ) : null}
    </section>
  );
}

export function LibraryView({ brandId }: { brandId: string }) {
  const copy = useLibraryCopy();
  const locale = useLibraryLocale();
  const library = useLiveLibrary(brandId, locale);
  const [query, setQuery] = useState('');
  const [useCase, setUseCase] = useState<LiveLibraryUseCase | 'all'>('all');
  const [onlyReady, setOnlyReady] = useState(true);
  const [expanded, setExpanded] = useState<ReadonlySet<LiveLibraryUseCase>>(new Set());
  const [open, setOpen] = useState<LiveLibraryEntry | null>(null);

  const entries = library.data?.entries ?? [];
  const matching = useMemo(
    () => matchingEntries(entries, { query, onlyReady, locale }),
    [entries, query, onlyReady, locale],
  );
  const counts = useMemo(() => useCaseCounts(matching), [matching]);
  const groups = useMemo(
    () => groupLibrary(entries, { query, useCase, onlyReady, locale }),
    [entries, query, useCase, onlyReady, locale],
  );
  const shownCount = groups.reduce((sum, group) => sum + group.entries.length, 0);

  const toggle = (which: LiveLibraryUseCase) =>
    setExpanded((now) => {
      const next = new Set(now);
      if (next.has(which)) next.delete(which);
      else next.add(which);
      return next;
    });

  return (
    <div className="flex flex-col gap-6 pb-8" data-testid="live-library">
      <div className="flex flex-col gap-3">
        <Link
          href="/dashboard"
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2 w-fit')}
        >
          <ArrowLeft className="size-3.5" />
          {copy.back}
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{copy.title}</h1>
            <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
          </div>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.search}
              aria-label={copy.search}
              className="pl-8"
            />
          </div>
        </div>
        <fieldset className="flex min-w-0 flex-wrap items-center gap-1.5">
          <legend className="sr-only">{copy.useCases}</legend>
          {(['all', ...LIVE_LIBRARY_USE_CASES] as const).map((option) => {
            const count =
              option === 'all' ? matching.length : counts[option as LiveLibraryUseCase];
            if (option !== 'all' && count === 0) return null;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={useCase === option}
                onClick={() => setUseCase(option)}
                data-testid="live-library-use-case"
                className={cn(
                  'rounded-full border px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  useCase === option
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border/70 text-muted-foreground hover:text-foreground',
                )}
              >
                {option === 'all' ? copy.all : say(LIVE_LIBRARY_USE_CASE_LABELS[option], locale)}
                <span className="ml-1.5 tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={onlyReady}
              onCheckedChange={(checked: boolean) => setOnlyReady(checked)}
              aria-label={copy.onlyReady}
              data-testid="live-library-ready"
            />
            <span aria-hidden="true">{copy.onlyReady}</span>
          </div>
          <p className="text-xs tabular-nums text-muted-foreground">{copy.count(shownCount)}</p>
        </div>
      </div>
      {library.isError ? (
        <div className="flex items-center gap-3 text-sm text-muted-foreground" role="alert">
          {copy.failed}
          <Button size="sm" variant="outline" onClick={() => void library.refetch()}>
            {copy.retry}
          </Button>
        </div>
      ) : null}
      {library.isPending ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="h-64 rounded-xl border border-border/60 bg-muted/30" />
          ))}
        </ul>
      ) : null}
      {library.isSuccess && groups.length === 0 ? (
        <LiveEmpty className="text-sm" inline message={copy.empty} />
      ) : null}
      {groups.map((group) => (
        <Group
          key={group.useCase}
          useCase={group.useCase}
          entries={group.entries}
          expanded={useCase !== 'all' || expanded.has(group.useCase)}
          onToggle={() => toggle(group.useCase)}
          onOpen={setOpen}
        />
      ))}
      <ConfigureDialog brandId={brandId} entry={open} onClose={() => setOpen(null)} />
    </div>
  );
}
