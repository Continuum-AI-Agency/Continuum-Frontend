'use client';

// The canvas-level controls of lane S, in one toolbar: present (F39), share a read-only link
// (F39) and turn a fixed canvas into the email report (F39). The module-level one, compare (F10),
// is ModuleShareControls. One way of writing for everyone (owner decision): no expert / client level, no client
// view and no per-module or per-canvas visibility.
//
// Stage 7: "Compartir con cliente" (ClientLinksDialog: an expiring, revocable read-only link that
// shows only the client's modules) and "Descargar PDF" (opens the print view, which prints itself
// once every chart is drawn).
// "Clientes" (../clients ClientsDialog): invite the brand's client to Live with the client role,
// list and revoke them, and pick the weekly summary's Slack room.

import { type LiveCanvas, type LiveModule, liveCanvasIsFixed } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  FileDown,
  Mail,
  Presentation,
  Share2,
  UserRoundCheck,
  UsersRound,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useIsClientReader } from '../canvases/BoardPrivacy';
import { ClientsDialog } from '../clients/ClientsDialog';
import { ClientLinksDialog } from './ClientLinksDialog';
import { useShareCopy } from './copy';
import { livePrintHref } from './LivePrintCanvas';
import { PresentationMode } from './PresentationMode';
import { PulseScheduleDialog } from './PulseScheduleDialog';
import { ShareDialog } from './ShareDialog';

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
  const t = useTranslations('dashboard');
  const [dialog, setDialog] = useState<CanvasShareDialog>(null);
  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      role="toolbar"
      aria-label={copy.share}
      data-testid="live-share-actions"
    >
      <div className="ml-auto flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setDialog('present')}
          data-testid="live-present"
        >
          <Presentation />
          {copy.present}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setDialog('share')}
          data-testid="live-share"
        >
          <Share2 />
          {copy.share}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setDialog('clientLinks')}
          data-testid="live-client-links"
        >
          <UserRoundCheck />
          {t('live_client_links_open')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setDialog('clients')}
          data-testid="live-clients"
        >
          <UsersRound />
          {t('live_clients_open')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() =>
            window.open(livePrintHref(canvas.kind === 'now' ? null : canvas.id), '_blank')
          }
          data-testid="live-download-pdf"
        >
          <FileDown />
          {t('live_print_download')}
        </Button>
        {canvas.kind === 'saved' && userId ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setDialog('pulse')}
            title={liveCanvasIsFixed(canvas) ? copy.pulseTitle : copy.pulseNotFixed}
            data-testid="live-pulse"
          >
            <Mail />
            {copy.pulse}
          </Button>
        ) : null}
      </div>
      <CanvasShareDialogs
        brandId={brandId}
        userId={userId}
        canvas={canvas}
        modules={modules}
        open={dialog}
        onOpenChange={setDialog}
      />
    </div>
  );
}

/** Which of the canvas's share dialogs is open (one at a time). */
export type CanvasShareDialog = 'present' | 'share' | 'clientLinks' | 'clients' | 'pulse' | null;

/**
 * The share dialogs of a canvas, opened by whoever holds `open`: the toolbar above, and the Live
 * header's "Compartir" and "…" menus, which close before a dialog opens.
 */
export function CanvasShareDialogs({
  brandId,
  userId,
  canvas,
  modules,
  open,
  onOpenChange,
}: {
  brandId: string;
  userId: string | null;
  canvas: LiveCanvas;
  modules: readonly LiveModule[];
  open: CanvasShareDialog;
  onOpenChange: (open: CanvasShareDialog) => void;
}) {
  const copy = useShareCopy();
  const canvasName = canvas.kind === 'now' ? copy.nowCanvas : canvas.name;
  // A client presents what a client may see, with no switch to turn it off.
  const clientReader = useIsClientReader(brandId);
  const toggle = (which: Exclude<CanvasShareDialog, null>) => (next: boolean) =>
    onOpenChange(next ? which : null);
  return (
    <>
      <PresentationMode
        open={open === 'present'}
        onClose={() => onOpenChange(null)}
        title={canvasName}
        modules={modules}
        order={canvas.moduleIds}
        clientSafe={clientReader}
      />
      <ShareDialog
        brandId={brandId}
        canvasId={canvas.id}
        canvasName={canvasName}
        open={open === 'share'}
        onOpenChange={toggle('share')}
      />
      <ClientLinksDialog
        brandId={brandId}
        canvasId={canvas.id}
        canvasName={canvasName}
        open={open === 'clientLinks'}
        onOpenChange={toggle('clientLinks')}
      />
      <ClientsDialog brandId={brandId} open={open === 'clients'} onOpenChange={toggle('clients')} />
      {userId && canvas.kind === 'saved' ? (
        <PulseScheduleDialog
          brandId={brandId}
          canvas={canvas}
          userId={userId}
          open={open === 'pulse'}
          onOpenChange={toggle('pulse')}
        />
      ) : null}
    </>
  );
}
