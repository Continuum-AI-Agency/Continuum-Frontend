'use client';

// "Avisame si esto cambia" on a Live module.
//
//   ScoutWatchMenuItem  one line in the module's "…" menu: it asks the module's frame to open the
//                       form (a window event), so the form outlives the menu closing.
//   ScoutModuleWatch    in the frame: "Scout vigila esto" when a rule was made from this module
//                       (with a way to remove it), and the small form, prefilled from the module
//                       (metric, account / campaign, window) with a threshold and a channel.
//
// Creating goes through POST /api/live/scout/watches, which calls Scout's own createPaidRule as
// the person (a notify rule; Scout never changes anything by itself). Removing is the paid rule's
// own DELETE. Read-only surfaces (the gallery, a shared view) draw nothing.

import type { LiveModule, ScoutModuleWatch as ScoutModuleWatchRecord } from '@continuum/contracts';
import { Suspense, useEffect, useState } from 'react';
import { BellPlus, Eye, X } from '@/components/icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { useOptionalLiveContext } from '../shell/LiveContext';
import { ruleSentence } from '../watchman/format';
import { useRemoveScoutWatch, useScoutWatches } from './api';
import { useScoutCopy, useScoutLocale } from './copy';

// The form (selects, toggles, the scope list) is a chunk of its own, loaded when idle or when
// someone reaches for the menu item; the dialog opens once it is in, so it never draws empty.
const WatchFormPart = lazyPart('ScoutWatchForm', () =>
  import('./ScoutWatchForm').then((loaded) => loaded.WatchForm),
);
preloadWhenIdle([WatchFormPart]);
const reachForForm = () => void WatchFormPart.preload().catch(() => undefined);

export const SCOUT_WATCH_EVENT = 'continuum:scout-watch-module';

type WatchEventDetail = { moduleId: string };

/** Asks the frame of `moduleId` to open its "Avisame si esto cambia" form. */
export function requestModuleWatch(moduleId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<WatchEventDetail>(SCOUT_WATCH_EVENT, { detail: { moduleId } }),
  );
}

/** Whether Scout's pieces may read and write here (a live brand page, not a gallery or a share). */
function useScoutWritable(): string | null {
  const context = useOptionalLiveContext();
  if (!context || context.offline || !context.brandId) return null;
  return context.brandId;
}

export function ScoutWatchMenuItem({
  module,
  className,
  onChosen,
}: {
  module: Pick<LiveModule, 'id'>;
  className?: string;
  onChosen?: () => void;
}) {
  const copy = useScoutCopy();
  if (!useScoutWritable()) return null;
  return (
    <button
      type="button"
      className={className}
      data-testid="scout-watch-menu-item"
      onPointerEnter={reachForForm}
      onFocus={reachForForm}
      onClick={() => {
        onChosen?.();
        requestModuleWatch(module.id);
      }}
    >
      <BellPlus />
      {copy.watchItem}
    </button>
  );
}

function WatchBadge({ brandId, watch }: { brandId: string; watch: ScoutModuleWatchRecord }) {
  const copy = useScoutCopy();
  const locale = useScoutLocale();
  const remove = useRemoveScoutWatch(brandId);
  const sentence = ruleSentence(watch.rule, locale);
  return (
    <span
      className="inline-flex min-w-0 max-w-full items-center gap-1.5 self-start rounded-full bg-[color-mix(in_oklab,var(--live-primary)_10%,transparent)] py-0.5 pr-1 pl-2 text-[11px] text-[var(--live-primary)]"
      title={copy.watchingDetail(sentence)}
      data-testid="scout-watch-badge"
      data-rule-id={watch.rule.id}
    >
      <Eye aria-hidden="true" className="size-3 shrink-0" />
      <span className="truncate">{copy.watching}</span>
      <span className="sr-only">: {sentence}</span>
      <button
        type="button"
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-full hover:bg-[color-mix(in_oklab,var(--live-primary)_18%,transparent)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        aria-label={remove.isPending ? copy.stopping : copy.stopWatching}
        title={copy.stopWatching}
        disabled={remove.isPending}
        data-testid="scout-watch-remove"
        onClick={() => remove.mutate(watch.rule.id)}
      >
        <X aria-hidden="true" className="size-3" />
      </button>
    </span>
  );
}

/** The module's Scout line and its form; nothing at all for a module Scout does not watch. */
export function ScoutModuleWatch({
  module,
  className,
}: {
  module: LiveModule;
  className?: string;
}) {
  const brandId = useScoutWritable();
  const copy = useScoutCopy();
  const [open, setOpen] = useState(false);
  const watches = useScoutWatches(brandId ?? '', Boolean(brandId));

  useEffect(() => {
    if (!brandId) return;
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<WatchEventDetail>).detail;
      if (detail?.moduleId !== module.id) return;
      // Opens once the form's chunk is in (usually already, from idle or the hover).
      WatchFormPart.preload().then(
        () => setOpen(true),
        () => undefined,
      );
    };
    window.addEventListener(SCOUT_WATCH_EVENT, onRequest);
    return () => window.removeEventListener(SCOUT_WATCH_EVENT, onRequest);
  }, [brandId, module.id]);

  if (!brandId) return null;
  const mine = (watches.data?.watches ?? []).filter((watch) => watch.moduleId === module.id);
  return (
    <>
      {mine.length > 0 ? (
        <span className={cn('flex min-w-0 flex-wrap gap-1', className)}>
          {mine.map((watch) => (
            <WatchBadge key={watch.rule.id} brandId={brandId} watch={watch} />
          ))}
        </span>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <DialogContent data-testid="scout-watch-dialog">
            <DialogHeader>
              <DialogTitle>{copy.watchTitle}</DialogTitle>
              <DialogDescription>{copy.watchHint}</DialogDescription>
            </DialogHeader>
            <Suspense fallback={null}>
              <WatchFormPart.Component
                brandId={brandId}
                module={module}
                onDone={() => setOpen(false)}
                onCancel={() => setOpen(false)}
              />
            </Suspense>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
