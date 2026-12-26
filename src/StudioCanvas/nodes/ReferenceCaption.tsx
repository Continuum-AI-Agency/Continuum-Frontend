import { useTranslations } from 'next-intl';
import { CircleCheck, RotateCw, Spinner, SquarePen } from '@/components/icons';
import { Button } from '@/components/ui/button';
import type { ImageNodeData, MediaAttribution } from '../types';
import { referenceStatusBadge } from './referenceStatusBadge';

export function PhotoCredit({ credit }: { credit: MediaAttribution }) {
  const t = useTranslations('studio');
  return (
    <div className="nodrag nopan truncate text-muted-foreground">
      <a
        href={credit.photographerUrl}
        target="_blank"
        rel="noreferrer noopener"
        className="hover:underline"
      >
        {credit.photographerName}
      </a>
      {t('unsplashCreditOn')}
      <a
        href={credit.sourceUrl}
        target="_blank"
        rel="noreferrer noopener"
        className="hover:underline"
      >
        Unsplash
      </a>
    </div>
  );
}

export function ReferenceCaption({
  fileName,
  referenceStatus,
  hasMarkup,
  attribution,
  onRetry,
}: Pick<ImageNodeData, 'fileName' | 'referenceStatus' | 'hasMarkup' | 'attribution'> & {
  onRetry: () => void;
}) {
  const t = useTranslations('studio');
  const badge = referenceStatusBadge(referenceStatus, t);
  if (!fileName && !badge && !hasMarkup && !attribution) return null;
  return (
    <div
      data-slot="reference-caption"
      className="absolute inset-x-0 bottom-full mb-2 text-xs text-muted-foreground"
    >
      {attribution && <PhotoCredit credit={attribution} />}
      <div className="flex items-center gap-1.5">
        {fileName && (
          <span className="reference-detail min-w-0 flex-1 truncate" title={fileName}>
            {fileName}
          </span>
        )}
        {hasMarkup && (
          <span className="reference-detail inline-flex items-center gap-1">
            <SquarePen className="size-3 shrink-0" aria-hidden />
            {t('marked_up_fd4d094c')}
          </span>
        )}
        {badge?.tone === 'ready' && (
          <span className="reference-detail inline-flex items-center gap-1">
            <CircleCheck className="size-3 shrink-0 text-success" aria-hidden />
            {badge.label}
          </span>
        )}
        {badge?.tone === 'processing' && (
          <span role="status" className="inline-flex items-center gap-1">
            <Spinner className="size-3 motion-safe:animate-spin" />
            {badge.label}
          </span>
        )}
        {badge?.tone === 'error' && (
          <Button
            type="button"
            size="xs"
            variant="destructive"
            className="nodrag nopan"
            title={t('upload_failed_try_again_eb575f9b')}
            onClick={onRetry}
          >
            <RotateCw aria-hidden />
            <span>{badge.label}</span> · {t('retry_942087cc')}
          </Button>
        )}
      </div>
    </div>
  );
}
