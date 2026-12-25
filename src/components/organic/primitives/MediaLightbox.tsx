'use client';
import { useTranslations } from 'next-intl';

// Enlarge-and-act surface for post-preview creatives. Clicking a blueprint frame
// or a realized slide opens this dialog with the creative shown large plus
// contextual actions (Generate / Use your own for blueprints; Replace / Remove
// for realized slides). The actions are supplied by the parent, which owns the
// generate/placement handlers — this component only presents and navigates.

import Image from 'next/image';
import { type ReactNode, useState } from 'react';
import { ChevronLeft, ChevronRight } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Video } from '@/components/ui/video';
import { cn } from '@/lib/utils';

export type LightboxItem = {
  url: string;
  caption: string;
  isVideo?: boolean;
};

export function MediaLightbox({
  open,
  onOpenChange,
  title,
  items,
  index,
  onIndexChange,
  actions,
  onMediaError,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  items: LightboxItem[];
  index: number;
  onIndexChange: (index: number) => void;
  actions?: ReactNode;
  onMediaError?: (index: number) => void;
}) {
  const uiText = useTranslations('common');
  const current = items[index];
  const [failedUrl, setFailedUrl] = useState<string>();
  const hasMultiple = items.length > 1;
  const canPrev = index > 0;
  const canNext = index < items.length - 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="gap-3 sm:max-w-2xl"
        onKeyDown={(event) => {
          if (
            !hasMultiple ||
            event.defaultPrevented ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey
          )
            return;
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          if (
            (event.target as HTMLElement).closest(
              'input,textarea,select,video,[contenteditable=true],[role="slider"],[data-media-player]',
            )
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === 'ArrowLeft' && canPrev) onIndexChange(index - 1);
          if (event.key === 'ArrowRight' && canNext) onIndexChange(index + 1);
        }}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-words" aria-live="polite">
            {hasMultiple ? (
              <span className="mr-2 tabular-nums">
                {index + 1} / {items.length}
              </span>
            ) : null}
            <span>{current?.caption ?? ''}</span>
          </DialogDescription>
        </DialogHeader>

        <div
          className="relative flex items-center justify-center overflow-hidden rounded-lg bg-foreground/[.035]"
          onErrorCapture={
            onMediaError
              ? (event) => {
                  if (
                    !current ||
                    failedUrl === current.url ||
                    !(event.target instanceof Element && event.target.matches('img,video'))
                  )
                    return;
                  setFailedUrl(current.url);
                  onMediaError(index);
                }
              : undefined
          }
        >
          {onMediaError && current && failedUrl === current.url ? (
            <p role="status" className="py-16 text-sm text-muted-foreground">
              {uiText('m_ef58fee8c7')}
            </p>
          ) : current?.isVideo ? (
            <div data-media-player="" className="w-full">
              <Video
                key={current.url}
                src={current.url}
                ariaLabel={current.caption}
                className="aspect-auto! h-auto max-h-[65vh] w-full max-w-full rounded-lg border-0 [&_video]:h-auto [&_video]:max-h-[65vh] [&_video]:w-full [&_video]:object-contain"
              />
            </div>
          ) : current ? (
            <div className="relative flex w-full items-center justify-center">
              <Image
                key={current.url}
                src={current.url}
                alt={current.caption}
                width={640}
                height={640}
                unoptimized
                sizes="(max-width: 768px) 100vw, 640px"
                className="h-auto max-h-[65vh] w-full object-contain"
              />
            </div>
          ) : null}

          {hasMultiple && (
            <>
              <Button
                variant="secondary"
                size="icon-lg"
                type="button"
                onClick={() => onIndexChange(index - 1)}
                disabled={!canPrev}
                aria-label={uiText('previous_creative_2d9bd6b')}
                className={cn(
                  'absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-popover shadow-sm',
                  !canPrev && 'pointer-events-none opacity-30',
                )}
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <Button
                variant="secondary"
                size="icon-lg"
                type="button"
                onClick={() => onIndexChange(index + 1)}
                disabled={!canNext}
                aria-label={uiText('next_creative_3678f74')}
                className={cn(
                  'absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-popover shadow-sm',
                  !canNext && 'pointer-events-none opacity-30',
                )}
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            </>
          )}
        </div>

        {actions && <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      </DialogContent>
    </Dialog>
  );
}
