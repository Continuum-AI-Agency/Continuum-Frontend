'use client';

// The canvas-level controls of lane S, in one toolbar: present (F39), share a read-only link
// (F39), turn a fixed canvas into the email report (F39), the agency / client view and the
// canvas's own visibility (F40). And the module-level ones, in one row: compare (F10), the
// expert / client level (F11) and the module's visibility (F40).
//
// In the client view the toolbar keeps the switch back and Present; the canvas's visibility, the
// share link and the email report are the agency's and step out.

import { type LiveCanvas, type LiveModule, liveCanvasIsFixed } from '@continuum/contracts';
import { Mail, Presentation, Share2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CompareMenu } from './Compare';
import { useShareCopy } from './copy';
import { ExplainToggle, useExplainLevels } from './ExplainLevel';
import { PresentationMode } from './PresentationMode';
import { PulseScheduleDialog } from './PulseScheduleDialog';
import { ShareDialog } from './ShareDialog';
import { CanvasVisibilitySwitch, ClientViewSwitch, ModuleVisibilitySwitch } from './Visibility';

export type CanvasShareActionsProps = {
  brandId: string;
  userId: string | null;
  canvas: LiveCanvas;
  modules: readonly LiveModule[];
  className?: string;
};

export function CanvasShareActions({
  brandId,
  userId,
  canvas,
  modules,
  className,
}: CanvasShareActionsProps) {
  const copy = useShareCopy();
  const { clientView } = useExplainLevels();
  const canvasName = canvas.kind === 'now' ? copy.nowCanvas : canvas.name;
  const [presenting, setPresenting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      role="toolbar"
      aria-label={copy.share}
      data-testid="live-share-actions"
    >
      <ClientViewSwitch />
      {canvas.kind === 'saved' && !clientView ? (
        <CanvasVisibilitySwitch brandId={brandId} canvas={canvas} />
      ) : null}
      <div className="ml-auto flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setPresenting(true)}
          data-testid="live-present"
        >
          <Presentation />
          {copy.present}
        </Button>
        {clientView ? null : (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setSharing(true)}
            data-testid="live-share"
          >
            <Share2 />
            {copy.share}
          </Button>
        )}
        {canvas.kind === 'saved' && userId && !clientView ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setPulsing(true)}
            title={liveCanvasIsFixed(canvas) ? copy.pulseTitle : copy.pulseNotFixed}
            data-testid="live-pulse"
          >
            <Mail />
            {copy.pulse}
          </Button>
        ) : null}
      </div>
      <PresentationMode
        open={presenting}
        onClose={() => setPresenting(false)}
        title={canvasName}
        modules={modules}
        order={canvas.moduleIds}
        initialLevel={clientView ? 'client' : 'expert'}
      />
      <ShareDialog
        brandId={brandId}
        canvasId={canvas.id}
        canvasName={canvasName}
        open={sharing}
        onOpenChange={setSharing}
      />
      {userId && canvas.kind === 'saved' ? (
        <PulseScheduleDialog
          brandId={brandId}
          canvas={canvas}
          userId={userId}
          open={pulsing}
          onOpenChange={setPulsing}
        />
      ) : null}
    </div>
  );
}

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
      <ExplainToggle module={module} />
      <ModuleVisibilitySwitch brandId={brandId} module={module} />
      <CompareMenu brandId={brandId} module={module} className="ml-auto" />
    </div>
  );
}
