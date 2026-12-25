'use client';

// Admin "View as": pick a brand, state a reason, read its Planner week. Each load is one call to
// admin-view-as, which writes one audit row with the reason before returning any data.

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Spinner } from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { fuzzyMatches } from '@/lib/search/fuzzy';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { ViewAsWeekGrid } from './ViewAsWeekGrid';
import {
  type EdgeInvoker,
  listViewAsBrands,
  loadViewAsWeek,
  shiftWeek,
  type ViewAsBrand,
  type ViewAsWeek,
} from './viewAsClient';

const MAX_BRAND_OPTIONS = 20;
const MAX_REASON_LENGTH = 500;

export function ViewAsWorkspace({ client }: { client?: EdgeInvoker }) {
  const t = useTranslations('admin');
  const edge = useMemo<EdgeInvoker>(() => client ?? createSupabaseBrowserClient(), [client]);

  const [brands, setBrands] = useState<ViewAsBrand[] | null>(null);
  const [brandsError, setBrandsError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [brand, setBrand] = useState<ViewAsBrand | null>(null);
  const [reason, setReason] = useState('');
  const [week, setWeek] = useState<ViewAsWeek | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listViewAsBrands(edge)
      .then((list) => {
        if (!cancelled) setBrands(list);
      })
      .catch((error: unknown) => {
        console.error('[ViewAs] brand list failed', error);
        if (!cancelled) setBrandsError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [edge]);

  const options = useMemo(() => {
    if (!brands) return [];
    const trimmed = query.trim();
    const matches = trimmed
      ? brands.filter((b) => b.id === trimmed || fuzzyMatches([b.name, b.id], trimmed))
      : brands;
    return matches.slice(0, MAX_BRAND_OPTIONS);
  }, [brands, query]);

  const trimmedReason = reason.trim();
  const canLoad = Boolean(brand) && trimmedReason.length > 0 && !loading;

  async function load(weekStart: string | null) {
    if (!brand || !trimmedReason) return;
    setLoading(true);
    setLoadError(null);
    const result = await loadViewAsWeek(edge, {
      brandId: brand.id,
      reason: trimmedReason,
      weekStart,
    });
    setLoading(false);
    if (result.ok) setWeek(result.week);
    else {
      setWeek(null);
      setLoadError(result.message);
    }
  }

  function selectBrand(next: ViewAsBrand) {
    setBrand(next);
    setQuery(next.name);
    setWeek(null);
    setLoadError(null);
  }

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <div className="flex gap-3 rounded-lg border bg-muted/30 p-3 text-sm">
        <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium text-foreground">{t('viewAs.readOnlyNotice')}</p>
          <p className="text-muted-foreground">{t('viewAs.description')}</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="view-as-brand">{t('viewAs.brandLabel')}</Label>
          <Input
            id="view-as-brand"
            value={query}
            placeholder={t('viewAs.brandSearchPlaceholder')}
            onChange={(event) => {
              setQuery(event.target.value);
              setBrand(null);
            }}
            autoComplete="off"
          />
          {brandsError ? (
            <p role="alert" className="text-sm text-destructive">
              {t('viewAs.brandsLoadFailed')}: {brandsError}
            </p>
          ) : brands === null ? (
            <p className="text-sm text-muted-foreground">{t('viewAs.brandsLoading')}</p>
          ) : brand ? null : options.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('viewAs.noBrandsMatch')}</p>
          ) : (
            <ul
              className="max-h-56 overflow-y-auto rounded-md border"
              aria-label={t('viewAs.brandLabel')}
            >
              {options.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    className="flex w-full flex-col items-start px-3 py-1.5 text-left text-sm hover:bg-muted"
                    onClick={() => selectBrand(option)}
                  >
                    <span>{option.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">{option.id}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="view-as-reason">{t('viewAs.reasonLabel')}</Label>
          <Textarea
            id="view-as-reason"
            value={reason}
            maxLength={MAX_REASON_LENGTH}
            placeholder={t('viewAs.reasonPlaceholder')}
            onChange={(event) => setReason(event.target.value)}
            required
          />
          <Button type="button" disabled={!canLoad} onClick={() => void load(null)}>
            {loading ? <Spinner className="size-4 animate-spin" aria-hidden /> : null}
            {loading ? t('viewAs.loading') : t('viewAs.load')}
          </Button>
        </div>
      </div>

      {loadError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t('viewAs.loadFailed')}</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      {week ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canLoad}
              aria-label={t('viewAs.previousWeek')}
              onClick={() => void load(shiftWeek(week.week.start, -1))}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <h2 className="text-sm font-semibold">
              {week.brand.name ?? week.brand.id} ·{' '}
              {t('viewAs.weekOf', { start: week.week.start, timeZone: week.brand.timeZone })}
            </h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canLoad}
              aria-label={t('viewAs.nextWeek')}
              onClick={() => void load(shiftWeek(week.week.start, 1))}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
          {week.truncated ? (
            <p className="text-sm text-muted-foreground">{t('viewAs.truncated')}</p>
          ) : null}
          {week.mediaSigningFailedBuckets.length > 0 ? (
            <p className="text-sm text-destructive">
              {t('viewAs.signingFailed', { buckets: week.mediaSigningFailedBuckets.join(', ') })}
            </p>
          ) : null}
          <ViewAsWeekGrid week={week} />
        </section>
      ) : null}
    </div>
  );
}
