'use client';

// A module's share tools, drawn in its "…" menu: compare it with another window (F10). Its own file
// so the module frame does not load the canvas's share dialogs (CanvasShareActions) to draw it.

import type { LiveModule } from '@continuum/contracts';
import { cn } from '@/lib/utils';
import { CompareMenu } from './Compare';

export function ModuleShareControls({
  brandId,
  module,
  className,
}: {
  brandId: string;
  module: LiveModule;
  className?: string;
}) {
  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      data-testid="live-module-share-controls"
    >
      <CompareMenu brandId={brandId} module={module} className="ml-auto" />
    </div>
  );
}
