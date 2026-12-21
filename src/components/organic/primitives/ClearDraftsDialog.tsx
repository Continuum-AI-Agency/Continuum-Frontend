'use client';

// "Clear drafts": move the brand's drafts (all, a date range, or some platforms) to Trash in one
// step. Preview first, so the person sees the count; approved, scheduled and published posts are
// never drafts and are never cleared.
import {
  type ClearableDraftRow,
  type DraftClearFilterInput,
  PUBLISH_PLATFORM_LABELS,
  PUBLISH_PLATFORM_ORDER,
  type PublishPlatform,
  type TrashDraftsResponse,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  confirmClearDrafts,
  dayRangeToClearBounds,
  previewClearDrafts,
} from '@/lib/organic/drafts-trash';

type ClearScope = 'all' | 'range' | 'platforms';

type ClearDraftsDialogProps = {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Drafts moved to Trash: the planner drops their cards and offers Undo. */
  onCleared: (result: TrashDraftsResponse) => void;
};

type Preview =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'error' }
  | { phase: 'ready'; filter: DraftClearFilterInput; drafts: ClearableDraftRow[]; count: number };

const PREVIEW_LIST_LIMIT = 5;

export function buildClearFilter(
  scope: ClearScope,
  range: { from: string; to: string },
  platforms: readonly PublishPlatform[],
): DraftClearFilterInput | null {
  if (scope === 'all') return {};
  if (scope === 'range') {
    if (!range.from && !range.to) return null;
    if (range.from && range.to && range.from > range.to) return null;
    return dayRangeToClearBounds(range.from || null, range.to || null);
  }
  return platforms.length > 0 ? { platforms: [...platforms] } : null;
}

export function ClearDraftsDialog({
  brandId,
  open,
  onOpenChange,
  onCleared,
}: ClearDraftsDialogProps) {
  const t = useTranslations('organic');
  const idPrefix = React.useId();
  const [scope, setScope] = React.useState<ClearScope>('all');
  const [range, setRange] = React.useState({ from: '', to: '' });
  const [platforms, setPlatforms] = React.useState<PublishPlatform[]>([]);
  const [preview, setPreview] = React.useState<Preview>({ phase: 'idle' });
  const [confirming, setConfirming] = React.useState(false);
  const [confirmError, setConfirmError] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setPreview({ phase: 'idle' });
      setConfirmError(false);
    }
  }, [open]);

  const filter = buildClearFilter(scope, range, platforms);

  const runPreview = async () => {
    if (!filter) return;
    setPreview({ phase: 'loading' });
    setConfirmError(false);
    try {
      const result = await previewClearDrafts(brandId, filter);
      setPreview({ phase: 'ready', filter, drafts: result.drafts, count: result.count });
    } catch {
      setPreview({ phase: 'error' });
    }
  };

  const confirm = async () => {
    if (preview.phase !== 'ready' || preview.drafts.length === 0) return;
    setConfirming(true);
    setConfirmError(false);
    try {
      const result = await confirmClearDrafts(
        brandId,
        preview.filter,
        preview.drafts.map((draft) => draft.id),
      );
      onCleared(result);
      onOpenChange(false);
    } catch {
      setConfirmError(true);
    } finally {
      setConfirming(false);
    }
  };

  const changeScope = (next: ClearScope) => {
    setScope(next);
    setPreview({ phase: 'idle' });
  };

  const togglePlatform = (platform: PublishPlatform, checked: boolean) => {
    setPlatforms((current) =>
      checked ? [...new Set([...current, platform])] : current.filter((item) => item !== platform),
    );
    setPreview({ phase: 'idle' });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('draftsTrash.clearTitle')}</DialogTitle>
          <DialogDescription>{t('draftsTrash.clearDescription', { days: 30 })}</DialogDescription>
        </DialogHeader>

        <RadioGroup
          value={scope}
          onValueChange={(value) => changeScope(value as ClearScope)}
          aria-label={t('draftsTrash.scopeLabel')}
          className="gap-2"
        >
          <Label className="flex items-center gap-2 font-normal">
            <RadioGroupItem value="all" />
            {t('draftsTrash.scopeAll')}
          </Label>
          <Label className="flex items-center gap-2 font-normal">
            <RadioGroupItem value="range" />
            {t('draftsTrash.scopeRange')}
          </Label>
          <Label className="flex items-center gap-2 font-normal">
            <RadioGroupItem value="platforms" />
            {t('draftsTrash.scopePlatforms')}
          </Label>
        </RadioGroup>

        {scope === 'range' ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${idPrefix}-from`}>{t('draftsTrash.rangeFrom')}</Label>
              <Input
                id={`${idPrefix}-from`}
                type="date"
                value={range.from}
                onChange={(event) => {
                  setRange((current) => ({ ...current, from: event.target.value }));
                  setPreview({ phase: 'idle' });
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${idPrefix}-to`}>{t('draftsTrash.rangeTo')}</Label>
              <Input
                id={`${idPrefix}-to`}
                type="date"
                value={range.to}
                onChange={(event) => {
                  setRange((current) => ({ ...current, to: event.target.value }));
                  setPreview({ phase: 'idle' });
                }}
              />
            </div>
          </div>
        ) : null}

        {scope === 'platforms' ? (
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">{t('draftsTrash.scopePlatforms')}</legend>
            {PUBLISH_PLATFORM_ORDER.map((platform) => (
              <Label key={platform} className="flex items-center gap-2 font-normal">
                <Checkbox
                  checked={platforms.includes(platform)}
                  onCheckedChange={(checked) => togglePlatform(platform, checked === true)}
                />
                {PUBLISH_PLATFORM_LABELS[platform]}
              </Label>
            ))}
          </fieldset>
        ) : null}

        <div aria-live="polite" className="space-y-2 text-sm">
          {preview.phase === 'loading' ? (
            <p className="text-muted-foreground">{t('draftsTrash.counting')}</p>
          ) : null}
          {preview.phase === 'error' ? (
            <p role="alert" className="text-destructive">
              {t('draftsTrash.previewError')}
            </p>
          ) : null}
          {preview.phase === 'ready' ? (
            <>
              <p className="font-medium text-foreground">
                {t('draftsTrash.previewCount', { count: preview.count })}
              </p>
              {preview.drafts.length > 0 ? (
                <ul className="space-y-1 text-muted-foreground">
                  {preview.drafts.slice(0, PREVIEW_LIST_LIMIT).map((draft) => (
                    <li key={draft.id} className="line-clamp-1">
                      {draft.caption ?? t('draftsTrash.noCaption')}
                    </li>
                  ))}
                  {preview.drafts.length > PREVIEW_LIST_LIMIT ? (
                    <li>
                      {t('draftsTrash.previewMore', {
                        count: preview.drafts.length - PREVIEW_LIST_LIMIT,
                      })}
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </>
          ) : null}
          {confirmError ? (
            <p role="alert" className="text-destructive">
              {t('draftsTrash.clearError')}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{t('draftsTrash.untouchedNote')}</p>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('draftsTrash.cancel')}
          </Button>
          {preview.phase === 'ready' && preview.drafts.length > 0 ? (
            <Button
              type="button"
              variant="destructive"
              disabled={confirming}
              onClick={() => void confirm()}
            >
              {t('draftsTrash.confirmClear', { count: preview.drafts.length })}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!filter || preview.phase === 'loading'}
              onClick={() => void runPreview()}
            >
              {t('draftsTrash.countDrafts')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
