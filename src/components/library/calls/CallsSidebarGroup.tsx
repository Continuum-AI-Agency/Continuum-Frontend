'use client';

// The Library rail's «Solo la agencia» group: «Llamadas» with how many calls the brand keeps, and
// the line that says the client never sees it. The rail shows it only on a brand with Live and to
// a role that is not the client (`callsSectionVisible`), so the client never meets the section.

import { Lock, Phone } from '@/components/icons';
import { cn } from '@/lib/utils';
import { callsCopy } from './copy';
import type { CallsLang } from './format';

/** Whether the rail offers «Llamadas»: a brand with Live, a known role, and not the client. */
export function callsSectionVisible(hasLive: boolean, role: string | null | undefined): boolean {
  return hasLive && typeof role === 'string' && role !== 'client';
}

export function CallsSidebarGroup({
  lang,
  selected,
  count,
  onOpen,
}: {
  lang: CallsLang;
  selected: boolean;
  /** The brand's calls, once known. */
  count: number | null;
  onOpen: () => void;
}) {
  const copy = callsCopy(lang);
  return (
    <div className="mt-3 border-t border-border/60 pt-3" data-testid="calls-sidebar-group">
      <div className="flex items-center gap-1.5 px-2 pb-1">
        <Lock aria-hidden="true" className="size-3 text-muted-foreground" />
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {copy.agencyOnly}
        </span>
      </div>
      <button
        type="button"
        onClick={onOpen}
        aria-current={selected ? 'page' : undefined}
        className={cn(
          'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-accent',
          selected && 'bg-accent font-medium',
        )}
      >
        <Phone
          aria-hidden="true"
          className={cn('size-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')}
        />
        <span className="truncate">{copy.sectionTitle}</span>
        {count !== null ? (
          <span
            className={cn(
              'ml-auto text-xs tabular-nums',
              selected ? 'opacity-80' : 'text-muted-foreground',
            )}
          >
            {count}
          </span>
        ) : null}
      </button>
      <p className="px-2 pt-1 text-xs text-muted-foreground">{copy.clientNeverSees}</p>
    </div>
  );
}
