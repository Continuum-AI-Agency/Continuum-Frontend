'use client';

import { useLocale, useTranslations } from 'next-intl';
import { memo } from 'react';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { DocumentView } from './types';
import { describeStep, ingestPercent, kindLabel } from './types';

const TONE_INDICATOR = {
  progress: '[&_[data-slot=progress-indicator]]:bg-primary',
  success: '[&_[data-slot=progress-indicator]]:bg-emerald-500',
  error: '[&_[data-slot=progress-indicator]]:bg-destructive',
  neutral: '[&_[data-slot=progress-indicator]]:bg-muted-foreground',
} as const;

/**
 * Where a document's ingest is: the step, one forward-only bar (shadcn Progress), and a small
 * preview of what was parsed. The excerpt arrives when extraction ends (embed_document writes
 * text_excerpt at the chunking step); until then two skeleton lines hold its place, so the row
 * does not jump when it lands. Renders from the realtime row alone: no fetch of its own.
 */
export const DocumentIngestProgress = memo(function DocumentIngestProgress({
  doc,
  preview = true,
  className,
}: {
  doc: DocumentView;
  preview?: boolean;
  className?: string;
}) {
  const uiText = useTranslations('common');
  const locale = useLocale();
  const label = describeStep(doc, uiText, locale);
  const percent = ingestPercent(doc);
  const meta = [kindLabel(doc, uiText).toUpperCase()];
  if (doc.pageCount) meta.push(`${doc.pageCount} pp`);

  return (
    <div className={cn('min-w-0 space-y-1.5', className)} data-ingest={label.tone}>
      <p
        className={cn(
          'truncate text-xs',
          label.tone === 'error' ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {label.text}
      </p>
      <Progress value={percent} aria-label={label.text} className={cn('h-1', TONE_INDICATOR[label.tone])} />
      {preview && label.tone !== 'error' ? (
        doc.textExcerpt ? (
          <figure className="flex min-w-0 gap-2 rounded-md border border-border/60 bg-background/60 px-2 py-1.5">
            <span className="shrink-0 font-mono text-2xs uppercase tracking-wide text-muted-foreground">
              {meta.join(' · ')}
            </span>
            <blockquote className="line-clamp-2 min-w-0 text-xs leading-relaxed text-foreground/80">
              {doc.textExcerpt}
            </blockquote>
          </figure>
        ) : (
          <div aria-hidden className="space-y-1 rounded-md border border-border/60 px-2 py-1.5">
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2.5 w-2/3" />
          </div>
        )
      ) : null}
    </div>
  );
});
