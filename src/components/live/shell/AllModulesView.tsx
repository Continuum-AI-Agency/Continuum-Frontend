'use client';

// "All modules": every entry in the Live catalog, grouped by product, with the question each one
// answers and where its read comes from. "Add to Now" places it through the same op an agent
// uses; the Backend runs its real read, and a type with no read wired answers honestly as
// unavailable on the canvas rather than being hidden here.

import {
  LIVE_CATALOG,
  type LiveCatalogEntry,
  type LiveLocale,
  type LiveProduct,
  liveCatalogOffers,
  liveText,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Plus, Search } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToastContext } from '@/components/ui/ToastProvider';
import { Link } from '@/i18n/navigation';
import { useLiveOp } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { LiveEmpty } from '../states';

const PRODUCT_ORDER: readonly LiveProduct[] = [
  'live',
  'performance',
  'organic',
  'creative',
  'account',
  'context',
  'watchman',
];

/** The catalog speaks es and en; Portuguese readers get the Spanish copy, the closer of the two. */
export function catalogLocale(locale: string): LiveLocale {
  return locale.startsWith('es') || locale.startsWith('pt') ? 'es' : 'en';
}

export function groupCatalog(
  entries: readonly LiveCatalogEntry[],
  query: string,
  locale: LiveLocale,
): Array<{ product: LiveProduct; entries: LiveCatalogEntry[] }> {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? entries.filter((entry) =>
        [
          liveText(entry.title, locale),
          liveText(entry.question, locale),
          entry.type,
          entry.archetype,
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    : entries;
  return PRODUCT_ORDER.map((product) => ({
    product,
    entries: matches.filter((entry) => entry.product === product),
  })).filter((group) => group.entries.length > 0);
}

/** The module a place answered with: the touched module comes first in the op's answer. */
export function placedModuleIdOf(
  modules: readonly { id: string; type: string }[],
  type: string,
): string | null {
  return modules.find((module) => module.type === type)?.id ?? null;
}

/** Now, opened on one module (LiveShell scrolls to it and flashes it); Now alone without an id. */
export function nowLinkOf(moduleId: string): string {
  return moduleId ? `/dashboard?module=${encodeURIComponent(moduleId)}` : '/dashboard';
}

function EntryCard({
  entry,
  locale,
  brandId,
}: {
  entry: LiveCatalogEntry;
  locale: LiveLocale;
  brandId: string;
}) {
  const t = useTranslations('dashboard');
  const toast = useToastContext();
  const op = useLiveOp(brandId);
  // The module the add placed. Now draws a person's own modules under the shared base ("Tus
  // preguntas"), often dozens of modules down, so "Added" alone read as nothing having happened:
  // the card links to the module on Now, which scrolls to it and flashes it (LiveShell ?module=).
  const [addedId, setAddedId] = useState<string | null>(null);
  const requirement = entry.requires?.integration ?? entry.requires?.plan;
  return (
    <li
      className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card p-4"
      data-testid="live-catalog-entry"
      data-type={entry.type}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-medium tracking-tight text-foreground">
            {liveText(entry.title, locale)}
          </h3>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            {liveText(entry.question, locale)}
          </p>
        </div>
        {addedId !== null ? (
          <Link
            href={nowLinkOf(addedId)}
            className={cn(buttonVariants({ variant: 'ghost', size: 'xs' }), 'shrink-0')}
            data-testid="live-catalog-see-on-now"
          >
            <Check />
            {t('live_all_added')}
          </Link>
        ) : (
          <Button
            size="xs"
            variant="outline"
            disabled={op.isPending}
            onClick={() =>
              op.mutate(
                { canvasId: null, op: { op: 'place', module: { type: entry.type } } },
                {
                  onSuccess: (response) =>
                    setAddedId(placedModuleIdOf(response.modules, entry.type) ?? ''),
                  onError: () => toast?.show({ title: t('live_module_failed'), variant: 'error' }),
                },
              )
            }
          >
            <Plus />
            {t('live_all_add')}
          </Button>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <Badge variant="muted" className="h-4 px-1.5 text-[10px]">
          {t(`live_kind_${entry.kind}`)}
        </Badge>
        <span className="font-mono">{entry.archetype}</span>
        <span aria-hidden="true">·</span>
        <span>{entry.size}</span>
        {requirement ? (
          <>
            <span aria-hidden="true">·</span>
            <span>{t('live_all_needs', { what: requirement })}</span>
          </>
        ) : null}
      </div>
    </li>
  );
}

export function AllModulesView({ brandId }: { brandId: string }) {
  const t = useTranslations('dashboard');
  const locale = catalogLocale(useLocale());
  const [query, setQuery] = useState('');
  const groups = useMemo(
    () => groupCatalog(LIVE_CATALOG.filter(liveCatalogOffers), query, locale),
    [query, locale],
  );
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <div className="flex flex-col gap-6 pb-8" data-testid="live-all-modules">
      <div className="flex flex-col gap-3">
        <Link
          href="/dashboard"
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2 w-fit')}
        >
          <ArrowLeft className="size-3.5" />
          {t('live_all_back')}
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{t('live_all_title')}</h1>
            <p className="text-sm text-muted-foreground">{t('live_all_subtitle')}</p>
          </div>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('live_all_search')}
              aria-label={t('live_all_search')}
              className="pl-8"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {t('live_all_count', { count: total })}
        </p>
      </div>
      {groups.length === 0 ? (
        <LiveEmpty className="text-sm" inline message={t('live_all_empty')} />
      ) : null}
      {groups.map((group) => (
        <section
          key={group.product}
          className="flex flex-col gap-3"
          data-testid="live-catalog-group"
          data-product={group.product}
        >
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t(`live_product_${group.product}`)}
            <span className="ml-2 tabular-nums">{group.entries.length}</span>
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {group.entries.map((entry) => (
              <EntryCard key={entry.type} entry={entry} locale={locale} brandId={brandId} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
