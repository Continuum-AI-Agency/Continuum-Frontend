'use client';

// The planner's Trash: drafts a person deleted, kept 30 days and restorable exactly as they were.
import type { TrashedDraft } from '@continuum/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import * as React from 'react';
import { RotateCcw } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { listTrashedDrafts, restoreDrafts } from '@/lib/organic/drafts-trash';
import { organicPlatformLabel } from '@/lib/organic/platforms';

type PlannerTrashSheetProps = {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Rows came back: the planner refetches so their cards reappear. */
  onRestored: (draftIds: string[]) => void;
};

type LoadState =
  | { phase: 'loading' }
  | { phase: 'error' }
  | { phase: 'ready'; drafts: TrashedDraft[]; retentionDays: number };

export function PlannerTrashSheet({
  brandId,
  open,
  onOpenChange,
  onRestored,
}: PlannerTrashSheetProps) {
  const t = useTranslations('organic');
  const format = useFormatter();
  const [state, setState] = React.useState<LoadState>({ phase: 'loading' });
  const [restoring, setRestoring] = React.useState<ReadonlySet<string>>(new Set());

  const load = React.useCallback(async () => {
    setState({ phase: 'loading' });
    try {
      const result = await listTrashedDrafts(brandId);
      setState({ phase: 'ready', drafts: result.drafts, retentionDays: result.retentionDays });
    } catch {
      setState({ phase: 'error' });
    }
  }, [brandId]);

  React.useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const restore = async (draftIds: string[]) => {
    if (draftIds.length === 0) return;
    setRestoring(new Set(draftIds));
    try {
      const { restored } = await restoreDrafts(brandId, draftIds);
      const back = new Set(restored);
      setState((current) =>
        current.phase === 'ready'
          ? { ...current, drafts: current.drafts.filter((draft) => !back.has(draft.id)) }
          : current,
      );
      if (restored.length > 0) onRestored(restored);
    } catch {
      setState({ phase: 'error' });
    } finally {
      setRestoring(new Set());
    }
  };

  const formatDay = (iso: string | null) =>
    iso
      ? format.dateTime(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric' })
      : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col gap-3 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t('draftsTrash.trashTitle')}</SheetTitle>
          <SheetDescription>
            {t('draftsTrash.trashDescription', {
              days: state.phase === 'ready' ? state.retentionDays : 30,
            })}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pb-4">
          {state.phase === 'loading' ? (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {t('draftsTrash.loading')}
            </p>
          ) : null}
          {state.phase === 'error' ? (
            <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
              <p role="alert">{t('draftsTrash.loadError')}</p>
              <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
                {t('draftsTrash.retry')}
              </Button>
            </div>
          ) : null}
          {state.phase === 'ready' && state.drafts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('draftsTrash.empty')}</p>
          ) : null}
          {state.phase === 'ready' && state.drafts.length > 0 ? (
            <>
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={restoring.size > 0}
                  onClick={() => void restore(state.drafts.map((draft) => draft.id))}
                >
                  <RotateCcw data-icon="inline-start" />
                  {t('draftsTrash.restoreAll', { count: state.drafts.length })}
                </Button>
              </div>
              <ul className="flex flex-col gap-2" aria-label={t('draftsTrash.trashTitle')}>
                {state.drafts.map((draft) => {
                  const scheduled = formatDay(draft.scheduled_date);
                  const purge = formatDay(draft.purge_at);
                  return (
                    <li
                      key={draft.id}
                      className="flex items-start justify-between gap-3 rounded-md border px-3 py-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-medium text-foreground">
                          {draft.platform
                            ? organicPlatformLabel(draft.platform)
                            : t('draftsTrash.noPlatform')}
                          {scheduled ? (
                            <span className="text-muted-foreground"> · {scheduled}</span>
                          ) : null}
                        </p>
                        <p className="line-clamp-2 text-sm text-muted-foreground">
                          {draft.caption ?? t('draftsTrash.noCaption')}
                        </p>
                        {purge ? (
                          <p className="text-xs text-muted-foreground">
                            {t('draftsTrash.purgesOn', { date: purge })}
                          </p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={restoring.size > 0}
                        aria-label={t('draftsTrash.restoreOneAria', {
                          caption: draft.caption ?? t('draftsTrash.noCaption'),
                        })}
                        onClick={() => void restore([draft.id])}
                      >
                        {t('draftsTrash.restore')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
