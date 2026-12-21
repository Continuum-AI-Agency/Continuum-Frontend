'use client';

// Who placed a module, in the four words a person recognises: Jaina, MCP, Persona, Setup (and
// Agente for the other automatic writers). `OriginTally` sums a layer by origin and, when repeated
// MCP modules were folded (overload.ts), says how many and lets the person see them all.

import {
  LIVE_ORIGIN_TAG_LABELS,
  type LiveModule,
  type LiveOriginTag,
  liveOriginTag,
} from '@continuum/contracts';
import { cn } from '@/lib/utils';
import { libraryLocaleOf, say } from './copy';
import { originTally } from './overload';
import { useLocale } from 'next-intl';

export function OriginTag({
  origin,
  count,
  className,
}: {
  origin: LiveModule['origin'] | LiveOriginTag;
  count?: number;
  className?: string;
}) {
  const locale = libraryLocaleOf(useLocale());
  const tag: LiveOriginTag =
    origin in LIVE_ORIGIN_TAG_LABELS ? (origin as LiveOriginTag) : liveOriginTag(origin as LiveModule['origin']);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-muted/70 px-1.5 py-px text-[10.5px] leading-4 text-muted-foreground',
        className,
      )}
      data-testid="live-origin-tag"
      data-origin-tag={tag}
    >
      {say(LIVE_ORIGIN_TAG_LABELS[tag], locale)}
      {count !== undefined ? <span className="tabular-nums">{count}</span> : null}
    </span>
  );
}

const FOLD_COPY = {
  es: {
    folded: (n: number) => `${n} ${n === 1 ? 'módulo repetido' : 'módulos repetidos'} de MCP agrupados`,
    showAll: 'Ver todos',
    group: 'Agrupar',
    by: 'Origen',
  },
  en: {
    folded: (n: number) => `${n} repeated MCP ${n === 1 ? 'module' : 'modules'} grouped`,
    showAll: 'Show all',
    group: 'Group',
    by: 'Origin',
  },
};

export function OriginTally({
  modules,
  hidden,
  expanded,
  onToggle,
  className,
}: {
  modules: readonly LiveModule[];
  /** Modules folded away (0: nothing folded). */
  hidden: number;
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const locale = libraryLocaleOf(useLocale());
  const copy = FOLD_COPY[locale];
  const tally = originTally(modules);
  if (tally.length === 0) return null;
  return (
    <div
      className={cn('flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground', className)}
      data-testid="live-origin-tally"
    >
      <span className="sr-only">{copy.by}</span>
      {tally.map(({ tag, count }) => (
        <OriginTag key={tag} origin={tag} count={count} />
      ))}
      {hidden > 0 || expanded ? (
        <>
          <span aria-hidden="true">·</span>
          {hidden > 0 && !expanded ? <span>{copy.folded(hidden)}</span> : null}
          <button
            type="button"
            className="rounded underline-offset-2 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            onClick={onToggle}
            data-testid="live-origin-fold-toggle"
          >
            {expanded ? copy.group : copy.showAll}
          </button>
        </>
      ) : null}
    </div>
  );
}
